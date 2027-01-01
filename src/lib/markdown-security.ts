import { defaultSchema } from "rehype-sanitize";
import type { Schema } from "hast-util-sanitize";

const ALLOWED_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const ALLOWED_IMAGE_PROTOCOLS = new Set(["http:", "https:"]);

const DISALLOWED_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "style",
  "link",
  "meta",
  "base",
  "svg",
  "math",
]);

/**
 * Strict rehype-sanitize schema for read-only Markdown previews.
 * Disallows scripts, embeds, forms, raw styles, inline event handlers, and unsafe URL schemes.
 */
export const strictMarkdownSanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: (defaultSchema.tagNames ?? []).filter((tag) => !DISALLOWED_TAGS.has(tag)),
  protocols: {
    ...(defaultSchema.protocols ?? {}),
    href: ["http", "https", "mailto"],
    src: ["http", "https"],
  },
  attributes: {
    ...(defaultSchema.attributes ?? {}),
    "*": ((defaultSchema.attributes?.["*"] as string[] | undefined) ?? []).filter(
      (attr) =>
        typeof attr === "string" &&
        !attr.toLowerCase().startsWith("on") &&
        attr.toLowerCase() !== "style",
    ),
  },
};

/**
 * Validates and sanitizes a URL used inside Markdown links or images.
 * Returns null if the URL uses an unsafe protocol (e.g. javascript:, data:, vbscript:).
 */
export function sanitizeMarkdownUrl(
  rawUrl: string | undefined | null,
  kind: "link" | "image" = "link",
): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;

  // Strip ASCII control chars & whitespace used to obfuscate schemes like "java\nscript:"
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const compactForSchemeCheck = trimmed
    .replace(/[\u0000-\u0020\u007f]+/g, "")
    .toLowerCase();

  // Reject protocol-relative and backslash-prefixed URLs (//, /\, \\) (F-13)
  if (/^[/\\]{2}/.test(trimmed) || /^[/\\]{2}/.test(compactForSchemeCheck)) {
    return null;
  }

  // Allow safe same-page anchors and root-relative paths for links
  if (kind === "link" && (trimmed.startsWith("#") || trimmed.startsWith("/"))) {
    if (compactForSchemeCheck.includes("javascript:") || compactForSchemeCheck.includes("vbscript:")) {
      return null;
    }
    return trimmed;
  }

  // Block dangerous schemes explicitly before URL parsing
  if (
    compactForSchemeCheck.startsWith("javascript:") ||
    compactForSchemeCheck.startsWith("vbscript:") ||
    compactForSchemeCheck.startsWith("data:") ||
    compactForSchemeCheck.startsWith("file:") ||
    compactForSchemeCheck.startsWith("blob:")
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const allowed = kind === "image" ? ALLOWED_IMAGE_PROTOCOLS : ALLOWED_LINK_PROTOCOLS;
    if (!allowed.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Defense-in-depth preprocessing for Markdown text before rendering.
 * Strips raw dangerous HTML tags (<script>, <iframe>, <style>, etc.), inline event handlers,
 * and dangerous URI schemes inside Markdown link/image syntax while preserving normal Markdown.
 */
export function sanitizeRawMarkdownForPreview(content: string): string {
  if (!content) return "";

  return content
    // Remove script/style/iframe/object/embed blocks completely
    .replace(/<\s*(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    // Remove self-closing or unclosed dangerous tags
    .replace(/<\s*(script|style|iframe|object|embed|form|meta|base|link)\b[^>]*\/?>/gi, "")
    // Strip inline HTML event handler attributes like onerror=..., onclick=...
    .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // Neutralize javascript:/vbscript:/data: inside Markdown links/images [text](url)
    .replace(
      /(!?\[[^\]]*\]\()\s*(?:javascript|vbscript|data)\s*:[^)]*(\))/gi,
      "$1#blocked$2",
    );
}
