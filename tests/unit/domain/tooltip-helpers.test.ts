import { describe, expect, it } from 'vitest';
import { decimalToCssRgba } from '@/domain/color';
import { BTTV_ZERO_WIDTH_CODES, type Emote } from '@/domain/emote';
import { ALLOWED_CDN_HOSTS, PROVIDER_META, sanitizeImageUrl } from '@/domain/providers';
import {
  baseImageUrl,
  bestPreviewUrl,
  buildSrcset,
  determineAspectBucket,
} from '@/domain/srcset';
import {
  HIDDEN_TOOLTIP,
  compactTooltip,
  detailedTooltip,
  hideTooltip,
  leaveTooltip,
  showTooltip,
} from '@/domain/tooltip';

const BASE_EMOTE: Emote = {
  key: '7TV:abc',
  id: 'abc',
  provider: '7TV',
  name: 'catJAM',
  originalName: 'CatVibing',
  author: { displayName: 'Creator', color: 'rgba(41, 182, 246, 1)' },
  zeroWidth: false,
  insertText: 'catJAM',
  image: {
    kind: 'raster',
    width: 32,
    height: 32,
    sources: [
      { scale: 1, url: 'https://cdn.7tv.app/emote/abc/1x.webp' },
      { scale: 2, url: 'https://cdn.7tv.app/emote/abc/2x.webp' },
      { scale: 4, url: 'https://cdn.7tv.app/emote/abc/4x.webp' },
    ],
  },
};

const OVERLAY_EMOTE: Emote = {
  key: 'BTTV:hat',
  id: 'hat',
  provider: 'BTTV',
  name: 'SantaHat',
  originalName: null,
  author: null,
  zeroWidth: true,
  insertText: 'SantaHat',
  image: {
    kind: 'raster',
    width: 28,
    height: 28,
    sources: [{ scale: 1, url: 'https://cdn.betterttv.net/emote/hat/1x.webp' }],
  },
};

describe('tooltip constructors and state machine', () => {
  it('builds compact tooltip with ONLY kind and label', () => {
    const content = compactTooltip(BASE_EMOTE);
    expect(content).toEqual({ kind: 'compact', label: 'catJAM' });
    expect(Object.keys(content).sort()).toEqual(['kind', 'label']);
  });

  it('builds detailed tooltip with label, aka, author, provider, scope, image, and overlays', () => {
    const detailed = detailedTooltip(BASE_EMOTE, [OVERLAY_EMOTE], 'GLOBAL');
    expect(detailed).toEqual({
      kind: 'detailed',
      label: 'catJAM',
      aka: 'CatVibing',
      author: { displayName: 'Creator', color: 'rgba(41, 182, 246, 1)' },
      provider: '7TV',
      scope: 'GLOBAL',
      image: BASE_EMOTE.image,
      overlays: [{ label: 'SantaHat', image: OVERLAY_EMOTE.image }],
    });

    const sameOriginal = detailedTooltip({ ...BASE_EMOTE, originalName: 'catJAM' });
    expect(sameOriginal.aka).toBeNull();
    expect(sameOriginal.scope).toBe('CHANNEL');
    expect(sameOriginal.overlays).toEqual([]);
  });

  it('transitions tooltip state and ignores stale leave events for non-current anchors', () => {
    const anchorA = { id: 'a' };
    const anchorB = { id: 'b' };
    const contentA = compactTooltip(BASE_EMOTE);
    const contentB = compactTooltip(OVERLAY_EMOTE);

    let state = showTooltip(anchorA, contentA);
    expect(state).toEqual({ phase: 'visible', anchor: anchorA, content: contentA });

    // Moving to anchorB replaces state cleanly
    state = showTooltip(anchorB, contentB);
    expect(state).toEqual({ phase: 'visible', anchor: anchorB, content: contentB });

    // Stale leave from anchorA is ignored
    const afterStaleLeave = leaveTooltip(state, anchorA);
    expect(afterStaleLeave).toBe(state);

    // Matching leave from anchorB hides tooltip
    const afterCurrentLeave = leaveTooltip(state, anchorB);
    expect(afterCurrentLeave).toEqual({ phase: 'hidden' });

    // Leaving when already hidden is a no-op
    expect(leaveTooltip(HIDDEN_TOOLTIP, anchorA)).toBe(HIDDEN_TOOLTIP);
    expect(hideTooltip()).toEqual({ phase: 'hidden' });
  });
});

