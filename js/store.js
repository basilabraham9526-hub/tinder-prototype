/**
 * Local demo store.
 *
 * This is the seam to replace with Supabase. Every method below maps to a
 * production operation documented in handoff.md:
 *   isSeen / recordSwipe  -> swipes table + reciprocal-like trigger
 *   getMatches            -> matches table (+ RLS)
 *   getMatch / addMessage -> messages table (+ Realtime)
 *   rewind                -> delete last swipe (and resulting match)
 *   reset                 -> demo-only; clears localStorage
 *
 * Keep UI code calling Store.* so the backend swap stays contained.
 */
window.TinderStore = (function () {
  'use strict';

  var STORAGE_KEY = 'tinder-demo-state-v1';
  var VERSION = 1;
  var state = null;

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function defaults() {
    return {
      version: VERSION,
      seen: {},
      history: [],
      matches: [],
      superLikes: 5,
      rewinds: 3,
      stats: { likes: 0, passes: 0, superLikes: 0 },
      createdAt: Date.now(),
    };
  }

  function seed(next) {
    // Give the demo one existing conversation so the Matches tab is not empty.
    if (Object.keys(next.seen).length || next.matches.length) return next;

    next.seen.elena = 'like';
    next.stats.likes += 1;
    next.matches.push({
      profileId: 'elena',
      superLike: false,
      matchedAt: Date.now() - 1000 * 60 * 60 * 3,
      unread: true,
      messages: [
        {
          id: 'seed-elena-1',
          from: 'them',
          text: 'Okay, your dog is officially cuter than mine 🐶',
          at: Date.now() - 1000 * 60 * 60 * 2,
        },
      ],
    });
    return next;
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      // Private mode / storage disabled — the app still works for this session.
      return false;
    }
  }

  function init() {
    var loaded = null;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch (error) {
      loaded = null;
    }

    if (!loaded || loaded.version !== VERSION) {
      state = seed(defaults());
      save();
      return;
    }

    state = defaults();
    Object.keys(state).forEach(function (key) {
      if (loaded[key] !== undefined) state[key] = loaded[key];
    });
    if (!state.seen || typeof state.seen !== 'object') state.seen = {};
    if (!Array.isArray(state.history)) state.history = [];
    if (!Array.isArray(state.matches)) state.matches = [];
    if (!state.stats || typeof state.stats !== 'object') state.stats = { likes: 0, passes: 0, superLikes: 0 };
    state.version = VERSION;
    seed(state);
    save();
  }

  function isSeen(profileId) {
    return Boolean(state && state.seen[profileId]);
  }

  function recordSwipe(profileId, direction, matched) {
    if (!state) return { ok: false, reason: 'not-ready' };
    if (direction !== 'like' && direction !== 'pass' && direction !== 'super') {
      return { ok: false, reason: 'bad-direction' };
    }
    if (state.seen[profileId]) return { ok: false, reason: 'seen' };
    if (direction === 'super' && state.superLikes <= 0) return { ok: false, reason: 'limit' };

    if (direction === 'super') state.superLikes -= 1;

    state.seen[profileId] = direction;
    state.history.push({
      profileId: profileId,
      direction: direction,
      matched: Boolean(matched),
      at: Date.now(),
    });
    if (state.history.length > 60) state.history.shift();

    if (direction === 'pass') state.stats.passes += 1;
    else state.stats.likes += 1;
    if (direction === 'super') state.stats.superLikes += 1;

    var didMatch = false;
    if (matched && direction !== 'pass') {
      var exists = state.matches.some(function (match) {
        return match.profileId === profileId;
      });
      if (!exists) {
        state.matches.push({
          profileId: profileId,
          superLike: direction === 'super',
          matchedAt: Date.now(),
          unread: false,
          messages: [],
        });
        didMatch = true;
      }
    }

    save();
    return { ok: true, matched: didMatch };
  }

  function rewind() {
    if (!state) return { ok: false, reason: 'not-ready' };
    if (!state.history.length) return { ok: false, reason: 'empty' };
    if (state.rewinds <= 0) return { ok: false, reason: 'no-rewinds' };

    var last = state.history.pop();
    state.rewinds -= 1;

    delete state.seen[last.profileId];

    if (last.direction === 'super') {
      state.superLikes = Math.min(5, state.superLikes + 1);
      state.stats.superLikes = Math.max(0, state.stats.superLikes - 1);
    }
    if (last.direction === 'pass') {
      state.stats.passes = Math.max(0, state.stats.passes - 1);
    } else {
      state.stats.likes = Math.max(0, state.stats.likes - 1);
    }

    if (last.matched) {
      state.matches = state.matches.filter(function (match) {
        return match.profileId !== last.profileId;
      });
    }

    save();

    var profiles = (window.TinderData && window.TinderData.PROFILES) || [];
    var profile = profiles.find(function (item) {
      return item.id === last.profileId;
    });
    return { ok: true, profile: profile || { id: last.profileId, name: 'profile' } };
  }

  function getMatches() {
    return state ? state.matches : [];
  }

  function getMatch(profileId) {
    if (!state) return null;
    return state.matches.find(function (match) {
      return match.profileId === profileId;
    }) || null;
  }

  function addMessage(profileId, from, text) {
    var match = getMatch(profileId);
    var body = String(text || '').trim();
    if (!match || !body) return null;

    var message = {
      id: uid('msg'),
      from: from === 'them' ? 'them' : 'me',
      text: body.slice(0, 500),
      at: Date.now(),
    };
    match.messages.push(message);
    if (message.from === 'them') match.unread = true;
    save();
    return message;
  }

  function markRead(profileId) {
    var match = getMatch(profileId);
    if (!match) return;
    match.unread = false;
    save();
  }

  function unreadCount() {
    if (!state) return 0;
    return state.matches.filter(function (match) {
      return match.unread;
    }).length;
  }

  function reset() {
    state = seed(defaults());
    save();
  }

  function superLikesLeft() {
    return state ? state.superLikes : 0;
  }

  function rewindsLeft() {
    return state ? state.rewinds : 0;
  }

  function canRewind() {
    return Boolean(state && state.history.length && state.rewinds > 0);
  }

  function stats() {
    return state ? state.stats : { likes: 0, passes: 0, superLikes: 0 };
  }

  return {
    init: init,
    isSeen: isSeen,
    recordSwipe: recordSwipe,
    rewind: rewind,
    getMatches: getMatches,
    getMatch: getMatch,
    addMessage: addMessage,
    markRead: markRead,
    unreadCount: unreadCount,
    reset: reset,
    superLikesLeft: superLikesLeft,
    rewindsLeft: rewindsLeft,
    canRewind: canRewind,
    stats: stats,
  };
})();
