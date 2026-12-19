import assert from "node:assert/strict";
import test from "node:test";
import {
  escapePostgrestFilterValue,
  generateRandomNoteId,
  isNoteVisibility,
  NoteForbiddenError,
  NoteNotFoundError,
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
