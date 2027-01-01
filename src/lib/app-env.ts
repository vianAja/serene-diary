export type AppEnvMode = "stg" | "prod";

export function getAppEnv(): AppEnvMode {
  // Server-side security boundary must ONLY trust server env APP_ENV, never NEXT_PUBLIC_APP_ENV
  const raw = (process.env.APP_ENV ?? "prod").trim().toLowerCase();

  if (raw === "stg" || raw === "staging") {
    return "stg";
  }

  return "prod";
}

export function isStagingMode(): boolean {
  return getAppEnv() === "stg";
}

export function isPasswordAuthEnabled(): boolean {
  return isStagingMode();
}

export function getGoogleOAuthEnv(): {
  clientId: string;
  clientSecret: string;
} {
  const clientId = (
    process.env.GOOGLE_CLIENT_ID ??
    process.env.AUTH_GOOGLE_ID ??
    ""
  ).trim();
  const clientSecret = (
    process.env.GOOGLE_CLIENT_SECRET ??
    process.env.AUTH_GOOGLE_SECRET ??
    ""
  ).trim();

  return { clientId, clientSecret };
}

export function isGoogleAuthConfigured(): boolean {
  const { clientId, clientSecret } = getGoogleOAuthEnv();

  if (!clientId || !clientSecret) {
    return false;
  }

  return (
    !clientId.startsWith("dummy") &&
    !clientSecret.startsWith("dummy") &&
    clientId !== "your-google-client-id" &&
    clientSecret !== "your-google-client-secret"
  );
}

export function getDefaultOwnerEmail(): string {
  return (process.env.ALLOWED_EMAIL ?? "najwanoctavian@gmail.com")
    .trim()
    .toLowerCase();
}
