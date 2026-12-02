/**
 * Tinder demo — runtime configuration.
 *
 * This file is intentionally public. The Supabase "anon" key is designed to be
 * shipped to browsers; Row Level Security (RLS) in supabase/schema.sql is what
 * protects the data.
 *
 * The demo runs entirely from localStorage until you finish the Supabase
 * integration. See handoff.md for the exact steps.
 */
window.APP_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',

  // Supabase Storage bucket that holds profile photos.
  SUPABASE_BUCKET: 'profile-photos',

  // Folder inside the bucket used by the demo seed images.
  // User uploads should use their auth uid as the folder (see schema.sql).
  SUPABASE_PHOTO_PREFIX: 'profiles',

  // Flip to true after uploading the seed images to Supabase Storage.
  USE_SUPABASE_IMAGES: false,

  // Reserved for the backend migration; the demo ignores it for now.
  USE_SUPABASE_BACKEND: false,
};
