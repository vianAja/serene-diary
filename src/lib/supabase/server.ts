import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let adminClient: SupabaseClient | null = null;

export function getSupabaseConfig() {
  const url = (
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    ""
  ).trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ""
  ).trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    ""
  ).trim();

  return {
    url,
    publishableKey,
    secretKey,
  };
}

export function isSupabaseConfigured(): boolean {
  const { url, secretKey } = getSupabaseConfig();
  return Boolean(url && secretKey);
}

/**
 * Server-only Supabase admin client using SUPABASE_SECRET_KEY (or service role key).
 * Never import this from client components.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  const { url, secretKey } = getSupabaseConfig();
  if (!url || !secretKey) {
    return null;
  }

  if (!adminClient) {
    adminClient = createClient(url, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return adminClient;
}

/**
 * Creates a short-lived Supabase Auth client for signInWithPassword verification.
 */
export function createSupabaseAuthClient(): SupabaseClient | null {
  const { url, publishableKey, secretKey } = getSupabaseConfig();
  const apiKey = publishableKey || secretKey;

  if (!url || !apiKey) {
    return null;
  }

  return createClient(url, apiKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
