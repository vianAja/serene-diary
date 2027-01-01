import assert from "node:assert/strict";
import test from "node:test";
import {
  escapePostgrestFilterValue,
  generatePublicShareToken,
  generateRandomNoteId,
  isNoteVisibility,
  isValidPublicShareToken,
  NoteForbiddenError,
  NoteNotFoundError,
  resolveNoteShareStateOnVisibilityChange,
  sanitizeNoteForViewer,
} from "../notes";

test("generateRandomNoteId returns nt_ prefix with 12 safe base32-like chars", () => {
  const id1 = generateRandomNoteId();
  const id2 = generateRandomNoteId();
  assert.match(id1, /^nt_[2-9a-hjkmnp-z]{12}$/);
  assert.match(id2, /^nt_[2-9a-hjkmnp-z]{12}$/);
  assert.notEqual(id1, id2);
});

test("isNoteVisibility accepts only valid visibility modes", () => {
  assert.equal(isNoteVisibility("private"), true);
  assert.equal(isNoteVisibility("authenticated"), true);
  assert.equal(isNoteVisibility("public"), true);
  assert.equal(isNoteVisibility("unlisted"), false);
  assert.equal(isNoteVisibility(null), false);
});

test("escapePostgrestFilterValue quotes special characters safely", () => {
  assert.equal(
    escapePostgrestFilterValue("user+tag@gmail.com"),
    '"user+tag@gmail.com"',
  );
  assert.equal(
    escapePostgrestFilterValue('a,"b"\\c'),
    '"a,\\"b\\"\\\\c"',
  );
});

test("typed note errors expose expected names and messages", () => {
  const forbidden = new NoteForbiddenError();
  assert.equal(forbidden.name, "NoteForbiddenError");
  assert.ok(forbidden.message.startsWith("Forbidden:"));

  const notFound = new NoteNotFoundError();
  assert.equal(notFound.name, "NoteNotFoundError");
  assert.equal(notFound.message, "Note not found.");
});

test("generatePublicShareToken creates high-entropy unguessable tokens and validator rejects weak IDs", () => {
  const t1 = generatePublicShareToken();
  const t2 = generatePublicShareToken();
  assert.notEqual(t1, t2);
  assert.equal(isValidPublicShareToken(t1), true);
  assert.equal(isValidPublicShareToken(t2), true);

  assert.equal(isValidPublicShareToken("1"), false);
  assert.equal(isValidPublicShareToken("nt_abc123456789"), false);
  assert.equal(isValidPublicShareToken("sh_short"), false);
  assert.equal(isValidPublicShareToken("../etc/passwd"), false);
  assert.equal(isValidPublicShareToken(null), false);
});

test("visibility change to private/authenticated revokes public share token (F-03) and non-owners cannot see shareToken (F-15)", () => {
  const existingToken = generatePublicShareToken();

  // Changing public -> private revokes shareEnabled and clears shareToken
  const revoked = resolveNoteShareStateOnVisibilityChange(
    { visibility: "public", shareEnabled: true, shareToken: existingToken },
    "private",
  );
  assert.equal(revoked.shareEnabled, false);
  assert.equal(revoked.shareToken, null);

  // Changing public -> authenticated also revokes shareEnabled and clears shareToken
  const revokedAuth = resolveNoteShareStateOnVisibilityChange(
    { visibility: "public", shareEnabled: true, shareToken: existingToken },
    "authenticated",
  );
  assert.equal(revokedAuth.shareEnabled, false);
  assert.equal(revokedAuth.shareToken, null);

  // Changing private -> public enables share and generates a valid token
  const enabled = resolveNoteShareStateOnVisibilityChange(
    { visibility: "private", shareEnabled: false, shareToken: null },
    "public",
  );
  assert.equal(enabled.shareEnabled, true);
  assert.equal(isValidPublicShareToken(enabled.shareToken), true);

  // Non-owner viewer gets shareToken stripped (F-15)
  const sampleNote = {
    id: "nt_abcdefghijkl",
    userId: "owner@example.com",
    authorEmail: "owner@example.com",
    authorName: "Owner",
    title: "Test",
    content: "Body",
    category: "General",
    visibility: "public" as const,
    shareToken: existingToken,
    shareEnabled: true,
    isPinned: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  assert.equal(
    sanitizeNoteForViewer(sampleNote, "owner@example.com").shareToken,
    existingToken,
  );
  assert.equal(
    sanitizeNoteForViewer(sampleNote, "other@example.com").shareToken,
    null,
  );
  assert.equal(sanitizeNoteForViewer(sampleNote, null).shareToken, null);
});
