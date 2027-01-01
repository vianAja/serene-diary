import assert from "node:assert/strict";
import test from "node:test";
import {
  DUMMY_GOOGLE_CLIENT_ID,
  DUMMY_GOOGLE_CLIENT_SECRET,
  createAuthCallbacks,
  isLocalStagingLoginAllowed,
  isLoopbackHostHeader,
  resolveAuthSecret,
  resolveAuthUrl,
  resolveGoogleCredentials,
  resolveUseSecureCookies,
  shouldProxyUseSecureCookie,
  verifyLocalDevStagingCredentials,
} from "../auth-config";

test("resolveGoogleCredentials trims values, falls back to AUTH_GOOGLE_*, and detects placeholders", () => {
  const fromGoogleVars = resolveGoogleCredentials({
    GOOGLE_CLIENT_ID: "  123-abc.apps.googleusercontent.com  ",
    GOOGLE_CLIENT_SECRET: "  GOCSPX-secret-value  ",
  });
  assert.equal(fromGoogleVars.configured, true);
  assert.equal(fromGoogleVars.clientId, "123-abc.apps.googleusercontent.com");
  assert.equal(fromGoogleVars.clientSecret, "GOCSPX-secret-value");

  const fromAuthGoogleVars = resolveGoogleCredentials({
    AUTH_GOOGLE_ID: "456-def.apps.googleusercontent.com",
    AUTH_GOOGLE_SECRET: "GOCSPX-alt-secret",
  });
  assert.equal(fromAuthGoogleVars.configured, true);
  assert.equal(fromAuthGoogleVars.clientId, "456-def.apps.googleusercontent.com");
  assert.equal(fromAuthGoogleVars.clientSecret, "GOCSPX-alt-secret");

  const missing = resolveGoogleCredentials({});
  assert.equal(missing.configured, false);
  assert.equal(missing.clientId, DUMMY_GOOGLE_CLIENT_ID);
  assert.equal(missing.clientSecret, DUMMY_GOOGLE_CLIENT_SECRET);

  const dummy = resolveGoogleCredentials({
    GOOGLE_CLIENT_ID: "dummy-google-client-id",
    GOOGLE_CLIENT_SECRET: "dummy-google-client-secret",
  });
  assert.equal(dummy.configured, false);
});

test("resolveAuthSecret requires strong explicit secrets in both prod and stg (fail-closed, no hardcoded fallback)", () => {
  const strongProd = "prod-secret-value-with-enough-entropy-2027";
  const strongStg = "staging-secret-value-with-enough-entropy-2027";

  assert.equal(
    resolveAuthSecret({
      APP_ENV: "prod",
      AUTH_SECRET: `  ${strongProd}  `,
    }),
    strongProd,
  );
  assert.equal(
    resolveAuthSecret({
      APP_ENV: "stg",
      NEXTAUTH_SECRET: strongStg,
    }),
    strongStg,
  );
  // Missing secrets fail closed in BOTH prod and stg (F-06)
  assert.equal(resolveAuthSecret({ APP_ENV: "prod" }), undefined);
  assert.equal(resolveAuthSecret({ APP_ENV: "stg" }), undefined);
  // Placeholder & short secrets are rejected
  assert.equal(
    resolveAuthSecret({
      APP_ENV: "stg",
      AUTH_SECRET: "replace-with-local-staging-secret",
    }),
    undefined,
  );
  assert.equal(
    resolveAuthSecret({
      APP_ENV: "prod",
      AUTH_SECRET: "short-secret",
    }),
    undefined,
  );
});

test("resolveAuthUrl and cookie security match local HTTP vs Vercel HTTPS accurately", () => {
  assert.equal(resolveAuthUrl({ AUTH_URL: "  http://localhost:3000  " }), "http://localhost:3000");

  // Local HTTP production build (NODE_ENV=production, no VERCEL=1) MUST NOT force secure cookies
  const localProdEnv: NodeJS.ProcessEnv = {
    APP_ENV: "prod",
    NODE_ENV: "production",
    NEXTAUTH_URL: "http://localhost:3000",
  };
  assert.equal(resolveUseSecureCookies(localProdEnv), false);
  assert.equal(
    shouldProxyUseSecureCookie({
      env: localProdEnv,
      requestProtocol: "http:",
      forwardedProto: null,
    }),
    false,
  );

  // Local HTTP staging build (NODE_ENV=production, no VERCEL=1) MUST NOT force secure cookies
  const localStgEnv: NodeJS.ProcessEnv = {
    APP_ENV: "stg",
    NODE_ENV: "production",
    NEXTAUTH_URL: "http://localhost:3000",
  };
  assert.equal(resolveUseSecureCookies(localStgEnv), false);
  assert.equal(
    shouldProxyUseSecureCookie({
      env: localStgEnv,
      requestProtocol: "http:",
      forwardedProto: null,
    }),
    false,
  );

  // Vercel production MUST always force secure cookies even if request protocol header is http
  const vercelEnv: NodeJS.ProcessEnv = {
    APP_ENV: "prod",
    NODE_ENV: "production",
    VERCEL: "1",
    VERCEL_ENV: "production",
    NEXTAUTH_URL: "https://ms.najwan.my.id",
  };
  assert.equal(resolveUseSecureCookies(vercelEnv), true);
  assert.equal(
    shouldProxyUseSecureCookie({
      env: vercelEnv,
      requestProtocol: "http:",
      forwardedProto: "http",
    }),
    true,
  );

  // When no URL/Vercel env is set, auto-detect from incoming request protocol / x-forwarded-proto
  assert.equal(resolveUseSecureCookies({}), undefined);
  assert.equal(
    shouldProxyUseSecureCookie({ env: {}, requestProtocol: "https:" }),
    true,
  );
  assert.equal(
    shouldProxyUseSecureCookie({ env: {}, requestProtocol: "http:", forwardedProto: "https" }),
    true,
  );
  assert.equal(
    shouldProxyUseSecureCookie({ env: {}, requestProtocol: "http:" }),
    false,
  );
});

