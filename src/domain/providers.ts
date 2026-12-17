import type { ProviderId } from './emote';

export type ImageProvider = Exclude<ProviderId, 'EMOJI'>;

export interface ProviderMeta {
  readonly label: '7TV' | 'FFZ' | 'BTTV' | 'Twitch' | 'Emoji';
  readonly tabOrder: number;
}

export const PROVIDER_META: Readonly<Record<ProviderId, ProviderMeta>> = {
  '7TV': { label: '7TV', tabOrder: 0 },
  FFZ: { label: 'FFZ', tabOrder: 1 },
  BTTV: { label: 'BTTV', tabOrder: 2 },
  TWITCH: { label: 'Twitch', tabOrder: 3 },
  EMOJI: { label: 'Emoji', tabOrder: 4 },
};

export const ALLOWED_CDN_HOSTS: Readonly<Record<ImageProvider, string>> = {
  '7TV': 'cdn.7tv.app',
  FFZ: 'cdn.frankerfacez.com',
  BTTV: 'cdn.betterttv.net',
  TWITCH: 'static-cdn.jtvnw.net',
};

export function sanitizeImageUrl(rawUrl: string, provider: ImageProvider): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return null;
  }
  if (parsed.port !== '') {
    return null;
  }
  if (parsed.hostname.toLowerCase() !== ALLOWED_CDN_HOSTS[provider]) {
    return null;
  }

  return parsed.href;
}
