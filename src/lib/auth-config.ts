import crypto from "node:crypto";
import type { NextAuthOptions } from "next-auth";
import { getDefaultOwnerEmail } from "@/lib/app-env";

export const DUMMY_GOOGLE_CLIENT_ID = "dummy-google-client-id";
export const DUMMY_GOOGLE_CLIENT_SECRET = "dummy-google-client-secret";

const AUTH_SECRET_PLACEHOLDER_RE =
  /^(?:replace-with-|your-|example-)|placeholder|changeme|staging-only-secret/i;

export type ResolvedGoogleCredentials = {
  clientId: string;
  clientSecret: string;
  configured: boolean;
};

export type EnvLike = Record<string, string | undefined>;

export function resolveGoogleCredentials(
  env: EnvLike = process.env,
): ResolvedGoogleCredentials {
  const rawClientId = (env.GOOGLE_CLIENT_ID ?? env.AUTH_GOOGLE_ID ?? "").trim();
  const rawClientSecret = (
    env.GOOGLE_CLIENT_SECRET ??
    env.AUTH_GOOGLE_SECRET ??
    ""
  ).trim();

  const configured =
    Boolean(rawClientId && rawClientSecret) &&
    !rawClientId.startsWith("dummy") &&
    !rawClientSecret.startsWith("dummy") &&
    rawClientId !== "your-google-client-id" &&
    rawClientSecret !== "your-google-client-secret";

  return {
    clientId: rawClientId || DUMMY_GOOGLE_CLIENT_ID,
    clientSecret: rawClientSecret || DUMMY_GOOGLE_CLIENT_SECRET,
    configured,
  };
}

export function resolveAuthUrl(env: EnvLike = process.env): string {
  return (env.NEXTAUTH_URL ?? env.AUTH_URL ?? "").trim();
}

function sha256TimingSafeEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Checks whether an HTTP Host header refers strictly to local loopback.
 */
export function isLoopbackHostHeader(host: string | null | undefined): boolean {
  if (!host || typeof host !== "string") return false;
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed === "::1" || trimmed === "[::1]") return true;
  if (/^\[::1\]:\d{1,5}$/.test(trimmed)) return true;
  const withoutPort = trimmed.replace(/:\d{1,5}$/, "");
  return withoutPort === "localhost" || withoutPort === "127.0.0.1";
}

function isLocalLoopbackAuthUrl(url: string): boolean {
  const lowered = url.trim().toLowerCase();
  return (
    lowered.startsWith("http://localhost") ||
    lowered.startsWith("http://127.0.0.1") ||
    lowered.startsWith("http://[::1]")
  );
}

/**
 * Fail-closed gate for env-driven local staging credentials login.
 * Active ONLY when running local staging (APP_ENV=stg, non-Vercel, dev or loopback URL,
 * loopback Host header when present, and both LOCAL_DEV_LOGIN_USER & LOCAL_DEV_LOGIN_PASS set).
 */
export function isLocalStagingLoginAllowed(params: {
  env?: EnvLike;
  hostHeader?: string | null;
} = {}): boolean {
  const env = params.env ?? process.env;

  // 1. Must explicitly be staging mode via server-only APP_ENV
  const rawAppEnv = (env.APP_ENV ?? "prod").trim().toLowerCase();
  if (rawAppEnv !== "stg" && rawAppEnv !== "staging") {
    return false;
  }

  // 2. Never allowed on Vercel deployments
  if (env.VERCEL && env.VERCEL.trim() !== "" && env.VERCEL.trim() !== "0") {
    return false;
  }

  // 3. Must be non-production NODE_ENV OR configured with a local loopback AUTH_URL / NEXTAUTH_URL
  const authUrl = resolveAuthUrl(env);
  const isLocalRuntime =
    env.NODE_ENV !== "production" || isLocalLoopbackAuthUrl(authUrl);
  if (!isLocalRuntime) {
    return false;
  }

  // 4. When Host header is present on the request, it must be loopback
  if (params.hostHeader !== undefined && params.hostHeader !== null) {
    if (!isLoopbackHostHeader(params.hostHeader)) {
      return false;
    }
  }

  // 5. Both env credentials must be explicitly configured
  const expectedUser = env.LOCAL_DEV_LOGIN_USER?.trim() ?? "";
  const expectedPass = env.LOCAL_DEV_LOGIN_PASS ?? "";
  if (!expectedUser || !expectedPass) {
    return false;
  }

  return true;
}

export type LocalDevStagingUser = {
  id: string;
  email: string;
  name: string;
};

/**
 * Verifies local staging credentials against LOCAL_DEV_LOGIN_USER / LOCAL_DEV_LOGIN_PASS
 * using constant-time SHA-256 comparison. Returns null if disabled or invalid.
 */
