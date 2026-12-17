import type { ChannelRef, EmoteSet, RemoteProvider } from '../../domain/emote';
import type { HttpClient } from '../http';

export interface RemoteProviderAdapter {
  readonly id: RemoteProvider;
  loadGlobal(http: HttpClient): Promise<EmoteSet[]>;
  loadChannel(http: HttpClient, channel: ChannelRef): Promise<EmoteSet[]>;
}
