import { adjustColorVariant, parseColor, withAlpha } from 'src/utils/color';

describe('color utilities', () => {
  it('parses 3-digit, 6-digit, and 8-digit hex colors', () => {
    expect(parseColor('#f0a')).toEqual({ r: 255, g: 0, b: 170, a: 1 });
    expect(parseColor('#336699')).toEqual({ r: 51, g: 102, b: 153, a: 1 });
    expect(parseColor('#33669980').a).toBeCloseTo(128 / 255, 3);
  });

  it('parses rgb, rgba, and hsl CSS strings', () => {
    expect(parseColor('rgb(10, 20, 30)')).toEqual({ r: 10, g: 20, b: 30, a: 1 });
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor('hsl(0, 100%, 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it('throws on unsupported color formats', () => {
    expect(() => parseColor('not-a-color')).toThrow(/Unsupported color format/);
  });

  it('applies clamped alpha cleanly', () => {
    expect(withAlpha('#102030', 0.4)).toBe('rgba(16, 32, 48, 0.4)');
    expect(withAlpha('#102030', 1)).toBe('rgb(16, 32, 48)');
    expect(withAlpha('#102030', 2)).toBe('rgb(16, 32, 48)');
    expect(withAlpha('#102030', -0.5)).toBe('rgba(16, 32, 48, 0)');
  });

  it('produces brighter light variants and darker dark variants', () => {
    const base = parseColor('#4080c0');
    const lighter = parseColor(adjustColorVariant('#4080c0', 'light', { alpha: 0.8, grade: 1 }));
    const darker = parseColor(adjustColorVariant('#4080c0', 'dark', { alpha: 0.9, grade: 1 }));

    const baseSum = base.r + base.g + base.b;
    expect(lighter.r + lighter.g + lighter.b).toBeGreaterThan(baseSum);
    expect(lighter.a).toBeCloseTo(0.8, 3);

    expect(darker.r + darker.g + darker.b).toBeLessThan(baseSum);
    expect(darker.a).toBeCloseTo(0.9, 3);
  });
});
