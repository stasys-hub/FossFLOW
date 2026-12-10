interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const clampUnit = (value: number): number => Math.max(0, Math.min(1, value));
const clampByte = (value: number): number => Math.round(Math.max(0, Math.min(255, value)));

/**
 * Parses common CSS hex, rgb/rgba, and hsl/hsla color strings into RGBA channels.
 *
 * @param input - CSS color string.
 * @returns Parsed RGBA channels (r/g/b in 0..255, a in 0..1).
 * @throws Error if the color string format is unsupported.
 */
export const parseColor = (input: string): RgbaColor => {
  const color = input.trim().toLowerCase();

  if (color.startsWith('#')) {
    const hex = color.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) && !Number.isNaN(a)) {
        return { r, g, b, a };
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) && !Number.isNaN(a)) {
        return { r, g, b, a };
      }
    }
  }

  const rgbMatch = color.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/
  );
  if (rgbMatch) {
    return {
      r: clampByte(Number(rgbMatch[1])),
      g: clampByte(Number(rgbMatch[2])),
      b: clampByte(Number(rgbMatch[3])),
      a: rgbMatch[4] !== undefined ? clampUnit(Number(rgbMatch[4])) : 1
    };
  }

  const hslMatch = color.match(
    /^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/
  );
  if (hslMatch) {
    const h = ((Number(hslMatch[1]) % 360) + 360) % 360;
    const s = clampUnit(Number(hslMatch[2]) / 100);
    const l = clampUnit(Number(hslMatch[3]) / 100);
    const a = hslMatch[4] !== undefined ? clampUnit(Number(hslMatch[4])) : 1;
    const rgb = hslToRgb(h, s, l);
    return { ...rgb, a };
  }

  throw new Error(`Unsupported color format: "${input}"`);
};

const rgbToHsl = (r: number, g: number, b: number): { h: number; s: number; l: number } => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) {
    h = 60 * (((gn - bn) / delta) % 6);
  } else if (max === gn) {
    h = 60 * ((bn - rn) / delta + 2);
  } else {
    h = 60 * ((rn - gn) / delta + 4);
  }

  return { h: h < 0 ? h + 360 : h, s, l };
};

const hslToRgb = (h: number, s: number, l: number): { r: number; g: number; b: number } => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (h < 60) {
    rn = c;
    gn = x;
  } else if (h < 120) {
    rn = x;
    gn = c;
  } else if (h < 180) {
    gn = c;
    bn = x;
  } else if (h < 240) {
    gn = x;
    bn = c;
  } else if (h < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }

  return {
    r: clampByte((rn + m) * 255),
    g: clampByte((gn + m) * 255),
    b: clampByte((bn + m) * 255)
  };
};

const formatCssRgba = ({ r, g, b, a }: RgbaColor): string => {
  const alpha = Math.round(clampUnit(a) * 1000) / 1000;
  if (alpha >= 1) {
    return `rgb(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)})`;
  }
  return `rgba(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}, ${alpha})`;
};

/**
 * Returns a CSS `rgb()` or `rgba()` string with the given alpha applied.
 *
 * @param color - Base CSS color string.
 * @param alpha - Target opacity in `[0, 1]`.
 * @returns Formatted CSS color string.
 */
export const withAlpha = (color: string, alpha: number): string => {
  const parsed = parseColor(color);
  return formatCssRgba({ ...parsed, a: clampUnit(alpha) });
};

/**
 * Produces a lighter or darker/more-saturated variant of a CSS color with optional alpha.
 * Replaces `chroma-js` for rectangle fills, borders, and tile highlights.
 *
 * @param color - Base CSS color string.
 * @param variant - `'light'` increases lightness; `'dark'` decreases lightness and boosts saturation.
 * @param options - Optional opacity (`alpha`) and adjustment strength (`grade`).
 * @returns Formatted CSS `rgb()` or `rgba()` string.
 */
export const adjustColorVariant = (
  color: string,
  variant: 'light' | 'dark',
  { alpha = 1, grade = 1 }: { alpha?: number; grade?: number } = {}
): string => {
  const parsed = parseColor(color);
  const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
  const lightnessStep = 0.14 * grade;
  const saturationStep = 0.12 * grade;

  const adjusted =
    variant === 'light'
      ? hslToRgb(hsl.h, hsl.s, clampUnit(hsl.l + lightnessStep))
      : hslToRgb(hsl.h, clampUnit(hsl.s + saturationStep), clampUnit(hsl.l - lightnessStep));

  return formatCssRgba({ ...adjusted, a: clampUnit(alpha) });
};