test("Google signIn callback allows allowlisted and non-allowlisted emails (for /mock) and rejects missing/unverified emails", async () => {
  const callbacks = createAuthCallbacks({
    isEmailAllowed: async (email) => email === "najwanoctavian@gmail.com",
    isPasswordAuthEnabled: () => false,
    getDefaultOwnerEmail: () => "najwanoctavian@gmail.com",
  });

  const signIn = callbacks.signIn!;
  const googleAccount = {
    provider: "google",
    type: "oauth" as const,
    providerAccountId: "google-sub-123",
  };

  assert.equal(
    await signIn({
      user: { id: "1", email: "  NajwanOctavian@Gmail.com  " },
      account: googleAccount,
      profile: { email: "najwanoctavian@gmail.com", email_verified: true } as never,
    }),
    true,
  );

  // Non-allowlisted Google user is allowed past signIn so jwt/proxy can route them to /mock
  assert.equal(
    await signIn({
      user: { id: "2", email: "guest@example.com" },
      account: googleAccount,
      profile: { email: "guest@example.com", email_verified: true } as never,
    }),
    true,
  );

  // Missing email redirects with MissingEmail
  assert.equal(
    await signIn({
      user: { id: "3", email: "   " },
      account: googleAccount,
      profile: {} as never,
    }),
    "/sign-in?error=MissingEmail",
  );

  // Explicitly unverified Google email redirects with EmailNotVerified
  assert.equal(
    await signIn({
      user: { id: "4", email: "unverified@example.com" },
      account: googleAccount,
      profile: { email: "unverified@example.com", email_verified: false } as never,
    }),
    "/sign-in?error=EmailNotVerified",
  );

  // Credentials blocked when password auth is disabled (prod)
  assert.equal(
    await signIn({
      user: { id: "5", email: "najwanoctavian@gmail.com" },
      account: {
        provider: "credentials",
        type: "credentials",
        providerAccountId: "5",
      },
    }),
    "/sign-in?error=PasswordAuthDisabled",
  );
});

test("Google jwt and session callbacks set authProvider, allowlist flag, and handle DB errors without breaking login", async () => {
  const allowlist = new Set(["najwanoctavian@gmail.com"]);
  let shouldThrow = false;

  const callbacks = createAuthCallbacks({
    isEmailAllowed: async (email) => {
      if (shouldThrow) {
        throw new Error("DB connection timeout");
      }
      return allowlist.has(email);
    },
    isPasswordAuthEnabled: () => true,
    getDefaultOwnerEmail: () => "najwanoctavian@gmail.com",
  });

  const jwt = callbacks.jwt!;
  const session = callbacks.session!;

  // 1. Allowlisted Google user
  const allowedToken = await jwt({
    token: { name: "Najwan", picture: "https://lh3.googleusercontent.com/a/photo" },
    user: { id: "sub-1", email: "  NajwanOctavian@gmail.com " },
    account: {
      provider: "google",
      type: "oauth",
      providerAccountId: "sub-1",
    },
    profile: { email: "najwanoctavian@gmail.com" } as never,
  });
  assert.equal(allowedToken.authProvider, "google");
  assert.equal(allowedToken.email, "najwanoctavian@gmail.com");
  assert.equal(allowedToken.isAllowed, true);

  // Subsequent refresh without `account` preserves authProvider
  const refreshedToken = await jwt({
    token: allowedToken,
    user: undefined as never,
    account: null,
  });
  assert.equal(refreshedToken.authProvider, "google");
  assert.equal(refreshedToken.isAllowed, true);

  // 2. Non-allowlisted Google user
  const guestToken = await jwt({
    token: { name: "Guest" },
    user: { id: "sub-2", email: "guest@example.com" },
    account: {
      provider: "google",
      type: "oauth",
      providerAccountId: "sub-2",
    },
  });
  assert.equal(guestToken.authProvider, "google");
  assert.equal(guestToken.email, "guest@example.com");
  assert.equal(guestToken.isAllowed, false);

  // 3. DB error fallback still allows default owner and denies others safely
  shouldThrow = true;
  const fallbackOwnerToken = await jwt({
    token: {},
    user: { id: "sub-1", email: "najwanoctavian@gmail.com" },
    account: { provider: "google", type: "oauth", providerAccountId: "sub-1" },
  });
  assert.equal(fallbackOwnerToken.isAllowed, true);

  const fallbackGuestToken = await jwt({
    token: {},
    user: { id: "sub-2", email: "guest@example.com" },
    account: { provider: "google", type: "oauth", providerAccountId: "sub-2" },
  });
  assert.equal(fallbackGuestToken.isAllowed, false);

  // 4. Credentials provider stays isolated from Google authProvider
  shouldThrow = false;
  const credToken = await jwt({
    token: {},
    user: { id: "cred-1", email: "tester@stg.serenediary.local" },
    account: { provider: "credentials", type: "credentials", providerAccountId: "cred-1" },
  });
  assert.equal(credToken.authProvider, "credentials");
  assert.equal(credToken.email, "tester@stg.serenediary.local");
  assert.equal(credToken.isAllowed, false);

  // 5. Session callback maps token fields cleanly
  const resolvedSession = await session({
    session: { user: {}, expires: "2030-01-01T00:00:00.000Z" },
    token: allowedToken,
    user: undefined as never,
    newSession: undefined,
    trigger: "update",
  });
  assert.equal(resolvedSession.user?.email, "najwanoctavian@gmail.com");
  assert.equal(resolvedSession.user?.name, "Najwan");
  assert.equal(
    resolvedSession.user?.image,
    "https://lh3.googleusercontent.com/a/photo",
  );
});