export function verifyLocalDevStagingCredentials(params: {
  identifier: string;
  password: string;
  hostHeader?: string | null;
  env?: EnvLike;
}): LocalDevStagingUser | null {
  const env = params.env ?? process.env;
  if (!isLocalStagingLoginAllowed({ env, hostHeader: params.hostHeader })) {
    return null;
  }

  const expectedUser = env.LOCAL_DEV_LOGIN_USER?.trim() ?? "";
  const expectedPass = env.LOCAL_DEV_LOGIN_PASS ?? "";
  const providedUser = params.identifier.trim();
  const providedPass = params.password;

  if (!providedUser || !providedPass) {
    return null;
  }

  const userMatches = sha256TimingSafeEqual(providedUser, expectedUser);
  const passMatches = sha256TimingSafeEqual(providedPass, expectedPass);
  if (!userMatches || !passMatches) {
    return null;
  }

  const email = (
    env.LOCAL_DEV_LOGIN_EMAIL?.trim() || getDefaultOwnerEmail()
  ).toLowerCase();

  return {
    id: "local-staging-dev",
    email,
    name: expectedUser,
  };
}

/**
 * Strictly resolves NextAuth signing secret from AUTH_SECRET or NEXTAUTH_SECRET.
 * Fail-closed: never falls back to a hardcoded secret and rejects placeholders.
 */
export function resolveAuthSecret(
  env: EnvLike = process.env,
): string | undefined {
  const explicit = env.AUTH_SECRET?.trim() || env.NEXTAUTH_SECRET?.trim();
  if (!explicit) {
    return undefined;
  }
  if (explicit.length < 16 || AUTH_SECRET_PLACEHOLDER_RE.test(explicit)) {
    return undefined;
  }
  return explicit;
}

/**
 * Determines NextAuth `useSecureCookies` from explicit URL / Vercel env.
 * Returns `undefined` when no URL or Vercel flag is present so NextAuth
 * auto-detects from the incoming request origin.
 */
export function resolveUseSecureCookies(
  env: EnvLike = process.env,
): boolean | undefined {
  const authUrl = resolveAuthUrl(env).toLowerCase();

  if (
    authUrl.startsWith("https://") ||
    env.VERCEL === "1" ||
    env.VERCEL_ENV === "production"
  ) {
    return true;
  }

  if (authUrl.startsWith("http://")) {
    return false;
  }

  return undefined;
}

/**
 * Determines whether proxy `getToken` should read the `__Secure-` session cookie.
 * Matches `resolveUseSecureCookies` without forcing secure cookies solely due to
 * `NODE_ENV=production` on local `http://localhost` builds.
 */
export function shouldProxyUseSecureCookie(params: {
  env?: EnvLike;
  requestProtocol?: string;
  forwardedProto?: string | null;
}): boolean {
  const env = params.env ?? process.env;
  const configured = resolveUseSecureCookies(env);
  if (configured !== undefined) {
    return configured;
  }

  const reqProto = params.requestProtocol?.replace(/:$/, "").toLowerCase();
  const forwardedProto = params.forwardedProto
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();

  return reqProto === "https" || forwardedProto === "https";
}

function normalizeEmailCandidate(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : undefined;
}

export type AuthCallbackDeps = {
  isEmailAllowed: (email: string) => Promise<boolean>;
  isPasswordAuthEnabled: () => boolean;
  getDefaultOwnerEmail?: () => string;
};

export function createAuthCallbacks(
  deps: AuthCallbackDeps,
): NonNullable<NextAuthOptions["callbacks"]> {
  const getDefaultEmail = deps.getDefaultOwnerEmail ?? getDefaultOwnerEmail;

  return {
    async signIn({ user, profile, account }) {
      if (account?.provider === "credentials" && !deps.isPasswordAuthEnabled()) {
        return "/sign-in?error=PasswordAuthDisabled";
      }

      const email =
        normalizeEmailCandidate(user?.email) ??
        normalizeEmailCandidate(profile?.email);

      if (!email) {
        return "/sign-in?error=MissingEmail";
      }

      if (
        account?.provider === "google" &&
        profile &&
        "email_verified" in profile &&
        profile.email_verified === false
      ) {
        return "/sign-in?error=EmailNotVerified";
      }

      return true;
    },
    async jwt({ token, user, profile, account }) {
      const email =
        normalizeEmailCandidate(user?.email) ??
        normalizeEmailCandidate(token.email) ??
        normalizeEmailCandidate(profile?.email);

      if (account?.provider) {
        token.authProvider = account.provider;
      }

      if (email) {
        token.email = email;
        try {
          token.isAllowed = await deps.isEmailAllowed(email);
        } catch (error) {
          console.error("jwt callback isEmailAllowed error:", error);
          const defaultEmail = normalizeEmailCandidate(getDefaultEmail());
          token.isAllowed = Boolean(defaultEmail && email === defaultEmail);
        }
      } else {
        token.isAllowed = false;
      }

      return token;
    },
    async session({ session, token }) {
      session.user = {
        ...session.user,
        email: normalizeEmailCandidate(token.email) ?? session.user?.email,
        name: typeof token.name === "string" ? token.name : session.user?.name,
        image:
          typeof token.picture === "string"
            ? token.picture
            : session.user?.image,
      };
      return session;
    },
  };
}
