import assert from "node:assert/strict";
import test from "node:test";
import { getAppEnv, isPasswordAuthEnabled } from "../app-env";

test("defaults to prod with password auth disabled", () => {
  const prevAppEnv = process.env.APP_ENV;
  const prevPublicEnv = process.env.NEXT_PUBLIC_APP_ENV;
  try {
    delete process.env.APP_ENV;
    delete process.env.NEXT_PUBLIC_APP_ENV;
    assert.equal(getAppEnv(), "prod");
    assert.equal(isPasswordAuthEnabled(), false);
  } finally {
    if (prevAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = prevAppEnv;
    if (prevPublicEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
    else process.env.NEXT_PUBLIC_APP_ENV = prevPublicEnv;
  }
});

test("enables password auth in stg mode and blocks it in prod mode", () => {
  const prevAppEnv = process.env.APP_ENV;
  const prevPublicEnv = process.env.NEXT_PUBLIC_APP_ENV;
  try {
    process.env.APP_ENV = "stg";
    assert.equal(getAppEnv(), "stg");
    assert.equal(isPasswordAuthEnabled(), true);

    process.env.APP_ENV = "prod";
    assert.equal(getAppEnv(), "prod");
    assert.equal(isPasswordAuthEnabled(), false);

    // Server-side APP_ENV must NOT be overridden by NEXT_PUBLIC_APP_ENV (F-06)
    delete process.env.APP_ENV;
    process.env.NEXT_PUBLIC_APP_ENV = "stg";
    assert.equal(getAppEnv(), "prod");
    assert.equal(isPasswordAuthEnabled(), false);
  } finally {
    if (prevAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = prevAppEnv;
    if (prevPublicEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
    else process.env.NEXT_PUBLIC_APP_ENV = prevPublicEnv;
  }
});