test("env-driven local staging login is fail-closed and active only for local loopback staging", () => {
  assert.equal(isLoopbackHostHeader("localhost"), true);
  assert.equal(isLoopbackHostHeader("localhost:8080"), true);
  assert.equal(isLoopbackHostHeader("127.0.0.1:8080"), true);
  assert.equal(isLoopbackHostHeader("[::1]:8080"), true);
  assert.equal(isLoopbackHostHeader("staging.example.com"), false);
  assert.equal(isLoopbackHostHeader("localhost.evil.com"), false);

  const localStgEnv = {
    APP_ENV: "stg",
    NODE_ENV: "production",
    NEXTAUTH_URL: "http://localhost:8080",
    LOCAL_DEV_LOGIN_USER: "dev_tester",
    LOCAL_DEV_LOGIN_PASS: "dummy-local-pass-9876",
    LOCAL_DEV_LOGIN_EMAIL: "owner@example.com",
  };

  assert.equal(
    isLocalStagingLoginAllowed({ env: localStgEnv, hostHeader: "localhost:8080" }),
    true,
  );

  // Valid credentials on loopback staging succeed
  const okUser = verifyLocalDevStagingCredentials({
    identifier: "dev_tester",
    password: "dummy-local-pass-9876",
    hostHeader: "localhost:8080",
    env: localStgEnv,
  });
  assert.deepEqual(okUser, {
    id: "local-staging-dev",
    email: "owner@example.com",
    name: "dev_tester",
  });

  // Wrong credentials fail
  assert.equal(
    verifyLocalDevStagingCredentials({
      identifier: "dev_tester",
      password: "wrong-password",
      hostHeader: "localhost:8080",
      env: localStgEnv,
    }),
    null,
  );

  // Blocked in production mode
  assert.equal(
    verifyLocalDevStagingCredentials({
      identifier: "dev_tester",
      password: "dummy-local-pass-9876",
      hostHeader: "localhost:8080",
      env: { ...localStgEnv, APP_ENV: "prod" },
    }),
    null,
  );

  // Blocked on Vercel
  assert.equal(
    verifyLocalDevStagingCredentials({
      identifier: "dev_tester",
      password: "dummy-local-pass-9876",
      hostHeader: "localhost:8080",
      env: { ...localStgEnv, VERCEL: "1" },
    }),
    null,
  );

  // Blocked when NODE_ENV=production and NEXTAUTH_URL is non-loopback
  assert.equal(
    verifyLocalDevStagingCredentials({
      identifier: "dev_tester",
      password: "dummy-local-pass-9876",
      hostHeader: "localhost:8080",
      env: { ...localStgEnv, NEXTAUTH_URL: "https://stg.example.com" },
    }),
    null,
  );

  // Blocked on non-loopback Host header
  assert.equal(
    verifyLocalDevStagingCredentials({
      identifier: "dev_tester",
      password: "dummy-local-pass-9876",
      hostHeader: "stg.example.com",
      env: localStgEnv,
    }),
    null,
  );

  // Blocked when env vars are missing
  assert.equal(
    isLocalStagingLoginAllowed({
      env: { APP_ENV: "stg", NEXTAUTH_URL: "http://localhost:8080" },
      hostHeader: "localhost:8080",
    }),
    false,
  );
});
