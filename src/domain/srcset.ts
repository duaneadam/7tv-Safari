import type { RasterSource } from './emote';

export type AspectBucket = 1 | 2 | 3 | 4;

export function buildSrcset(sources: readonly RasterSource[]): string {
  return sources.map((source) => `${source.url} ${source.scale}x`).join(', ');
}

export function determineAspectBucket(
  width: number | null,
  height: number | null,
): AspectBucket {
  if (width === null || height === null || width <= 0 || height <= 0) {
    return 1;
  }

  const ratio = width / height;
  if (ratio <= 1) {
    return 1;
  }
  if (ratio <= 1.5625) {
    return 2;
  }
  if (ratio <= 2.125) {
    return 3;
  }
  return 4;
}

export function bestPreviewUrl(sources: readonly RasterSource[]): string {
  let best = sources[0];
  if (best === undefined) {
    return '';
  }

  for (let i = 1; i < sources.length; i += 1) {
    const candidate = sources[i]!;
    if (candidate.scale > best.scale) {
      best = candidate;
    }
  }

  return best.url;
}

export function baseImageUrl(sources: readonly RasterSource[]): string {
  let lowest = sources[0];
  if (lowest === undefined) {
    return '';
  }

  for (let i = 1; i < sources.length; i += 1) {
    const candidate = sources[i]!;
    if (candidate.scale < lowest.scale) {
      lowest = candidate;
    }
  }

  return lowest.url;
}