describe('decimalToCssRgba', () => {
  it('decodes unsigned 32-bit RGBA values including signed negative integers', () => {
    // 0x29b6f6ff -> #29b6f6 with full alpha
    expect(decimalToCssRgba(0x29b6f6ff)).toBe('rgba(41, 182, 246, 1)');
    // Signed 32-bit negative int for 0xff0000ff (-16776961)
    expect(decimalToCssRgba(-16776961)).toBe('rgba(255, 0, 0, 1)');
    // Half alpha: 0x00ff8080 (alpha 128/255)
    expect(decimalToCssRgba(0x00ff8080)).toBe('rgba(0, 255, 128, 0.502)');
    // Alpha 0 with non-zero RGB: 0x10203000
    expect(decimalToCssRgba(0x10203000)).toBe('rgba(16, 32, 48, 0)');
    // Exact decimal alpha: 51/255 = 0.2 -> 0x0000ff33
    expect(decimalToCssRgba(0x0000ff33)).toBe('rgba(0, 0, 255, 0.2)');
  });

  it('returns null for null, undefined, 0, NaN, and Infinity', () => {
    expect(decimalToCssRgba(null)).toBeNull();
    expect(decimalToCssRgba(undefined)).toBeNull();
    expect(decimalToCssRgba(0)).toBeNull();
    expect(decimalToCssRgba(Number.NaN)).toBeNull();
    expect(decimalToCssRgba(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('providers metadata, BTTV zero-width list, and sanitizeImageUrl', () => {
  it('exposes exact provider tab ordering and BTTV zero-width codes', () => {
    expect(PROVIDER_META['7TV']).toEqual({ label: '7TV', tabOrder: 0 });
    expect(PROVIDER_META.FFZ).toEqual({ label: 'FFZ', tabOrder: 1 });
    expect(PROVIDER_META.BTTV).toEqual({ label: 'BTTV', tabOrder: 2 });
    expect(PROVIDER_META.TWITCH).toEqual({ label: 'Twitch', tabOrder: 3 });
    expect(PROVIDER_META.EMOJI).toEqual({ label: 'Emoji', tabOrder: 4 });

    expect(ALLOWED_CDN_HOSTS).toEqual({
      '7TV': 'cdn.7tv.app',
      FFZ: 'cdn.frankerfacez.com',
      BTTV: 'cdn.betterttv.net',
      TWITCH: 'static-cdn.jtvnw.net',
    });

    expect([...BTTV_ZERO_WIDTH_CODES]).toEqual([
      'SoSnowy',
      'IceCold',
      'SantaHat',
      'TopHat',
      'ReinDeer',
      'CandyCane',
      'cvMask',
      'cvHazmat',
    ]);
  });

  it('normalizes protocol-relative URLs and enforces HTTPS + exact CDN host allowlist', () => {
    expect(sanitizeImageUrl('//cdn.7tv.app/emote/abc/2x.webp', '7TV')).toBe(
      'https://cdn.7tv.app/emote/abc/2x.webp',
    );
    expect(sanitizeImageUrl('https://cdn.frankerfacez.com/emote/123/2', 'FFZ')).toBe(
      'https://cdn.frankerfacez.com/emote/123/2',
    );
    expect(sanitizeImageUrl('https://cdn.betterttv.net/emote/xyz/3x.webp', 'BTTV')).toBe(
      'https://cdn.betterttv.net/emote/xyz/3x.webp',
    );
    expect(
      sanitizeImageUrl('https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0', 'TWITCH'),
    ).toBe('https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0');

    // Rejects non-HTTPS, mismatched hosts, subdomains, credentials, custom ports, and malformed URLs
    expect(sanitizeImageUrl('http://cdn.7tv.app/emote/abc/1x.webp', '7TV')).toBeNull();
    expect(sanitizeImageUrl('javascript:alert(1)', '7TV')).toBeNull();
    expect(sanitizeImageUrl('data:image/png;base64,AAAA', '7TV')).toBeNull();
    expect(sanitizeImageUrl('https://cdn.betterttv.net/emote/abc/1x.webp', '7TV')).toBeNull();
    expect(sanitizeImageUrl('https://evil.cdn.7tv.app/emote/abc/1x.webp', '7TV')).toBeNull();
    expect(sanitizeImageUrl('https://cdn.7tv.app.evil.com/emote/abc/1x.webp', '7TV')).toBeNull();
    expect(sanitizeImageUrl('https://user:pass@cdn.7tv.app/emote/abc/1x.webp', '7TV')).toBeNull();
    expect(sanitizeImageUrl('https://cdn.7tv.app:8443/emote/abc/1x.webp', '7TV')).toBeNull();
    expect(sanitizeImageUrl('', '7TV')).toBeNull();
    expect(sanitizeImageUrl('not a url', '7TV')).toBeNull();
  });
});

describe('srcset and aspect ratio helpers', () => {
  it('formats srcset and selects lowest and highest scale URLs', () => {
    const sources = [
      { scale: 2, url: 'https://cdn.7tv.app/emote/abc/2x.webp' },
      { scale: 1, url: 'https://cdn.7tv.app/emote/abc/1x.webp' },
      { scale: 4, url: 'https://cdn.7tv.app/emote/abc/4x.webp' },
    ];

    expect(buildSrcset(sources)).toBe(
      'https://cdn.7tv.app/emote/abc/2x.webp 2x, https://cdn.7tv.app/emote/abc/1x.webp 1x, https://cdn.7tv.app/emote/abc/4x.webp 4x',
    );
    expect(bestPreviewUrl(sources)).toBe('https://cdn.7tv.app/emote/abc/4x.webp');
    expect(baseImageUrl(sources)).toBe('https://cdn.7tv.app/emote/abc/1x.webp');
    expect(bestPreviewUrl([])).toBe('');
    expect(baseImageUrl([])).toBe('');
  });

  it('determines aspect buckets matching upstream thresholds', () => {
    expect(determineAspectBucket(null, 32)).toBe(1);
    expect(determineAspectBucket(32, null)).toBe(1);
    expect(determineAspectBucket(0, 32)).toBe(1);
    expect(determineAspectBucket(32, 32)).toBe(1);
    expect(determineAspectBucket(24, 32)).toBe(1);
    expect(determineAspectBucket(50, 32)).toBe(2); // 1.5625
    expect(determineAspectBucket(68, 32)).toBe(3); // 2.125
    expect(determineAspectBucket(69, 32)).toBe(4); // > 2.125
  });
});
