import { PROVIDERS, REMOTE_PROVIDERS, type Emote, type EmoteSet, type ProviderId } from './emote';
import type { AppState, Slot } from './state';

export interface Catalog {
  readonly byProvider: Readonly<Record<ProviderId, readonly EmoteSet[]>>;
  readonly chat: ReadonlyMap<string, Emote>;
  readonly emojiByChar: ReadonlyMap<string, Emote>;
  readonly twitchById: ReadonlyMap<string, Emote>;
  readonly emoteByKey: ReadonlyMap<string, Emote>;
}

function readySets(slot: Slot | undefined): readonly EmoteSet[] {
  return slot?.status === 'ready' ? slot.sets : [];
}

function addChatSets(chat: Map<string, Emote>, sets: readonly EmoteSet[]): void {
  for (const set of sets) {
    for (const emote of set.emotes) {
      if (!chat.has(emote.name)) {
        chat.set(emote.name, emote);
      }
    }
  }
}

export function buildCatalog(state: AppState): Catalog {
  const byProvider: Record<ProviderId, readonly EmoteSet[]> = {
    '7TV': [...readySets(state.channel?.slots['7TV']), ...readySets(state.globals['7TV'])],
    FFZ: [...readySets(state.channel?.slots.FFZ), ...readySets(state.globals.FFZ)],
    BTTV: [...readySets(state.channel?.slots.BTTV), ...readySets(state.globals.BTTV)],
    TWITCH: state.twitch,
    EMOJI: state.emoji,
  };

  const chat = new Map<string, Emote>();
  for (const provider of REMOTE_PROVIDERS) {
    addChatSets(chat, readySets(state.channel?.slots[provider]));
  }
  for (const provider of REMOTE_PROVIDERS) {
    addChatSets(chat, readySets(state.globals[provider]));
  }

  const emojiByChar = new Map<string, Emote>();
  for (const set of state.emoji) {
    for (const emote of set.emotes) {
      if (!emojiByChar.has(emote.insertText)) {
        emojiByChar.set(emote.insertText, emote);
      }
    }
  }

  const twitchById = new Map<string, Emote>();
  for (const set of state.twitch) {
    for (const emote of set.emotes) {
      if (!twitchById.has(emote.id)) {
        twitchById.set(emote.id, emote);
      }
    }
  }

  const emoteByKey = new Map<string, Emote>();
  for (const provider of PROVIDERS) {
    for (const set of byProvider[provider]) {
      for (const emote of set.emotes) {
        if (!emoteByKey.has(emote.key)) {
          emoteByKey.set(emote.key, emote);
        }
      }
    }
  }

  return {
    byProvider,
    chat,
    emojiByChar,
    twitchById,
    emoteByKey,
  };
}
