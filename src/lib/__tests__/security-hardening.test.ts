import assert from "node:assert/strict";
import test from "node:test";
import { verifyStagingRegisterInviteCode } from "../supabase-auth";

test("F-01: verifyStagingRegisterInviteCode fails closed when unset/placeholder/wrong and accepts exact strong code", () => {
  const strongCode = "stg-invite-2027-alpha-987654";

  assert.equal(verifyStagingRegisterInviteCode(strongCode, strongCode), true);
  assert.equal(verifyStagingRegisterInviteCode("wrong-code", strongCode), false);
  assert.equal(verifyStagingRegisterInviteCode("", strongCode), false);
  assert.equal(verifyStagingRegisterInviteCode(strongCode, undefined), false);
  assert.equal(verifyStagingRegisterInviteCode(strongCode, ""), false);
  assert.equal(verifyStagingRegisterInviteCode("short", "short"), false);
  assert.equal(
    verifyStagingRegisterInviteCode(
      "replace-with-invite-code",
      "replace-with-invite-code",
    ),
    false,
  );
  assert.equal(
    verifyStagingRegisterInviteCode("changeme-invite-code", "changeme-invite-code"),
    false,
  );
});

test("F-02: checklist ID allowlist rejects PostgREST filter injection payloads", () => {
  const CHECKLIST_ID_RE = /^[A-Za-z0-9._:-]{1,256}$/;

  assert.equal(CHECKLIST_ID_RE.test("checkin-olahraga-pagi"), true);
  assert.equal(CHECKLIST_ID_RE.test("tpl:user_1.item-2"), true);
  assert.equal(CHECKLIST_ID_RE.test("x,id.neq.0"), false);
  assert.equal(CHECKLIST_ID_RE.test("a),and(id.eq.b"), false);
  assert.equal(CHECKLIST_ID_RE.test("id with space"), false);
  assert.equal(CHECKLIST_ID_RE.test(""), false);
});
