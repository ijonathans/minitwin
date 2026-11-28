// Supabase connection (publishable key: safe in the browser; row-level security protects the data).
const SUPABASE_URL = "https://txlqioqdekesxbgqdosp.supabase.co";
const SUPABASE_KEY = "sb_publishable_fWwWzuiCVLHP1VVUEGS-Hg_GzbSxNsj";
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
if (!sb) console.warn("Supabase library failed to load; using built-in catalog.");
