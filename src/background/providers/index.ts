import type { RemoteProvider } from '../../domain/emote';
import { bttvProvider } from './bttv';
import { ffzProvider } from './ffz';
import { seventvProvider } from './seventv';
import type { RemoteProviderAdapter } from './types';

export const REMOTE_PROVIDERS: Readonly<Record<RemoteProvider, RemoteProviderAdapter>> = {
  '7TV': seventvProvider,
  FFZ: ffzProvider,
  BTTV: bttvProvider,
};

export type { RemoteProviderAdapter } from './types';
