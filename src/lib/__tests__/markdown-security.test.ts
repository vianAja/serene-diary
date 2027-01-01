import assert from "node:assert/strict";
import test from "node:test";
import {
  sanitizeMarkdownUrl,
  sanitizeRawMarkdownForPreview,
  strictMarkdownSanitizeSchema,
} from "../markdown-security";

test("sanitizeMarkdownUrl blocks javascript:, vbscript:, data:, and protocol-relative URLs", () => {
  assert.equal(sanitizeMarkdownUrl("javascript:alert(1)", "link"), null);
  assert.equal(sanitizeMarkdownUrl("JaVaScRiPt:alert(1)", "link"), null);
  assert.equal(sanitizeMarkdownUrl("java\nscript:alert(1)", "link"), null);
  assert.equal(sanitizeMarkdownUrl("vbscript:msgbox(1)", "link"), null);
  assert.equal(sanitizeMarkdownUrl("data:text/html,<script>alert(1)</script>", "link"), null);
  assert.equal(sanitizeMarkdownUrl("data:image/svg+xml,<svg onload=alert(1)>", "image"), null);
  assert.equal(sanitizeMarkdownUrl("//evil.example/payload.js", "link"), null);
  assert.equal(sanitizeMarkdownUrl("/\\evil.example/payload.js", "link"), null);
  assert.equal(sanitizeMarkdownUrl("\\\\evil.example\\share", "link"), null);
  assert.equal(sanitizeMarkdownUrl("mailto:test@example.com", "image"), null);
});

test("sanitizeMarkdownUrl allows safe http/https/mailto/anchor/relative URLs", () => {
  assert.equal(
    sanitizeMarkdownUrl("https://example.com/docs?a=1", "link"),
    "https://example.com/docs?a=1",
  );
  assert.equal(
    sanitizeMarkdownUrl("http://localhost:3000/share/test", "link"),
    "http://localhost:3000/share/test",
  );
  assert.equal(
    sanitizeMarkdownUrl("mailto:owner@example.com", "link"),
    "mailto:owner@example.com",
  );
  assert.equal(sanitizeMarkdownUrl("#heading-1", "link"), "#heading-1");
  assert.equal(
    sanitizeMarkdownUrl("https://images.example.com/pic.png", "image"),
    "https://images.example.com/pic.png",
  );
});

test("sanitizeRawMarkdownForPreview strips script/iframe tags, inline event handlers, and XSS links", () => {
  const malicious = [
    "# Safe Heading",
    `<script>alert("xss")</script>`,
    `<img src="x" onerror="alert(1)" />`,
    `<iframe src="https://evil.example"></iframe>`,
    `[Click me](javascript:alert(1))`,
    `![img](data:text/html;base64,PHNjcmlwdD4=)`,
  ].join("\n");

  const sanitized = sanitizeRawMarkdownForPreview(malicious);
  assert.match(sanitized, /# Safe Heading/);
  assert.equal(/<script/i.test(sanitized), false);
  assert.equal(/<iframe/i.test(sanitized), false);
  assert.equal(/onerror\s*=/i.test(sanitized), false);
  assert.equal(/javascript:/i.test(sanitized), false);
  assert.equal(/data:text\/html/i.test(sanitized), false);
});

test("strictMarkdownSanitizeSchema excludes dangerous HTML tags", () => {
  const tags = new Set(strictMarkdownSanitizeSchema.tagNames ?? []);
  for (const forbidden of ["script", "iframe", "object", "embed", "form", "style"]) {
    assert.equal(tags.has(forbidden), false, `Schema must disallow <${forbidden}>`);
  }
});
