import DOMPurify from 'dompurify';

const SAFE_HTML_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'code',
  'pre',
  'a',
  'ul',
  'ol',
  'li',
  'blockquote',
  'span'
];

const SAFE_HTML_ATTRS = ['href', 'target', 'rel'];

// Allow http(s), mailto, and relative paths; explicitly reject javascript:/data: URIs
const SAFE_URI_REGEX = /^(?:(?:https?|mailto):|\/[^/]|#)/i;

const escapeHtml = (text: string): string => {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/**
 * Sanitizes an SVG markup string using DOMPurify with the SVG profile,
 * stripping `<script>`, event handlers, `javascript:` URIs, and `<foreignObject>`.
 *
 * @param rawSvg - Untrusted SVG XML string.
 * @returns Sanitized SVG markup string.
 */
export const sanitizeSvg = (rawSvg: string): string => {
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus'],
    ALLOWED_URI_REGEXP: SAFE_URI_REGEX
  });
};

/**
 * Decodes an SVG `data:image/svg+xml` URL, sanitizes its XML payload,
 * and returns a clean UTF-8 encoded SVG data URL.
 *
 * @param dataUrl - Raw SVG data URL (base64 or URL-encoded).
 * @returns Sanitized `data:image/svg+xml;charset=utf-8,...` URL.
 */
export const sanitizeSvgDataUrl = (dataUrl: string): string => {
  const prefixMatch = dataUrl.match(/^data:image\/svg\+xml(;[^,]*)?,(.*)$/i);
  if (!prefixMatch) {
    return dataUrl;
  }

  const params = (prefixMatch[1] ?? '').toLowerCase();
  const payload = prefixMatch[2] ?? '';
  let decodedSvg = '';

  if (params.includes(';base64')) {
    decodedSvg = atob(payload);
  } else {
    try {
      decodedSvg = decodeURIComponent(payload);
    } catch {
      decodedSvg = payload;
    }
  }

  const cleanSvg = sanitizeSvg(decodedSvg).trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
};

/**
 * Converts lightweight Markdown syntax (bold, italic, strikethrough, inline code, links,
 * and line breaks) or legacy HTML descriptions into strictly sanitized HTML safe for rendering.
 *
 * @param input - Untrusted Markdown or legacy HTML string.
 * @returns Sanitized HTML string containing only allowlisted formatting tags and safe links.
 */
export const renderSafeDescriptionHtml = (input: string): string => {
  if (!input || !input.trim()) {
    return '';
  }

  // Legacy saved diagrams from Quill contain block HTML tags such as <p> or <strong>.
  const looksLikeHtml = /<\/?(?:p|br|strong|b|em|i|u|s|a|ul|ol|li|div|span)\b/i.test(input);
  let rawHtml: string;

  if (looksLikeHtml) {
    rawHtml = input;
  } else {
    let escaped = escapeHtml(input);
    escaped = escaped.replace(
      /\[([^\]]+)\]\(([^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    escaped = escaped.replace(/`([^`]+)`/g, '<code>$1</code>');
    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    escaped = escaped.replace(/~~([^~]+)~~/g, '<s>$1</s>');
    escaped = escaped.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    rawHtml = escaped.replace(/\r?\n/g, '<br />');
  }

  return DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: SAFE_HTML_TAGS,
    ALLOWED_ATTR: SAFE_HTML_ATTRS,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEX
  });
};
