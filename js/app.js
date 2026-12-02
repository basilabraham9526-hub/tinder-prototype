/**
 * Tinder demo — UI controller.
 *
 * All persistence goes through window.TinderStore so the localStorage demo can
 * be swapped for Supabase without rewriting the interaction layer.
 */
(function () {
  'use strict';

  var data = window.TinderData;
  var Store = window.TinderStore;
  var CURRENT_USER = data.CURRENT_USER;
  var PROFILES = data.PROFILES;
  var profilePhoto = data.profilePhoto;

  var profileById = {};
  PROFILES.forEach(function (profile) {
    profileById[profile.id] = profile;
  });

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[character];
    });
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function topCard() {
    return el.deck.querySelector('.card--top');
  }

  var el = {
    appMain: $('#appMain'),
    tabbar: $('.tabbar'),
    deck: $('#deck'),
    deckEmpty: $('#deckEmpty'),
    btnResetDeck: $('#btnResetDeck'),
    btnRewind: $('#btnRewind'),
    btnPass: $('#btnPass'),
    btnSuper: $('#btnSuper'),
    btnLike: $('#btnLike'),
    rewindBadge: $('#rewindBadge'),
    superBadge: $('#superBadge'),
    btnFilters: $('#btnFilters'),
    btnHelp: $('#btnHelp'),

    screenDiscover: $('#screen-discover'),
    screenMatches: $('#screen-matches'),
    screenProfile: $('#screen-profile'),
    tabs: $$('.tab'),

    matchCount: $('#matchCount'),
    newMatchesSection: $('#newMatchesSection'),
    newMatches: $('#newMatches'),
    matchList: $('#matchList'),
    matchesEmpty: $('#matchesEmpty'),
    messagesNote: $('#messagesNote'),
    matchesDot: $('#matchesDot'),
    btnMatchSettings: $('#btnMatchSettings'),
    btnEmptyGoSwipe: $('#btnEmptyGoSwipe'),

    mePhoto: $('#mePhoto'),
    meName: $('#meName'),
    meLocation: $('#meLocation'),
    meBio: $('#meBio'),
    statLikes: $('#statLikes'),
    statMatches: $('#statMatches'),
    statSuper: $('#statSuper'),
    btnEditProfile: $('#btnEditProfile'),
    btnProfileSettings: $('#btnProfileSettings'),
    btnResetDemo: $('#btnResetDemo'),

    chatView: $('#chatView'),
    btnChatBack: $('#btnChatBack'),
    chatAvatar: $('#chatAvatar'),
    chatName: $('#chatName'),
    chatStatus: $('#chatStatus'),
    btnChatInfo: $('#btnChatInfo'),
    chatMessages: $('#chatMessages'),
    chatOpeners: $('#chatOpeners'),
    openerChips: $('#openerChips'),
    chatForm: $('#chatForm'),
    chatInput: $('#chatInput'),

    matchModal: $('#matchModal'),
    matchHearts: $('#matchHearts'),
    matchName: $('#matchName'),
    matchMe: $('#matchMe'),
    matchThem: $('#matchThem'),
    matchCopy: $('#matchCopy'),
    btnMatchChat: $('#btnMatchChat'),
    btnMatchKeep: $('#btnMatchKeep'),

    detailModal: $('#detailModal'),
    detailPhoto: $('#detailPhoto'),
    detailName: $('#detailName'),
    detailTopPick: $('#detailTopPick'),
    detailMeta: $('#detailMeta'),
    detailBio: $('#detailBio'),
    detailInterests: $('#detailInterests'),
    detailPromptLabel: $('#detailPromptLabel'),
    detailPromptAnswer: $('#detailPromptAnswer'),
    detailLooking: $('#detailLooking'),
    detailActions: $('#detailActions'),
    btnDetailClose: $('#btnDetailClose'),
    btnDetailPass: $('#btnDetailPass'),
    btnDetailLike: $('#btnDetailLike'),

    confirmModal: $('#confirmModal'),
    confirmCopy: $('#confirmCopy'),
    btnConfirmCancel: $('#btnConfirmCancel'),
    btnConfirmReset: $('#btnConfirmReset'),

    toast: $('#toast'),
  };

  var ui = {
    screen: 'discover',
    animating: false,
    drag: null,
    currentProfile: null,
    detailProfileId: null,
    matchProfileId: null,
    chatProfileId: null,
    toastTimer: null,
    replyTimers: {},
  };

  /* =========================================================
     Boot
     ========================================================= */

  function init() {
    Store.init();
    bindEvents();
    renderAll();
    switchScreen('discover', true);
    syncInert();
  }

  function bindEvents() {
    el.tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        switchScreen(tab.dataset.screen);
      });
    });

    el.btnLike.addEventListener('click', function () {
      performSwipe('like', topCard());
    });
    el.btnPass.addEventListener('click', function () {
      performSwipe('pass', topCard());
    });
    el.btnSuper.addEventListener('click', function () {
      performSwipe('super', topCard());
    });
    el.btnRewind.addEventListener('click', rewind);
    el.btnResetDeck.addEventListener('click', openConfirm);

    el.btnFilters.addEventListener('click', function () {
      toast('Filters are stubbed for now — wire them to profiles in the Supabase build.');
    });
    el.btnHelp.addEventListener('click', function () {
      toast('Drag the card, tap the buttons, or use ← → ↑. Backspace rewinds.');
    });
    el.btnMatchSettings.addEventListener('click', function () {
      toast('Match settings are stubbed for this prototype.');
    });
    el.btnProfileSettings.addEventListener('click', function () {
      toast('Settings arrive with Supabase Auth.');
    });
    el.btnEditProfile.addEventListener('click', function () {
      toast('Profile editing is stubbed — see handoff.md for the Supabase flow.');
    });
    el.btnEmptyGoSwipe.addEventListener('click', function () {
      switchScreen('discover');
    });

    $$('[data-toast]').forEach(function (button) {
      button.addEventListener('click', function () {
        toast(button.dataset.toast);
      });
    });

    el.deck.addEventListener('click', function (event) {
      var infoButton = event.target.closest('[data-action="info"]');
      if (!infoButton) return;
      event.stopPropagation();
      var card = infoButton.closest('.card');
      if (card && card.dataset.depth === '0') openDetail(card.dataset.id);
    });

    el.matchList.addEventListener('click', onMatchEntryClick);
    el.newMatches.addEventListener('click', onMatchEntryClick);

    el.btnChatBack.addEventListener('click', closeChat);
    el.btnChatInfo.addEventListener('click', function () {
      if (ui.chatProfileId) openDetail(ui.chatProfileId);
    });
    el.chatForm.addEventListener('submit', function (event) {
      event.preventDefault();
      sendMessage();
    });
    el.openerChips.addEventListener('click', function (event) {
      var chip = event.target.closest('[data-opener]');
      if (!chip) return;
      el.chatInput.value = chip.dataset.opener;
      sendMessage();
    });

    el.btnMatchChat.addEventListener('click', function () {
      var profileId = ui.matchProfileId;
      closeModal(el.matchModal);
      if (profileId) openChat(profileId);
    });
    el.btnMatchKeep.addEventListener('click', function () {
      closeModal(el.matchModal);
    });
    $('[data-close-match]').addEventListener('click', function () {
      closeModal(el.matchModal);
    });

    el.btnDetailClose.addEventListener('click', closeDetail);
    $('[data-close-detail]').addEventListener('click', closeDetail);
    el.btnDetailPass.addEventListener('click', function () {
      var profileId = ui.detailProfileId;
      closeDetail();
      if (profileId && ui.currentProfile && ui.currentProfile.id === profileId) {
        window.setTimeout(function () {
          performSwipe('pass', topCard());
        }, 40);
      }
    });
    el.btnDetailLike.addEventListener('click', function () {
      var profileId = ui.detailProfileId;
      closeDetail();
      if (profileId && ui.currentProfile && ui.currentProfile.id === profileId) {
        window.setTimeout(function () {
          performSwipe('like', topCard());
        }, 40);
      }
    });

    el.btnResetDemo.addEventListener('click', openConfirm);
    el.btnConfirmCancel.addEventListener('click', function () {
      closeModal(el.confirmModal);
    });
    el.btnConfirmReset.addEventListener('click', resetDemo);
    $('[data-close-confirm]').addEventListener('click', function () {
      closeModal(el.confirmModal);
    });

    document.addEventListener('keydown', onKeyDown);
  }

  /* =========================================================
     Screens
     ========================================================= */

  function switchScreen(name, immediate) {
    var target = name === 'matches' || name === 'profile' ? name : 'discover';
    ui.screen = target;

    var map = {
      discover: el.screenDiscover,
      matches: el.screenMatches,
      profile: el.screenProfile,
    };

    Object.keys(map).forEach(function (key) {
      map[key].classList.toggle('is-active', key === target);
    });

    el.tabs.forEach(function (tab) {
      var active = tab.dataset.screen === target;
      tab.classList.toggle('is-active', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });

    if (target === 'matches') renderMatches();
    if (target === 'profile') renderProfile();

    if (!immediate) {
      var scroll = map[target].querySelector('.page-scroll');
      if (scroll) scroll.scrollTop = 0;
    }
  }

  /* =========================================================
     Deck
     ========================================================= */

  function remainingProfiles() {
    return PROFILES.filter(function (profile) {
      return !Store.isSeen(profile.id);
    });
  }

  function renderAll() {
    renderDeck();
    renderMatches();
    renderProfile();
    syncControls();
    syncTabBadges();
  }

  function renderDeck() {
    var remaining = remainingProfiles();
    ui.currentProfile = remaining[0] || null;
    el.deck.innerHTML = '';

    if (!remaining.length) {
      el.deckEmpty.hidden = false;
      syncControls();
      return;
    }

    el.deckEmpty.hidden = true;

    remaining.slice(0, 3).forEach(function (profile, depth) {
      var card = document.createElement('article');
      card.className = 'card' + (depth === 0 ? ' card--top' : '');
      card.dataset.depth = String(depth);
      card.dataset.id = profile.id;
      card.innerHTML = cardMarkup(profile, depth);
      if (depth === 0) {
        bindCardDrag(card);
      } else {
        card.inert = true;
        card.setAttribute('aria-hidden', 'true');
      }
      el.deck.appendChild(card);
    });

    syncControls();
  }

  function cardMarkup(profile, depth) {
    var interests = profile.interests.slice(0, 3).map(function (interest) {
      return '<span class="chip-tag">' + esc(interest) + '</span>';
    }).join('');

    var verified = profile.verified
      ? '<svg class="verified" viewBox="0 0 24 24" aria-label="Verified profile"><use href="#i-verified"></use></svg>'
      : '';

    var topBadge = profile.topPick
      ? '<span class="pill pill--pick">Top pick</span>'
      : '';

    return (
      '<img class="card__photo" src="' + esc(profilePhoto(profile.photo)) + '" alt="' + esc(profile.name) + '\'s profile photo" draggable="false" ' + (depth === 0 ? 'fetchpriority="high"' : 'loading="lazy"') + '>' +
      '<div class="card__scrim"></div>' +
      '<div class="card__top">' +
        '<div class="card__badges">' + topBadge + '</div>' +
        '<button class="card__info" type="button" data-action="info" aria-label="More about ' + esc(profile.name) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-info"></use></svg>' +
        '</button>' +
      '</div>' +
      '<div class="card__body">' +
        '<div class="card__name-row">' +
          '<h2 class="card__name">' + esc(profile.name) + ' <span class="card__age">' + profile.age + '</span>' + verified + '</h2>' +
          '<span class="card__distance"><svg class="icon" aria-hidden="true"><use href="#i-pin"></use></svg>' + profile.distance + ' km</span>' +
        '</div>' +
        '<p class="card__bio">' + esc(profile.bio) + '</p>' +
        '<div class="chips">' + interests + '</div>' +
      '</div>' +
      '<div class="stamp stamp--like" aria-hidden="true">Like</div>' +
      '<div class="stamp stamp--nope" aria-hidden="true">Nope</div>' +
      '<div class="stamp stamp--super" aria-hidden="true">Super Like</div>'
    );
  }

  /* =========================================================
     Dragging
     ========================================================= */

  function bindCardDrag(card) {
    card.addEventListener('pointerdown', onPointerDown);
    card.addEventListener('pointermove', onPointerMove);
    card.addEventListener('pointerup', onPointerUp);
    card.addEventListener('pointercancel', onPointerCancel);
  }

  function onPointerDown(event) {
    if (ui.animating || ui.screen !== 'discover') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    var card = event.currentTarget;
    if (!card.classList.contains('card--top')) return;
    if (event.target.closest('button, a')) return;

    var now = performance.now();
    ui.drag = {
      card: card,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: now,
      vx: 0,
      vy: 0,
      x: 0,
      y: 0,
      moved: false,
    };

    try {
      card.setPointerCapture(event.pointerId);
    } catch (error) {
      // Older Safari: pointer capture is optional; listeners still work.
    }

    card.classList.add('is-dragging');
    card.style.transition = 'none';
    resetStamps(card);
    event.preventDefault();
  }

  function onPointerMove(event) {
    var drag = ui.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;

    var now = performance.now();
    var dt = Math.max(1, now - drag.lastT);
    drag.vx = (event.clientX - drag.lastX) / dt;
    drag.vy = (event.clientY - drag.lastY) / dt;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastT = now;

    drag.x = event.clientX - drag.startX;
    drag.y = event.clientY - drag.startY;
    if (Math.abs(drag.x) > 6 || Math.abs(drag.y) > 6) drag.moved = true;

    var rotation = clamp(drag.x * 0.055, -16, 16);
    drag.card.style.transform = 'translate(' + drag.x + 'px, ' + drag.y + 'px) rotate(' + rotation + 'deg)';
    updateStamps(drag.card, drag.x, drag.y);
  }

  function onPointerUp(event) {
    var drag = ui.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;

    try {
      drag.card.releasePointerCapture(event.pointerId);
    } catch (error) {
      // ignore
    }

    drag.card.classList.remove('is-dragging');
    ui.drag = null;

    if (!drag.moved) {
      openDetail(drag.card.dataset.id);
      return;
    }

    var dx = drag.x;
    var dy = drag.y;
    var horizontal = Math.abs(dx) > Math.abs(dy) * 0.85;

    if (!horizontal && (dy < -105 || (drag.vy < -0.5 && dy < -32))) {
      performSwipe('super', drag.card);
      return;
    }
    if (dx > 95 || (drag.vx > 0.45 && dx > 35)) {
      performSwipe('like', drag.card);
      return;
    }
    if (dx < -95 || (drag.vx < -0.45 && dx < -35)) {
      performSwipe('pass', drag.card);
      return;
    }

    snapBack(drag.card);
  }

  function onPointerCancel() {
    if (!ui.drag) return;
    var card = ui.drag.card;
    ui.drag = null;
    card.classList.remove('is-dragging');
    snapBack(card);
  }

  function updateStamps(card, dx, dy) {
    var horizontal = Math.abs(dx) > Math.abs(dy) * 0.85;
    var like = horizontal ? clamp(dx / 110, 0, 1) : 0;
    var nope = horizontal ? clamp(-dx / 110, 0, 1) : 0;
    var superLike = dy < 0 ? clamp(-dy / 110, 0, 1) * (horizontal ? 0.35 : 1) : 0;

    setStamp(card, 'like', like);
    setStamp(card, 'nope', nope);
    setStamp(card, 'super', superLike);
  }

  function setStamp(card, name, opacity) {
    var stamp = card.querySelector('.stamp--' + name);
    if (stamp) stamp.style.opacity = opacity ? opacity.toFixed(2) : '0';
  }

  function resetStamps(card) {
    setStamp(card, 'like', 0);
    setStamp(card, 'nope', 0);
    setStamp(card, 'super', 0);
  }

  function snapBack(card) {
    card.style.transition = 'transform 0.38s cubic-bezier(0.22, 1.1, 0.36, 1), opacity 0.2s ease';
    card.style.transform = 'translate(0, 0) rotate(0deg)';
    card.style.opacity = '1';
    resetStamps(card);
  }

  /* =========================================================
     Swiping
     ========================================================= */

  function performSwipe(direction, card) {
    if (ui.animating || !card || !ui.currentProfile) return;
    if (direction === 'super' && Store.superLikesLeft() <= 0) {
      toast('You are out of Super Likes.');
      snapBack(card);
      return;
    }

    var profile = ui.currentProfile;
    ui.animating = true;

    setStamp(card, 'like', direction === 'like' ? 1 : 0);
    setStamp(card, 'nope', direction === 'pass' ? 1 : 0);
    setStamp(card, 'super', direction === 'super' ? 1 : 0);

    var flyX = direction === 'like' ? window.innerWidth * 1.25 : direction === 'pass' ? -window.innerWidth * 1.25 : 0;
    var flyY = direction === 'super' ? -window.innerHeight * 0.9 - 120 : 70;
    var rotate = direction === 'like' ? 18 : direction === 'pass' ? -18 : 0;

    card.classList.remove('is-dragging');
    card.style.transition = 'transform 0.42s cubic-bezier(0.3, 0.1, 0.4, 1), opacity 0.42s ease';
    card.style.transform = 'translate(' + flyX + 'px, ' + flyY + 'px) rotate(' + rotate + 'deg)';
    card.style.opacity = '0';

    window.setTimeout(function () {
      var matched = direction !== 'pass' && Boolean(profile.likesYou);
      var result = Store.recordSwipe(profile.id, direction, matched);
      ui.animating = false;
      ui.currentProfile = null;
      renderAll();

      if (!result.ok) {
        toast('That swipe could not be saved.');
        return;
      }

      if (result.matched) {
        window.setTimeout(function () {
          showMatch(profile);
        }, 80);
      } else if (direction === 'super') {
        toast('Super Like sent to ' + profile.name + '.');
      } else if (direction === 'like') {
        toast('Liked ' + profile.name + '.');
      } else {
        toast('Passed on ' + profile.name + '.');
      }
    }, 380);
  }

  function rewind() {
    if (ui.animating) return;
    var result = Store.rewind();
    if (!result.ok) {
      toast(result.reason === 'empty' ? 'Nothing to rewind yet.' : 'No rewinds left.');
      return;
    }
    renderAll();
    toast('Rewound ' + result.profile.name + '.');
  }

  function syncControls() {
    var hasCard = Boolean(ui.currentProfile);
    var supers = Store.superLikesLeft();
    var rewinds = Store.rewindsLeft();
    el.btnLike.disabled = !hasCard || ui.animating;
    el.btnPass.disabled = !hasCard || ui.animating;
    el.btnSuper.disabled = !hasCard || ui.animating || supers <= 0;
    el.btnRewind.disabled = !Store.canRewind() || ui.animating;
    el.superBadge.textContent = String(supers);
    el.rewindBadge.textContent = String(rewinds);
    el.btnSuper.setAttribute('aria-label', 'Super Like, ' + supers + ' left');
    el.btnRewind.setAttribute('aria-label', 'Rewind last swipe, ' + rewinds + ' left');
  }

  /* =========================================================
     Matches
     ========================================================= */

  function lastActivity(match) {
    if (match.messages && match.messages.length) {
      return match.messages[match.messages.length - 1].at;
    }
    return match.matchedAt;
  }

  function getMatchEntries() {
    return Store.getMatches()
      .map(function (match) {
        return { match: match, profile: profileById[match.profileId] };
      })
      .filter(function (entry) {
        return Boolean(entry.profile);
      })
      .sort(function (a, b) {
        return lastActivity(b.match) - lastActivity(a.match);
      });
  }

  function renderMatches() {
    var entries = getMatchEntries();
    var newEntries = entries.filter(function (entry) {
      return !entry.match.messages.length;
    });

    el.matchCount.textContent = String(entries.length);
    el.newMatchesSection.hidden = newEntries.length === 0;
    el.matchesEmpty.hidden = entries.length > 0;

    el.newMatches.innerHTML = newEntries.map(function (entry) {
      return (
        '<button class="new-match" type="button" data-profile-id="' + esc(entry.profile.id) + '" aria-label="Chat with ' + esc(entry.profile.name) + '">' +
          '<span class="new-match__avatar"><img src="' + esc(profilePhoto(entry.profile.photo)) + '" alt="" loading="lazy"></span>' +
          '<span>' + esc(entry.profile.name) + '</span>' +
        '</button>'
      );
    }).join('');

    el.matchList.innerHTML = entries.map(function (entry) {
      var match = entry.match;
      var profile = entry.profile;
      var last = match.messages.length ? match.messages[match.messages.length - 1] : null;
      var preview = last
        ? (last.from === 'me' ? 'You: ' : '') + last.text
        : 'You matched — say hi 👋';
      var time = relativeTime(last ? last.at : match.matchedAt);

      return (
        '<button class="match-row' + (match.unread ? ' is-unread' : '') + '" type="button" data-profile-id="' + esc(profile.id) + '" aria-label="Open conversation with ' + esc(profile.name) + '">' +
          '<span class="match-row__avatar"><img src="' + esc(profilePhoto(profile.photo)) + '" alt="" loading="lazy"></span>' +
          '<span class="match-row__body">' +
            '<span class="match-row__top">' +
              '<span class="match-row__name">' + esc(profile.name) + '</span>' +
              '<span class="match-row__time">' + esc(time) + '</span>' +
            '</span>' +
            '<span class="match-row__preview">' + esc(preview) + '</span>' +
          '</span>' +
          (match.unread ? '<span class="match-row__dot" aria-label="Unread"></span>' : '') +
        '</button>'
      );
    }).join('');

    el.messagesNote.textContent = entries.length
      ? entries.length + (entries.length === 1 ? ' conversation' : ' conversations')
      : '';

    syncTabBadges();
  }

  function onMatchEntryClick(event) {
    var entry = event.target.closest('[data-profile-id]');
    if (!entry) return;
    openChat(entry.dataset.profileId);
  }

  function syncTabBadges() {
    var unread = Store.unreadCount();
    el.matchesDot.hidden = unread === 0;
    document.title = (unread ? '(' + unread + ') ' : '') + 'Tinder — Swipe. Match. Chat.';
  }

  /* =========================================================
     Profile
     ========================================================= */

  function renderProfile() {
    var stats = Store.stats();
    el.mePhoto.src = profilePhoto(CURRENT_USER.photo);
    el.mePhoto.alt = CURRENT_USER.name + "'s profile photo";
    el.meName.textContent = CURRENT_USER.name + ', ' + CURRENT_USER.age;
    el.meLocation.textContent = CURRENT_USER.location;
    el.meBio.textContent = CURRENT_USER.bio;
    el.statLikes.textContent = String(stats.likes);
    el.statMatches.textContent = String(Store.getMatches().length);
    el.statSuper.textContent = String(Store.superLikesLeft());
  }

  /* =========================================================
     Chat
     ========================================================= */

  function openChat(profileId) {
    var match = Store.getMatch(profileId);
    var profile = profileById[profileId];
    if (!match || !profile) return;

    ui.chatProfileId = profileId;
    switchScreen('matches');

    el.chatName.textContent = profile.name;
    el.chatAvatar.src = profilePhoto(profile.photo);
    el.chatAvatar.alt = profile.name;
    el.chatStatus.innerHTML = '<span class="online-dot"></span>' + (match.messages.length ? 'Active recently' : 'You matched — say hi');

    Store.markRead(profileId);
    el.chatView.classList.add('is-open');
    el.chatView.setAttribute('aria-hidden', 'false');
    syncInert();
    renderChat();
    renderMatches();
    syncTabBadges();

    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
      window.setTimeout(function () {
        el.chatInput.focus({ preventScroll: true });
      }, 320);
    }
  }

  function closeChat() {
    if (!ui.chatProfileId) return;
    el.chatView.classList.remove('is-open');
    el.chatView.setAttribute('aria-hidden', 'true');
    ui.chatProfileId = null;
    syncInert();
    renderMatches();
    syncTabBadges();
  }

  function renderChat() {
    if (!ui.chatProfileId) return;
    var match = Store.getMatch(ui.chatProfileId);
    var profile = profileById[ui.chatProfileId];
    if (!match || !profile) return;

    el.chatStatus.innerHTML = '<span class="online-dot"></span>' + (match.messages.length ? 'Active recently' : 'You matched — say hi');

    if (!match.messages.length) {
      el.chatMessages.innerHTML =
        '<div class="chat-empty">' +
          '<img src="' + esc(profilePhoto(profile.photo)) + '" alt="" />' +
          '<h3>You matched with ' + esc(profile.name) + '</h3>' +
          '<p>You both liked each other. Start with something better than “hey”.</p>' +
        '</div>';
    } else {
      el.chatMessages.innerHTML =
        '<span class="chat__day">Today</span>' +
        match.messages.map(function (message) {
          var mine = message.from === 'me';
          var text = esc(message.text).replace(/\n/g, '<br>');
          return (
            '<div class="bubble-row' + (mine ? ' is-me' : '') + '">' +
              '<div class="bubble">' + text + '<span class="bubble__time">' + esc(formatTime(message.at)) + '</span></div>' +
            '</div>'
          );
        }).join('');
    }

    el.chatOpeners.hidden = match.messages.length > 0;
    if (!match.messages.length) {
      el.openerChips.innerHTML = profile.openers.map(function (opener) {
        return '<button class="opener-chip" type="button" data-opener="' + esc(opener) + '">' + esc(opener) + '</button>';
      }).join('');
    } else {
      el.openerChips.innerHTML = '';
    }

    requestAnimationFrame(function () {
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    });
  }

  function sendMessage() {
    var profileId = ui.chatProfileId;
    if (!profileId) return;
    var text = el.chatInput.value.trim();
    if (!text) return;

    Store.addMessage(profileId, 'me', text);
    el.chatInput.value = '';
    renderChat();
    renderMatches();
    syncTabBadges();

    var profile = profileById[profileId];
    if (profile) scheduleReply(profile);
  }

  function scheduleReply(profile) {
    if (!profile.replies || !profile.replies.length) return;

    window.clearTimeout(ui.replyTimers[profile.id]);

    var match = Store.getMatch(profile.id);
    if (!match) return;
    var theirMessages = match.messages.filter(function (message) {
      return message.from === 'them';
    }).length;
    var reply = profile.replies[theirMessages % profile.replies.length];
    var delay = 1200 + Math.random() * 900;

    ui.replyTimers[profile.id] = window.setTimeout(function () {
      if (!Store.getMatch(profile.id)) return;
      var isOpen = ui.chatProfileId === profile.id && el.chatView.classList.contains('is-open');
      Store.addMessage(profile.id, 'them', reply);

      if (isOpen) {
        Store.markRead(profile.id);
        renderChat();
      }
      renderMatches();
      syncTabBadges();
    }, delay);
  }

  /* =========================================================
     Match modal
     ========================================================= */

  function showMatch(profile) {
    var match = Store.getMatch(profile.id);
    ui.matchProfileId = profile.id;

    el.matchName.textContent = profile.name;
    el.matchMe.src = profilePhoto(CURRENT_USER.photo);
    el.matchMe.alt = CURRENT_USER.name;
    el.matchThem.src = profilePhoto(profile.photo);
    el.matchThem.alt = profile.name;
    el.matchCopy.textContent = match && match.superLike
      ? 'A Super Like that turned into a match. Definitely worth a message.'
      : 'You both liked each other. Break the ice with something better than “hey”.';

    el.matchHearts.innerHTML = '';
    for (var i = 0; i < 14; i += 1) {
      var heart = document.createElement('span');
      heart.className = 'heart';
      heart.textContent = '♥';
      heart.style.left = (5 + Math.random() * 90) + '%';
      heart.style.animationDelay = (Math.random() * 2.8).toFixed(2) + 's';
      heart.style.fontSize = (9 + Math.random() * 10).toFixed(0) + 'px';
      el.matchHearts.appendChild(heart);
    }

    openModal(el.matchModal);
    window.setTimeout(function () {
      el.btnMatchChat.focus({ preventScroll: true });
    }, 120);
  }

  /* =========================================================
     Detail sheet
     ========================================================= */

  function openDetail(profileId) {
    var profile = profileById[profileId];
    if (!profile) return;

    ui.detailProfileId = profileId;
    el.detailPhoto.src = profilePhoto(profile.photo);
    el.detailPhoto.alt = profile.name;
    el.detailName.innerHTML = esc(profile.name) + ', ' + profile.age + (profile.verified
      ? ' <svg class="verified" viewBox="0 0 24 24" aria-label="Verified profile"><use href="#i-verified"></use></svg>'
      : '');
    el.detailTopPick.hidden = !profile.topPick;
    el.detailMeta.textContent = profile.job + ' · ' + profile.area + ' · ' + profile.distance + ' km away';
    el.detailBio.textContent = profile.bio;
    el.detailInterests.innerHTML = profile.interests.map(function (interest) {
      return '<span class="chip-tag">' + esc(interest) + '</span>';
    }).join('');
    el.detailPromptLabel.textContent = profile.prompt.label;
    el.detailPromptAnswer.textContent = profile.prompt.answer;
    el.detailLooking.textContent = 'Looking for: ' + profile.lookingFor;

    var canAct = Boolean(ui.currentProfile && ui.currentProfile.id === profileId && !Store.isSeen(profileId));
    el.detailActions.hidden = !canAct;

    openModal(el.detailModal);
    window.setTimeout(function () {
      el.btnDetailClose.focus({ preventScroll: true });
    }, 120);
  }

  function closeDetail() {
    closeModal(el.detailModal);
    ui.detailProfileId = null;
  }

  /* =========================================================
     Reset
     ========================================================= */

  function openConfirm() {
    el.confirmCopy.textContent = 'This clears your swipes, matches and chats from this browser, then restores the demo match.';
    openModal(el.confirmModal);
    window.setTimeout(function () {
      el.btnConfirmCancel.focus({ preventScroll: true });
    }, 120);
  }

  function resetDemo() {
    Object.keys(ui.replyTimers).forEach(function (profileId) {
      window.clearTimeout(ui.replyTimers[profileId]);
    });
    ui.replyTimers = {};

    Store.reset();
    closeModal(el.confirmModal);
    closeModal(el.matchModal);
    closeModal(el.detailModal);
    closeChat();
    ui.animating = false;
    ui.drag = null;
    ui.currentProfile = null;
    ui.detailProfileId = null;
    renderAll();
    switchScreen('discover', true);
    toast('Demo reset. Fresh deck, fresh matches.');
  }

  /* =========================================================
     Utilities
     ========================================================= */

  function openModal(modal) {
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    window.clearTimeout(ui.toastTimer);
    el.toast.classList.remove('is-visible');
    syncInert();
  }

  function closeModal(modal) {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    if (modal === el.matchModal) ui.matchProfileId = null;
    syncInert();
  }

  function anyModalOpen() {
    return el.matchModal.classList.contains('is-open') ||
      el.detailModal.classList.contains('is-open') ||
      el.confirmModal.classList.contains('is-open');
  }

  function syncInert() {
    var modalOpen = anyModalOpen();
    var chatOpen = el.chatView.classList.contains('is-open');
    var background = modalOpen || chatOpen;

    [el.appMain, el.tabbar].forEach(function (node) {
      if (!node) return;
      node.inert = background;
      node.setAttribute('aria-hidden', background ? 'true' : 'false');
    });
    el.chatView.inert = modalOpen;
  }

  function toast(message) {
    window.clearTimeout(ui.toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    ui.toastTimer = window.setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 2800);
  }

  function relativeTime(timestamp) {
    var diff = Math.max(0, Date.now() - timestamp);
    if (diff < 60 * 1000) return 'now';
    if (diff < 60 * 60 * 1000) return Math.floor(diff / (60 * 1000)) + 'm';
    if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / (60 * 60 * 1000)) + 'h';
    if (diff < 7 * 24 * 60 * 60 * 1000) return Math.floor(diff / (24 * 60 * 60 * 1000)) + 'd';
    return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function formatTime(timestamp) {
    try {
      return new Date(timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    } catch (error) {
      return '';
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      if (el.confirmModal.classList.contains('is-open')) {
        closeModal(el.confirmModal);
        return;
      }
      if (el.detailModal.classList.contains('is-open')) {
        closeDetail();
        return;
      }
      if (el.matchModal.classList.contains('is-open')) {
        closeModal(el.matchModal);
        return;
      }
      if (el.chatView.classList.contains('is-open')) {
        closeChat();
      }
      return;
    }

    var tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target.isContentEditable) return;
    if (ui.screen !== 'discover' || anyModalOpen() || el.chatView.classList.contains('is-open')) return;

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      performSwipe('pass', topCard());
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      performSwipe('like', topCard());
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      performSwipe('super', topCard());
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      rewind();
    }
  }

  init();
})();
