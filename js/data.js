/**
 * Shared data holders and image resolution.
 *
 * CURRENT_USER and PROFILES start empty and are filled in place by
 * TinderStore.load() after the user signs in. There is no seeded demo data.
 */
(function () {
  'use strict';

  var config = window.APP_CONFIG || {};

  // Neutral avatar (initial on a gradient) for people without a photo yet.
  function placeholder(name) {
    var initial = String(name || '?').trim().charAt(0).toUpperCase() || '?';
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fd267d"/><stop offset="1" stop-color="#6d28d9"/>' +
      '</linearGradient></defs>' +
      '<rect width="800" height="1000" fill="url(#g)"/>' +
      '<text x="400" y="560" font-family="Segoe UI, Arial, sans-serif" font-size="360" font-weight="700" ' +
      'fill="#ffffff" fill-opacity=".85" text-anchor="middle">' + initial.replace(/[<&>]/g, '?') + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  // Accepts a full URL / data URI, or a bucket-relative storage path.
  function profilePhoto(file) {
    if (!file) return '';
    if (/^(https?:|data:|blob:)/i.test(file)) return file;
    var base = String(config.SUPABASE_URL || '').replace(/\/+$/, '');
    var bucket = config.SUPABASE_BUCKET || 'profile-photos';
    var path = String(file).replace(/^\/+/, '');
    var encoded = path.split('/').map(encodeURIComponent).join('/');
    return base + '/storage/v1/object/public/' + bucket + '/' + encoded;
  }

  window.TinderData = {
    CURRENT_USER: {
      id: '',
      name: '',
      age: null,
      job: '',
      location: '',
      photo: '',
      bio: '',
      interests: [],
    },
    PROFILES: [],
    profilePhoto: profilePhoto,
    placeholder: placeholder,
  };
})();
