import { clamp, generateId } from '../common';

describe('Tests common utilities', () => {
  test('generateId() returns unique RFC 4122 v4 UUIDs', () => {
    const uuidV4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const id1 = generateId();
    const id2 = generateId();

    expect(id1).toMatch(uuidV4Regex);
    expect(id2).toMatch(uuidV4Regex);
    expect(id1).not.toBe(id2);
  });

  test('clamp() works correctly', () => {
    const clampNoChange = clamp(5, 0, 10);
    const clampMin = clamp(5, 6, 10);
    const clampMax = clamp(5, 0, 3);
    const clampDraw1 = clamp(5, 5, 10);
    const clampDraw2 = clamp(5, 0, 5);

    expect(clampNoChange).toBe(5);
    expect(clampMin).toBe(6);
    expect(clampMax).toBe(3);
    expect(clampDraw1).toBe(5);
    expect(clampDraw2).toBe(5);
  });
});
