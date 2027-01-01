import assert from "node:assert/strict";
import test from "node:test";
import {
  constantTimeSecretEquals,
  isSafeHttpUrl,
  isStrongSyncSecret,
  validateEdlinkSnapshotPayload,
  verifyKuliahSyncOriginAndHost,
  verifyKuliahSyncSecret,
} from "../kuliah-sync-security";

function makeHeaders(entries: Record<string, string>) {
  const map = new Map(
    Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    get(name: string) {
      return map.get(name.toLowerCase()) ?? null;
    },
  };
}

test("rejects with 403 when KULIAH_SYNC_SECRET is empty or unset (zero bypass)", () => {
  const resultEmpty = verifyKuliahSyncSecret(
    makeHeaders({ "x-sync-secret": "anything" }),
    "",
  );
  assert.equal(resultEmpty.ok, false);
  if (!resultEmpty.ok) {
    assert.equal(resultEmpty.status, 403);
  }

  const resultUndefined = verifyKuliahSyncSecret(makeHeaders({}), undefined);
  assert.equal(resultUndefined.ok, false);
  if (!resultUndefined.ok) {
    assert.equal(resultUndefined.status, 403);
  }
});

test("verifies valid x-sync-secret and Bearer token in constant time and rejects invalid/missing/weak", () => {
  const secret = "super-secret-bot-alya-token-2026-strong-32chars";

  assert.equal(isStrongSyncSecret(secret), true);
  assert.equal(isStrongSyncSecret("too-short-secret"), false);
  assert.equal(isStrongSyncSecret("replace-with-strong-sync-secret-1234567890"), false);
  assert.equal(isStrongSyncSecret("your-production-sync-secret-1234567890"), false);
  assert.equal(isStrongSyncSecret("example-sync-secret-value-1234567890"), false);
  assert.equal(isStrongSyncSecret("my-placeholder-secret-value-1234567890"), false);
  assert.equal(isStrongSyncSecret("changeme-sync-secret-value-1234567890"), false);

  assert.equal(constantTimeSecretEquals(secret, secret), true);
  assert.equal(constantTimeSecretEquals("short", secret), false);
  assert.equal(constantTimeSecretEquals(secret + "x", secret), false);

  const okHeader = verifyKuliahSyncSecret(
    makeHeaders({ "x-sync-secret": secret }),
    secret,
  );
  assert.equal(okHeader.ok, true);

  const okBearer = verifyKuliahSyncSecret(
    makeHeaders({ authorization: `Bearer ${secret}` }),
    secret,
  );
  assert.equal(okBearer.ok, true);

  const missing = verifyKuliahSyncSecret(makeHeaders({}), secret);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 401);

  const wrong = verifyKuliahSyncSecret(
    makeHeaders({ authorization: "Bearer wrong-token" }),
    secret,
  );
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.status, 401);
});

test("validates EdlinkStatusSnapshot payloads strictly and rejects fromFile or unsafe URLs", () => {
  const fromFileRes = validateEdlinkSnapshotPayload({ fromFile: true });
  assert.equal(fromFileRes.ok, false);

  const missingCoursesRes = validateEdlinkSnapshotPayload({ semester: 1 });
  assert.equal(missingCoursesRes.ok, false);

  const unsafeUrlRes = validateEdlinkSnapshotPayload({
    courses: [
      {
        classId: "123",
        name: "PTKI",
        url: "javascript:alert(1)",
        items: [],
      },
    ],
  });
  assert.equal(unsafeUrlRes.ok, false);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("https://kuliah.unsia.ac.id/panel"), true);

  const badKindRes = validateEdlinkSnapshotPayload({
    courses: [
      {
        classId: "123",
        name: "PTKI",
        items: [
          {
            id: "i1",
            kind: "malicious",
            session: 1,
            title: "Task",
            done: false,
          },
        ],
      },
    ],
  });
  assert.equal(badKindRes.ok, false);

  const badUserRes = validateEdlinkSnapshotPayload({
    userId: "not-an-email",
    courses: [],
  });
  assert.equal(badUserRes.ok, false);

  const validRes = validateEdlinkSnapshotPayload({
    version: 1,
    semester: 1,
    semesterLabel: "Semester 1",
    academicPeriod: "2026/2027 Ganjil",
    currentSession: 9,
    availableSessions: [1, 2, 9],
    userId: "NajwanOctavian@gmail.com",
    courses: [
      {
        classId: "2330551",
        name: "PTKI",
        classCode: "IF103",
        semester: 1,
        lecturer: "Mia Handini",
        url: "https://kuliah.unsia.ac.id/panel/classes/2330551/",
        items: [
          {
            id: "assignment:2330551:6:9396084",
            kind: "assignment",
            session: 6,
            title: "Tugas PTKI",
            deadline: "31 Januari 2027, 23:59 WIB",
            deadlineIso: "2027-01-31T23:59:00+07:00",
            url: "https://kuliah.unsia.ac.id/panel/classes/2330551/sections/1/",
            done: false,
          },
        ],
      },
    ],
  });

  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.targetUserId, "najwanoctavian@gmail.com");
    assert.equal(validRes.snapshot.courses.length, 1);
    assert.equal(validRes.snapshot.courses[0].items.length, 1);
  }
});

test("rejects placeholder secret, untrusted CORS Origin, and disallowed Host headers", () => {
  const placeholderRes = verifyKuliahSyncSecret(
    makeHeaders({ "x-sync-secret": "replace-with-sync-secret" }),
    "replace-with-sync-secret",
  );
  assert.equal(placeholderRes.ok, false);
  if (!placeholderRes.ok) assert.equal(placeholderRes.status, 403);

  const env = {
    KULIAH_SYNC_ALLOWED_ORIGINS: "http://localhost:3000,https://staging.serene.local",
    KULIAH_SYNC_ALLOWED_HOSTS: "localhost:3000,staging.serene.local",
  };

  // Non-browser CLI/server request (no Origin) with allowed Host passes
  const cliOk = verifyKuliahSyncOriginAndHost(
    makeHeaders({ host: "localhost:3000" }),
    env,
  );
  assert.equal(cliOk.ok, true);

  // Allowed browser Origin passes
  const browserOk = verifyKuliahSyncOriginAndHost(
    makeHeaders({ host: "localhost:3000", origin: "http://localhost:3000" }),
    env,
  );
  assert.equal(browserOk.ok, true);
  if (browserOk.ok) assert.equal(browserOk.allowedOrigin, "http://localhost:3000");

  // Untrusted browser Origin rejected with 403
  const evilOrigin = verifyKuliahSyncOriginAndHost(
    makeHeaders({ host: "localhost:3000", origin: "https://evil.example" }),
    env,
  );
  assert.equal(evilOrigin.ok, false);
  if (!evilOrigin.ok) assert.equal(evilOrigin.status, 403);

  // Disallowed Host rejected with 403
  const badHost = verifyKuliahSyncOriginAndHost(
    makeHeaders({ host: "evil.example" }),
    env,
  );
  assert.equal(badHost.ok, false);
  if (!badHost.ok) assert.equal(badHost.status, 403);

  // Prototype pollution key rejected
  const protoRes = validateEdlinkSnapshotPayload(
    JSON.parse('{"courses":[],"constructor":{"polluted":true}}'),
  );
  assert.equal(protoRes.ok, false);
});
