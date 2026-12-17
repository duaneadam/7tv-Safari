export function decimalToCssRgba(value: number | null | undefined): string | null {
  if (value === null || value === undefined || value === 0 || !Number.isFinite(value)) {
    return null;
  }

  const rgba = value >>> 0;
  if (rgba === 0) {
    return null;
  }

  const r = (rgba >>> 24) & 0xff;
  const g = (rgba >>> 16) & 0xff;
  const b = (rgba >>> 8) & 0xff;
  const a = rgba & 0xff;

  const alpha = a === 255 ? 1 : a === 0 ? 0 : Number((a / 255).toFixed(4));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
