import { shallowRef, type ShallowRef } from 'vue';
import type { Emote, EmoteSet } from '../domain/emote';
import type { EmojiIndexRow } from '../shared/rpc';

export const EMOJI_CATEGORY_ORDER = [
  'Smileys & Emotion',
  'People & Body',
  'Animals & Nature',
  'Food & Drink',
  'Activities',
  'Travel & Places',
  'Objects',
  'Symbols',
  'Flags',
] as const;

export interface EmojiSpriteManager {
  readonly version: ShallowRef<number>;
  loadShard(shard: number): Promise<void>;
  getDataUrl(glyphId: string): string | null;
  isShardLoaded(shard: number): boolean;
}

const DISALLOWED_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed']);

function isUnsafeSvgTree(root: Element): boolean {
  const stack: Element[] = [root];
  while (stack.length > 0) {
    const el = stack.pop()!;
    const tag = (el.localName || el.tagName).toLowerCase();
    if (tag === 'parsererror' || DISALLOWED_TAGS.has(tag)) {
      return true;
    }

    for (let i = 0; i < el.attributes.length; i += 1) {
      const attr = el.attributes[i]!;
      const attrName = attr.name.toLowerCase();
      if (attrName.startsWith('on')) {
        return true;
      }
      if (attrName === 'href' || attrName === 'xlink:href') {
        const val = attr.value.trim().toLowerCase();
        if (val.startsWith('javascript:') || val.startsWith('data:text/html')) {
          return true;
        }
      }
    }

    for (let i = 0; i < el.children.length; i += 1) {
      stack.push(el.children[i]!);
    }
  }
  return false;
}

function findTopLevelGlyphGroups(svgRoot: Element): Element[] {
  const groups: Element[] = [];
  let container: Element = svgRoot;

  for (let i = 0; i < svgRoot.children.length; i += 1) {
    const child = svgRoot.children[i]!;
    if ((child.localName || child.tagName).toLowerCase() === 'defs') {
      container = child;
      break;
    }
  }

  for (let i = 0; i < container.children.length; i += 1) {
    const child = container.children[i]!;
    if ((child.localName || child.tagName).toLowerCase() === 'g' && child.getAttribute('id')) {
      groups.push(child);
    }
  }

  return groups;
}

function parseShardSvg(svgText: string): Map<string, string> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const root = doc.documentElement;

  if (!root || (root.localName || root.tagName).toLowerCase() !== 'svg') {
    throw new Error('Emoji shard is not a valid SVG document');
  }
  if (doc.querySelector('parsererror') !== null) {
    throw new Error('Emoji shard SVG parse error');
  }
  if (isUnsafeSvgTree(root)) {
    throw new Error('Emoji shard SVG rejected by sanitizer');
  }

  const serializer = new XMLSerializer();
  const glyphUrls = new Map<string, string>();
  const groups = findTopLevelGlyphGroups(root);

  for (const group of groups) {
    const glyphId = group.getAttribute('id');
    if (!glyphId) {
      continue;
    }
    const serializedGroup = serializer.serializeToString(group);
    const standaloneSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">${serializedGroup}</svg>`;
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg)}`;
    glyphUrls.set(glyphId, dataUrl);
  }

  return glyphUrls;
}

export function createEmojiSpriteManager(
  fetchShard: (shard: number) => Promise<string>,
): EmojiSpriteManager {
  const glyphCache = new Map<string, string>();
  const loadedShards = new Set<number>();
  const inFlight = new Map<number, Promise<void>>();
  const version = shallowRef<number>(0);

  async function loadShard(shard: number): Promise<void> {
    if (loadedShards.has(shard)) {
      return;
    }

    const existing = inFlight.get(shard);
    if (existing !== undefined) {
      return existing;
    }

    const task = (async () => {
      try {
        const svgText = await fetchShard(shard);
        const parsed = parseShardSvg(svgText);
        for (const [glyphId, dataUrl] of parsed) {
          glyphCache.set(glyphId, dataUrl);
        }
        loadedShards.add(shard);
        version.value += 1;
      } finally {
        inFlight.delete(shard);
      }
    })();

    inFlight.set(shard, task);
    return task;
  }

  function getDataUrl(glyphId: string): string | null {
    return glyphCache.get(glyphId) ?? null;
  }

  function isShardLoaded(shard: number): boolean {
    return loadedShards.has(shard);
  }

  return {
    version,
    loadShard,
    getDataUrl,
    isShardLoaded,
  };
}

function slugifyGroup(group: string): string {
  return group
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildEmojiSets(rows: readonly EmojiIndexRow[]): EmoteSet[] {
  const buckets = new Map<string, Emote[]>();
  for (const category of EMOJI_CATEGORY_ORDER) {
    buckets.set(category, []);
  }

  for (const [glyph, char, name, group, shard] of rows) {
    let list = buckets.get(group);
    if (list === undefined) {
      list = [];
      buckets.set(group, list);
    }

    list.push({
      key: `EMOJI:${glyph}`,
      id: glyph,
      provider: 'EMOJI',
      name,
      originalName: null,
      author: null,
      zeroWidth: false,
      insertText: char,
      image: {
        kind: 'sprite',
        glyph,
        shard,
      },
    });
  }

  const sets: EmoteSet[] = [];
  for (const [group, emotes] of buckets) {
    if (emotes.length === 0) {
      continue;
    }
    sets.push({
      id: `emoji:${slugifyGroup(group)}`,
      provider: 'EMOJI',
      scope: 'GLOBAL',
      name: group,
      iconUrl: null,
      emotes,
    });
  }

  return sets;
}
