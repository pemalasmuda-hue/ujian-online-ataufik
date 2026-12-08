// Konfigurasi Koneksi Supabase Terpusat
const rawSupabaseUrl = "https://ajkvrlztomlavmfztqus.supabase.co/rest/v1/";
const SUPABASE_URL = rawSupabaseUrl.replace(/\/rest\/v1\/?$/, "");
const SUPABASE_ANON_KEY = "sb_publishable_WS-NAoT3P_ExAvStucxzug_Ws3Cz3q5";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
