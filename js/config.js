/**
 * Runtime configuration.
 *
 * Both values below are public by design: the Supabase publishable (anon) key
 * is meant to ship to browsers. Row Level Security in supabase/schema.sql is
 * what protects the data. Never put a secret / service_role key here.
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://udfemoobknnbgvoeejwk.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_Hm0QEeWjA0ibXPcPHUPL2g_e1LQ4VcF',

  // Supabase Storage bucket that holds profile photos.
  SUPABASE_BUCKET: 'profile-photos',
};
