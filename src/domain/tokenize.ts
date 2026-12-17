import type { Catalog } from './catalog';
import type { Emote } from './emote';

export type Segment =
  | { readonly type: 'text'; readonly source: string }
  | {
      readonly type: 'emote';
      readonly source: string;
      readonly emote: Emote;
      readonly overlays: readonly Emote[];
    }
  | { readonly type: 'emoji'; readonly source: string; readonly emote: Emote };

const graphemeSegmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const WHITESPACE_ONLY_RE = /^\s+$/;
const TOKEN_RUN_RE = /\s+|\S+/g;

function pushText(segments: Segment[], chunk: string): void {
  if (chunk.length === 0) {
    return;
  }
  const last = segments[segments.length - 1];
  if (last !== undefined && last.type === 'text') {
    segments[segments.length - 1] = {
      type: 'text',
      source: last.source + chunk,
    };
  } else {
    segments.push({ type: 'text', source: chunk });
  }
}

function scanNonEmoteWord(
  word: string,
  emojiByChar: ReadonlyMap<string, Emote>,
  segments: Segment[],
): void {
  if (emojiByChar.size === 0) {
    pushText(segments, word);
    return;
  }

  for (const { segment: grapheme } of graphemeSegmenter.segment(word)) {
    const emoji = emojiByChar.get(grapheme);
    if (emoji !== undefined) {
      segments.push({
        type: 'emoji',
        source: grapheme,
        emote: emoji,
      });
    } else {
      pushText(segments, grapheme);
    }
  }
}

export function tokenize(
  text: string,
  catalog: Pick<Catalog, 'chat' | 'emojiByChar'>,
): Segment[] {
  if (text.length === 0) {
    return [];
  }

  const segments: Segment[] = [];
  let pendingWs = '';

  for (const match of text.matchAll(TOKEN_RUN_RE)) {
    const token = match[0];

    if (WHITESPACE_ONLY_RE.test(token)) {
      const last = segments[segments.length - 1];
      if (last !== undefined && last.type === 'emote') {
        pendingWs = token;
      } else {
        pushText(segments, token);
      }
      continue;
    }

    const emote = catalog.chat.get(token);
    if (emote !== undefined) {
      const last = segments[segments.length - 1];
      if (emote.zeroWidth && last !== undefined && last.type === 'emote') {
        segments[segments.length - 1] = {
          type: 'emote',
          source: last.source + pendingWs + token,
          emote: last.emote,
          overlays: [...last.overlays, emote],
        };
        pendingWs = '';
        continue;
      }

      if (pendingWs.length > 0) {
        pushText(segments, pendingWs);
        pendingWs = '';
      }

      segments.push({
        type: 'emote',
        source: token,
        emote,
        overlays: [],
      });
      continue;
    }

    if (pendingWs.length > 0) {
      pushText(segments, pendingWs);
      pendingWs = '';
    }

    scanNonEmoteWord(token, catalog.emojiByChar, segments);
  }

  if (pendingWs.length > 0) {
    pushText(segments, pendingWs);
  }

  return segments;
}
