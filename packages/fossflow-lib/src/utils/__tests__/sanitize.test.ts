import { renderSafeDescriptionHtml, sanitizeSvg, sanitizeSvgDataUrl } from 'src/utils/sanitize';

describe('SVG and description XSS sanitization', () => {
  it('strips scripts, event handlers, javascript URIs, and foreignObject from SVG', () => {
    const maliciousSvg = [
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">',
      '<script>alert("xss")</script>',
      '<foreignObject><body onload="alert(2)">hack</body></foreignObject>',
      '<a href="javascript:alert(3)"><rect width="10" height="10" onclick="alert(4)" /></a>',
      '<circle cx="5" cy="5" r="4" fill="#336699" />',
      '</svg>'
    ].join('');

    const clean = sanitizeSvg(maliciousSvg);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/foreignObject/i);
    expect(clean).not.toMatch(/onload/i);
    expect(clean).not.toMatch(/onclick/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).toContain('<circle');
    expect(clean).toContain('#336699');
  });

  it('sanitizes base64 SVG data URLs while preserving valid vector shapes', () => {
    const rawSvg =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="16" height="16" fill="blue" /></svg>';
    const dataUrl = `data:image/svg+xml;base64,${btoa(rawSvg)}`;

    const sanitizedUrl = sanitizeSvgDataUrl(dataUrl);
    expect(sanitizedUrl.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);

    const decoded = decodeURIComponent(sanitizedUrl.split(',')[1]);
    expect(decoded).not.toMatch(/<script/i);
    expect(decoded).toContain('<rect');
  });

  it('renders safe Markdown formatting and strips XSS vectors', () => {
    const markdown =
      'Hello **world**, *italic*, ~~old~~, `code`, [docs](https://example.com), [bad](javascript:alert(1))\nNext line';
    const html = renderSafeDescriptionHtml(markdown);

    expect(html).toContain('<strong>world</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<s>old</s>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('<br>');
    expect(html).not.toMatch(/javascript:/i);
  });

  it('sanitizes malicious HTML payloads in legacy rich-text descriptions', () => {
    const legacyPayload =
      '<p><strong>Server</strong><img src="x" onerror="alert(1)" /><script>evil()</script></p>';
    const html = renderSafeDescriptionHtml(legacyPayload);

    expect(html).toContain('<p><strong>Server</strong></p>');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/onerror/i);
    expect(html).not.toMatch(/<img/i);
  });
});
