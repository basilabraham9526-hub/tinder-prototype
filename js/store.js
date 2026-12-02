/**
 * Supabase-backed store.
 *
 * Same method names the UI already used, but data now comes from Supabase:
 *   profiles / profile_photos -> deck and your own profile
 *   swipes                    -> likes, passes, super likes (DB trigger makes matches)
 *   matches / messages        -> conversations (polled + Realtime)
 *
 * The store keeps an in-memory cache so the UI can stay synchronous for reads.
 * Writes are applied optimistically and then confirmed by the database.
 */
window.TinderStore = (function () {
  'use strict';

  var cfg = window.APP_CONFIG || {};
  var D = window.TinderData;
  var BUCKET = cfg.SUPABASE_BUCKET || 'profile-photos';
  var MAX_SUPER = 5;
  var MAX_REWINDS = 3;
  var POLL_MS = 8000;

  var DEFAULT_OPENERS = [
    'What is the best thing that happened to you this week?',
    'Coffee, tea, or something stronger?',
    'What is your go-to comfort food?',
  ];

  var db = null;
  var user = null;
  var state = emptyState();
  var listeners = [];
  var pollTimer = null;
  var channel = null;
  var lastSignature = '';

  function emptyState() {
    return {
      seen: {},
      history: [],
      matches: [],
      superLikes: MAX_SUPER,
      rewinds: MAX_REWINDS,
      stats: { likes: 0, passes: 0, superLikes: 0 },
    };
  }

  function client() {
    if (!db) {
      if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
        throw new Error('Supabase is not configured.');
      }
      db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
    }
    return db;
  }

  function emit(type) {
    listeners.slice().forEach(function (fn) {
      try { fn(type); } catch (error) { /* ignore listener errors */ }
    });
  }

  function onChange(fn) {
    listeners.push(fn);
  }

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 3) | 8).toString(16);
    });
  }

  function friendlyError(error) {
    var message = (error && error.message) || 'Something went wrong.';
    if (/Invalid login credentials/i.test(message)) return 'Wrong email or password.';
    if (/already registered|already been registered/i.test(message)) return 'That email already has an account. Try signing in.';
    if (/Password should be/i.test(message)) return 'Password must be at least 6 characters.';
    if (/rate limit/i.test(message)) return 'Too many attempts. Please wait a minute and try again.';
    if (/Email not confirmed/i.test(message)) return 'Please confirm your email first, then sign in.';
    if (/Database error saving new user/i.test(message)) return 'Could not create the account. Check your name and that you are 18 or older.';
    return message;
  }

  /* ---------------- auth ---------------- */

  async function getSession() {
    var result = await client().auth.getSession();
    return result.data && result.data.session ? result.data.session : null;
  }

  async function signUp(email, password, name, age) {
    var result = await client().auth.signUp({
      email: email,
      password: password,
      options: { data: { name: name, age: age } },
    });
    if (result.error) throw new Error(friendlyError(result.error));
    var identities = result.data.user && result.data.user.identities;
    if (result.data.user && identities && identities.length === 0) {
      throw new Error('That email already has an account. Try signing in.');
    }
    return { session: result.data.session, needsConfirmation: !result.data.session };
  }

  async function signIn(email, password) {
    var result = await client().auth.signInWithPassword({ email: email, password: password });
    if (result.error) throw new Error(friendlyError(result.error));
    return result.data.session;
  }

  async function signOut() {
    stopLive();
    try { await client().auth.signOut(); } catch (error) { /* ignore */ }
    user = null;
    state = emptyState();
    D.PROFILES.length = 0;
  }

  /* ---------------- counters (client-side only) ---------------- */

  function counterKey() {
    return 'tinder-counters-' + (user ? user.id : 'anon');
  }

  function loadCounters() {
    try {
      var raw = JSON.parse(localStorage.getItem(counterKey()) || 'null');
      if (raw) {
        if (typeof raw.superLikes === 'number') state.superLikes = Math.max(0, Math.min(MAX_SUPER, raw.superLikes));
        if (typeof raw.rewinds === 'number') state.rewinds = Math.max(0, Math.min(MAX_REWINDS, raw.rewinds));
      }
    } catch (error) { /* ignore */ }
  }

  function saveCounters() {
    try {
      localStorage.setItem(counterKey(), JSON.stringify({ superLikes: state.superLikes, rewinds: state.rewinds }));
    } catch (error) { /* ignore */ }
  }

  /* ---------------- loading ---------------- */

  var PROFILE_COLUMNS =
    'id, name, age, job, city, area, bio, interests, prompt_label, prompt_answer, looking_for, is_verified, is_top_pick, created_at, profile_photos ( storage_path, position )';

  function toProfile(row) {
    var photos = (row.profile_photos || []).slice().sort(function (a, b) { return a.position - b.position; });
    return {
      id: row.id,
      name: row.name || 'Someone',
      age: row.age || '',
      job: row.job || '',
      city: row.city || '',
      area: row.area || row.city || '',
      photo: photos.length ? photos[0].storage_path : D.placeholder(row.name),
      hasPhoto: photos.length > 0,
      bio: row.bio || '',
      interests: row.interests || [],
      prompt: { label: row.prompt_label || '', answer: row.prompt_answer || '' },
      lookingFor: row.looking_for || '',
      verified: Boolean(row.is_verified),
      topPick: Boolean(row.is_top_pick),
      openers: DEFAULT_OPENERS,
      replies: [],
    };
  }

  function applyMe(row) {
    var me = toProfile(row);
    var target = D.CURRENT_USER;
    target.id = me.id;
    target.name = me.name;
    target.age = row.age || null;
    target.job = me.job;
    target.city = me.city;
    target.location = [me.job, me.city].filter(Boolean).join(' · ') || 'Add your city';
    target.photo = me.photo;
    target.hasPhoto = me.hasPhoto;
    target.bio = me.bio;
    target.interests = me.interests;
    target.lookingFor = me.lookingFor;
  }

  async function loadMe() {
    var result = await client().from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).maybeSingle();
    if (result.error) throw result.error;
    var row = result.data;
    if (!row) {
      var meta = user.user_metadata || {};
      var created = await client().from('profiles').insert({
        id: user.id,
        name: meta.name || (user.email || 'New user').split('@')[0],
        age: meta.age ? Number(meta.age) : null,
      });
      if (created.error) throw created.error;
      return loadMe();
    }
    applyMe(row);
  }

  async function loadProfiles() {
    var result = await client()
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .neq('id', user.id)
      .order('created_at', { ascending: false })
      .limit(200);
    if (result.error) throw result.error;
    D.PROFILES.length = 0;
    (result.data || []).forEach(function (row) { D.PROFILES.push(toProfile(row)); });
  }

  async function ensureProfiles(ids) {
    var known = {};
    D.PROFILES.forEach(function (p) { known[p.id] = true; });
    var missing = ids.filter(function (id) { return !known[id]; });
    if (!missing.length) return;
    var result = await client().from('profiles').select(PROFILE_COLUMNS).in('id', missing);
    if (!result.error) (result.data || []).forEach(function (row) { D.PROFILES.push(toProfile(row)); });
  }

  async function loadSwipes() {
    var result = await client()
      .from('swipes')
      .select('target_id, direction, created_at')
      .eq('swiper_id', user.id)
      .order('created_at', { ascending: true });
    if (result.error) throw result.error;
    state.seen = {};
    state.history = [];
    state.stats = { likes: 0, passes: 0, superLikes: 0 };
    (result.data || []).forEach(function (row) {
      state.seen[row.target_id] = row.direction;
      if (row.direction === 'pass') state.stats.passes += 1;
      else state.stats.likes += 1;
      if (row.direction === 'super') state.stats.superLikes += 1;
      state.history.push({
        profileId: row.target_id,
        direction: row.direction,
        matched: false,
        at: Date.parse(row.created_at),
      });
    });
    if (state.history.length > 60) state.history = state.history.slice(-60);
  }

  async function loadMatches() {
    var matchRes = await client().from('matches').select('id, user_a, user_b, created_at').order('created_at', { ascending: true });
    if (matchRes.error) throw matchRes.error;
    var msgRes = await client()
      .from('messages')
      .select('id, match_id, sender_id, body, created_at, read_at')
      .order('created_at', { ascending: true })
      .limit(2000);
    if (msgRes.error) throw msgRes.error;

    var byMatch = {};
    (msgRes.data || []).forEach(function (row) {
      (byMatch[row.match_id] = byMatch[row.match_id] || []).push(row);
    });

    var otherIds = [];
    var matches = (matchRes.data || []).map(function (row) {
      var otherId = row.user_a === user.id ? row.user_b : row.user_a;
      otherIds.push(otherId);
      var rows = byMatch[row.id] || [];
      return {
        profileId: otherId,
        matchId: row.id,
        superLike: state.seen[otherId] === 'super',
        matchedAt: Date.parse(row.created_at),
        unread: rows.some(function (m) { return m.sender_id !== user.id && !m.read_at; }),
        messages: rows.map(function (m) {
          return { id: m.id, from: m.sender_id === user.id ? 'me' : 'them', text: m.body, at: Date.parse(m.created_at) };
        }),
      };
    });

    await ensureProfiles(otherIds);
    state.matches = matches;
    state.history.forEach(function (entry) {
      entry.matched = matches.some(function (m) { return m.profileId === entry.profileId; });
    });
  }

  function signature() {
    return state.matches.map(function (m) {
      return m.matchId + ':' + m.unread + ':' + m.messages.length + ':' + (m.messages.length ? m.messages[m.messages.length - 1].id : '');
    }).join('|');
  }

  async function refresh() {
    if (!user) return;
    try {
      await loadMatches();
      var sig = signature();
      if (sig !== lastSignature) {
        lastSignature = sig;
        emit('matches');
      }
    } catch (error) { /* offline; try again on next poll */ }
  }

  async function refreshProfiles() {
    await loadProfiles();
    await loadSwipes();
    await loadMatches();
    emit('profiles');
  }

  function startLive() {
    stopLive();
    pollTimer = window.setInterval(function () {
      if (!document.hidden) refresh();
    }, POLL_MS);
    try {
      channel = client()
        .channel('inbox-' + user.id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, function () { refresh(); })
        .subscribe();
    } catch (error) { channel = null; }
  }

  function stopLive() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
    if (channel && db) {
      try { db.removeChannel(channel); } catch (error) { /* ignore */ }
    }
    channel = null;
  }

  async function load() {
    var result = await client().auth.getUser();
    if (result.error || !result.data.user) throw new Error('Please sign in.');
    user = result.data.user;
    state = emptyState();
    loadCounters();
    await loadMe();
    await loadProfiles();
    await loadSwipes();
    await loadMatches();
    lastSignature = signature();
    startLive();
  }

  /* ---------------- reads used by the UI ---------------- */

  function isSeen(profileId) { return Boolean(state.seen[profileId]); }
  function getMatches() { return state.matches; }
  function getMatch(profileId) {
    return state.matches.find(function (m) { return m.profileId === profileId; }) || null;
  }
  function unreadCount() { return state.matches.filter(function (m) { return m.unread; }).length; }
  function superLikesLeft() { return state.superLikes; }
  function rewindsLeft() { return state.rewinds; }
  function stats() { return state.stats; }
  function canRewind() {
    var last = state.history[state.history.length - 1];
    return Boolean(last && !last.matched && state.rewinds > 0);
  }
  function currentUserId() { return user ? user.id : null; }

  /* ---------------- swipes ---------------- */

  async function recordSwipe(profileId, direction) {
    if (!user) return { ok: false, reason: 'not-ready' };
    if (direction !== 'like' && direction !== 'pass' && direction !== 'super') return { ok: false, reason: 'bad-direction' };
    if (state.seen[profileId]) return { ok: false, reason: 'seen' };
    if (direction === 'super' && state.superLikes <= 0) return { ok: false, reason: 'limit' };

    var entry = { profileId: profileId, direction: direction, matched: false, at: Date.now() };
    state.seen[profileId] = direction;
    state.history.push(entry);
    if (direction === 'pass') state.stats.passes += 1; else state.stats.likes += 1;
    if (direction === 'super') { state.stats.superLikes += 1; state.superLikes -= 1; saveCounters(); }

    var result = await client().from('swipes').insert({ swiper_id: user.id, target_id: profileId, direction: direction });
    if (result.error) {
      delete state.seen[profileId];
      state.history = state.history.filter(function (h) { return h !== entry; });
      if (direction === 'pass') state.stats.passes -= 1; else state.stats.likes -= 1;
      if (direction === 'super') { state.stats.superLikes -= 1; state.superLikes += 1; saveCounters(); }
      return { ok: false, reason: 'error' };
    }

    var matched = false;
    if (direction !== 'pass') {
      try {
        await loadMatches();
        lastSignature = signature();
        matched = state.matches.some(function (m) { return m.profileId === profileId; });
        entry.matched = matched;
      } catch (error) { /* match will appear on next poll */ }
    }
    return { ok: true, matched: matched };
  }

  async function rewind() {
    if (!user) return { ok: false, reason: 'not-ready' };
    var last = state.history[state.history.length - 1];
    if (!last) return { ok: false, reason: 'empty' };
    if (last.matched) return { ok: false, reason: 'matched' };
    if (state.rewinds <= 0) return { ok: false, reason: 'no-rewinds' };

    var result = await client().from('swipes').delete().eq('swiper_id', user.id).eq('target_id', last.profileId);
    if (result.error) return { ok: false, reason: 'error' };

    state.history.pop();
    state.rewinds -= 1;
    delete state.seen[last.profileId];
    if (last.direction === 'pass') state.stats.passes = Math.max(0, state.stats.passes - 1);
    else state.stats.likes = Math.max(0, state.stats.likes - 1);
    if (last.direction === 'super') {
      state.superLikes = Math.min(MAX_SUPER, state.superLikes + 1);
      state.stats.superLikes = Math.max(0, state.stats.superLikes - 1);
    }
    saveCounters();

    var profile = D.PROFILES.find(function (p) { return p.id === last.profileId; });
    return { ok: true, profile: profile || { id: last.profileId, name: 'profile' } };
  }

  /* ---------------- chat ---------------- */

  function addMessage(profileId, from, text) {
    var match = getMatch(profileId);
    var body = String(text || '').trim().slice(0, 500);
    if (!match || !body || from !== 'me') return null;

    var message = { id: 'tmp-' + uuid(), from: 'me', text: body, at: Date.now() };
    match.messages.push(message);

    client()
      .from('messages')
      .insert({ match_id: match.matchId, sender_id: user.id, body: body })
      .select('id, created_at')
      .single()
      .then(function (result) {
        if (result.error || !result.data) {
          match.messages = match.messages.filter(function (m) { return m !== message; });
          emit('send-failed');
          return;
        }
        message.id = result.data.id;
        lastSignature = signature();
      });
    return message;
  }

  function markRead(profileId) {
    var match = getMatch(profileId);
    if (!match || !match.unread) return;
    match.unread = false;
    client().rpc('mark_messages_read', { p_match_id: match.matchId }).then(function () {});
  }

  /* ---------------- profile editing / account ---------------- */

  function prepareImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) { reject(new Error('Please choose an image file.')); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1080;
        var scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob); else reject(new Error('Could not process that image.'));
        }, 'image/jpeg', 0.86);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read that image.'));
      };
      img.src = url;
    });
  }

  async function saveProfile(fields, file) {
    if (!user) throw new Error('Please sign in.');
    var name = String(fields.name || '').trim();
    var age = fields.age === '' || fields.age == null ? null : Number(fields.age);
    if (!name) throw new Error('Please enter your name.');
    if (age !== null && (!Number.isInteger(age) || age < 18 || age > 120)) throw new Error('You must be 18 or older.');

    var interests = String(fields.interests || '')
      .split(',')
      .map(function (s) { return s.trim(); })
      .filter(Boolean)
      .slice(0, 8);

    var update = await client().from('profiles').update({
      name: name.slice(0, 60),
      age: age,
      job: String(fields.job || '').trim().slice(0, 80) || null,
      city: String(fields.city || '').trim().slice(0, 80) || null,
      bio: String(fields.bio || '').trim().slice(0, 500) || null,
      looking_for: String(fields.lookingFor || '').trim().slice(0, 80) || null,
      interests: interests,
    }).eq('id', user.id);
    if (update.error) throw new Error(update.error.message);

    if (file) {
      var blob = await prepareImage(file);
      var path = user.id + '/' + uuid() + '.jpg';
      var upload = await client().storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (upload.error) throw new Error('Photo upload failed: ' + upload.error.message);

      var old = await client().from('profile_photos').select('storage_path').eq('profile_id', user.id);
      await client().from('profile_photos').delete().eq('profile_id', user.id);
      var insert = await client().from('profile_photos').insert({ profile_id: user.id, storage_path: path, position: 0 });
      if (insert.error) throw new Error('Could not save your photo: ' + insert.error.message);
      var oldPaths = (old.data || []).map(function (r) { return r.storage_path; });
      if (oldPaths.length) await client().storage.from(BUCKET).remove(oldPaths);
    }

    await loadMe();
  }

  async function deleteAccount() {
    if (!user) throw new Error('Please sign in.');
    var id = user.id;
    try {
      var listing = await client().storage.from(BUCKET).list(id, { limit: 100 });
      var paths = (listing.data || []).map(function (f) { return id + '/' + f.name; });
      if (paths.length) await client().storage.from(BUCKET).remove(paths);
    } catch (error) { /* continue: the account row matters most */ }

    var result = await client().rpc('delete_my_account');
    if (result.error) throw new Error(result.error.message);
    try { localStorage.removeItem(counterKey()); } catch (error) { /* ignore */ }
    await signOut();
  }

  return {
    onChange: onChange,
    getSession: getSession,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    load: load,
    refresh: refresh,
    refreshProfiles: refreshProfiles,
    currentUserId: currentUserId,
    isSeen: isSeen,
    recordSwipe: recordSwipe,
    rewind: rewind,
    getMatches: getMatches,
    getMatch: getMatch,
    addMessage: addMessage,
    markRead: markRead,
    unreadCount: unreadCount,
    superLikesLeft: superLikesLeft,
    rewindsLeft: rewindsLeft,
    canRewind: canRewind,
    stats: stats,
    saveProfile: saveProfile,
    deleteAccount: deleteAccount,
  };
})();
