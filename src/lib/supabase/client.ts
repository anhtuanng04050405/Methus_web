import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const PLACEHOLDER_URL = "https://YOUR_PROJECT_ID.supabase.co";
const PLACEHOLDER_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://asdvriheihnkzawvemfj.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_ZHsn6FcD0E8RUh_S632Y_Q_fR5kuNeg";

export const isSupabaseConfigured =
  SUPABASE_URL !== PLACEHOLDER_URL &&
  SUPABASE_PUBLISHABLE_KEY !== PLACEHOLDER_KEY &&
  SUPABASE_URL.trim().length > 0 &&
  SUPABASE_PUBLISHABLE_KEY.trim().length > 0;

let browserClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return browserClient;
}
