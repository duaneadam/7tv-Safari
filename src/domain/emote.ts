export const PROVIDERS = ['7TV', 'FFZ', 'BTTV', 'TWITCH', 'EMOJI'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export const REMOTE_PROVIDERS = ['7TV', 'FFZ', 'BTTV'] as const;
export type RemoteProvider = (typeof REMOTE_PROVIDERS)[number];

export type EmoteKey = `${ProviderId}:${string}`;

export interface Author {
  readonly displayName: string;
  readonly color: string | null;
}

export interface RasterSource {
  readonly scale: number;
  readonly url: string;
}

export type EmoteImage =
  | {
      readonly kind: 'raster';
      readonly width: number | null;
      readonly height: number | null;
      readonly sources: readonly RasterSource[];
      readonly staticUrl?: string | null;
    }
  | {
      readonly kind: 'sprite';
      readonly glyph: string;
      readonly shard: number;
    };

export interface Emote {
  readonly key: EmoteKey;
  readonly id: string;
  readonly provider: ProviderId;
  readonly name: string;
  readonly originalName: string | null;
  readonly author: Author | null;
  readonly zeroWidth: boolean;
  readonly insertText: string;
  readonly image: EmoteImage;
}

export type EmoteScope = 'CHANNEL' | 'GLOBAL';

export interface EmoteSet {
  readonly id: string;
  readonly provider: ProviderId;
  readonly scope: EmoteScope;
  readonly name: string;
  readonly iconUrl: string | null;
  readonly emotes: readonly Emote[];
}

export interface ChannelRef {
  readonly id: string;
  readonly login: string;
  readonly displayName: string;
}

export const BTTV_ZERO_WIDTH_CODES: ReadonlySet<string> = new Set([
  'SoSnowy',
  'IceCold',
  'SantaHat',
  'TopHat',
  'ReinDeer',
  'CandyCane',
  'cvMask',
  'cvHazmat',
]);
