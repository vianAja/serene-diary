export type AppEnvMode = "stg" | "prod";

export function getAppEnv(): AppEnvMode {
  const raw = (
    process.env.APP_ENV ??
    process.env.NEXT_PUBLIC_APP_ENV ??
    "prod"
  )
    .trim()
    .toLowerCase();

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

export function isGoogleAuthConfigured(): boolean {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";

  if (!clientId || !clientSecret) {
    return false;
  }

  return (
    !clientId.startsWith("dummy") &&
    !clientSecret.startsWith("dummy") &&
    clientId !== "your-google-client-id"
  );
}

export function getDefaultOwnerEmail(): string {
  return (process.env.ALLOWED_EMAIL ?? "najwanoctavian@gmail.com")
    .trim()
    .toLowerCase();
}
