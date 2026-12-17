import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

interface RawEmoji {
  codes: string;
  char: string;
  name: string;
  category: string;
  group: string;
  subgroup: string;
}

export type EmojiIndexRow = readonly [
  glyph: string,
  char: string,
  name: string,
  group: string,
  shard: number,
];

const UPSTREAM_DIR = process.env.SEVENTV_EMOJI_DIR ?? '/tmp/seventv-extension/public/assets/emoji';
const OUT_DIR = resolve(process.cwd(), 'public/emoji');
const TARGET_SHARD_BYTES = 280 * 1024;

const EMOJI_GROUP_ORDER = [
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

function normalizeCodeKey(codes: string): string {
  return codes
    .toLowerCase()
    .split('-')
    .map((seg) => seg.replace(/^0+/, '') || '0')
    .filter((seg) => seg !== 'fe0f')
    .join('-');
}

function extractTopLevelGlyphs(svgText: string): Map<string, string> {
  const glyphs = new Map<string, string>();
  const defsStart = svgText.indexOf('<defs>');
  const defsEnd = svgText.lastIndexOf('</defs>');
  if (defsStart === -1 || defsEnd === -1) {
    throw new Error('SVG sheet missing <defs> wrapper');
  }
  const body = svgText.slice(defsStart + '<defs>'.length, defsEnd);

  let pos = 0;
  while (pos < body.length) {
    const startIdx = body.indexOf('<g ', pos);
    if (startIdx === -1) break;

    const openTagEnd = body.indexOf('>', startIdx);
    if (openTagEnd === -1) break;
    const openTag = body.slice(startIdx, openTagEnd + 1);
    const idMatch = openTag.match(/\bid="([^"]+)"/);
    if (!idMatch) {
      pos = openTagEnd + 1;
      continue;
    }

    // Track nested <g ...> and </g> depth accurately
    let depth = openTag.endsWith('/>') ? 0 : 1;
    let cursor = openTagEnd + 1;
    while (depth > 0 && cursor < body.length) {
      const nextOpen = body.indexOf('<g', cursor);
      const nextClose = body.indexOf('</g>', cursor);
      if (nextClose === -1) {
        throw new Error(`Unclosed <g id="${idMatch[1]}">`);
      }
      if (nextOpen !== -1 && nextOpen < nextClose) {
        const ch = body[nextOpen + 2];
        if (ch === ' ' || ch === '>' || ch === '/') {
          const endOfTag = body.indexOf('>', nextOpen);
          if (endOfTag === -1) throw new Error('Malformed nested <g> tag');
          if (!body.slice(nextOpen, endOfTag + 1).endsWith('/>')) {
            depth += 1;
          }
          cursor = endOfTag + 1;
          continue;
        }
        cursor = nextOpen + 2;
        continue;
      }
      depth -= 1;
      cursor = nextClose + '</g>'.length;
    }

    const fullElement = body.slice(startIdx, cursor);
    glyphs.set(idMatch[1]!, fullElement);
    pos = cursor;
  }

  return glyphs;
}

function main(): void {
  const rawList = JSON.parse(
    readFileSync(join(UPSTREAM_DIR, 'emoji.json'), 'utf8'),
  ) as RawEmoji[];

  const allGlyphs = new Map<string, string>();
  const sheetFiles = readdirSync(UPSTREAM_DIR)
    .filter((f) => /^emojis\d+\.svg$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

  if (sheetFiles.length === 0) {
    throw new Error(`No emojis*.svg files found in ${UPSTREAM_DIR}`);
  }

  for (const file of sheetFiles) {
    const svgText = readFileSync(join(UPSTREAM_DIR, file), 'utf8');
    const extracted = extractTopLevelGlyphs(svgText);
    for (const [id, markup] of extracted) {
      allGlyphs.set(id, markup);
    }
  }

  // Build normalized lookup table (only unique matches allowed)
  const normalizedBuckets = new Map<string, string[]>();
  for (const id of allGlyphs.keys()) {
    const norm = normalizeCodeKey(id);
    const bucket = normalizedBuckets.get(norm);
    if (bucket) bucket.push(id);
    else normalizedBuckets.set(norm, [id]);
  }

  interface ResolvedEmoji {
    glyphId: string;
    char: string;
    name: string;
    group: string;
    markup: string;
  }

  const byGroup = new Map<string, ResolvedEmoji[]>();
  const unresolved: string[] = [];
  let exactMatches = 0;
  let normalizedMatches = 0;

  for (const entry of rawList) {
    let resolvedId: string | null = null;
    if (allGlyphs.has(entry.codes)) {
      resolvedId = entry.codes;
      exactMatches += 1;
    } else {
      const norm = normalizeCodeKey(entry.codes);
      const candidates = normalizedBuckets.get(norm);
      if (candidates && candidates.length === 1) {
        resolvedId = candidates[0]!;
        normalizedMatches += 1;
      }
    }

    if (!resolvedId) {
      unresolved.push(entry.codes);
      continue;
    }

    const list = byGroup.get(entry.group) ?? [];
    list.push({
      glyphId: resolvedId,
      char: entry.char,
      name: entry.name,
      group: entry.group,
      markup: allGlyphs.get(resolvedId)!,
    });
    byGroup.set(entry.group, list);
  }

  if (unresolved.length > 0) {
    throw new Error(
      `Unresolved emoji IDs (${unresolved.length}): ${unresolved.slice(0, 10).join(', ')}`,
    );
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const indexRows: EmojiIndexRow[] = [];
  const orderedGroups = [
    ...EMOJI_GROUP_ORDER.filter((g) => byGroup.has(g)),
    ...[...byGroup.keys()].filter(
      (g) => !(EMOJI_GROUP_ORDER as readonly string[]).includes(g),
    ),
  ];

  let shardNumber = 0;
  const shardStats: { shard: number; group: string; count: number; bytes: number }[] = [];

  for (const group of orderedGroups) {
    const items = byGroup.get(group)!;
    let currentItems: ResolvedEmoji[] = [];
    let currentBytes = 0;
    const emittedInShard = new Set<string>();

    const flushShard = (): void => {
      if (currentItems.length === 0) return;
      const seen = new Set<string>();
      const uniqueMarkup: string[] = [];
      for (const item of currentItems) {
        if (!seen.has(item.glyphId)) {
          seen.add(item.glyphId);
          uniqueMarkup.push(item.markup);
        }
        indexRows.push([item.glyphId, item.char, item.name, item.group, shardNumber]);
      }

      const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><defs>${uniqueMarkup.join('')}</defs></svg>`;
      writeFileSync(join(OUT_DIR, `shard-${shardNumber}.svg`), svgContent, 'utf8');
      shardStats.push({
        shard: shardNumber,
        group,
        count: currentItems.length,
        bytes: Buffer.byteLength(svgContent, 'utf8'),
      });
      shardNumber += 1;
      currentItems = [];
      currentBytes = 0;
      emittedInShard.clear();
    };

    for (const item of items) {
      const addBytes = emittedInShard.has(item.glyphId)
        ? 0
        : Buffer.byteLength(item.markup, 'utf8');
      if (currentItems.length > 0 && currentBytes + addBytes > TARGET_SHARD_BYTES) {
        flushShard();
      }
      currentItems.push(item);
      currentBytes += addBytes;
      emittedInShard.add(item.glyphId);
    }
    flushShard();
  }

  writeFileSync(join(OUT_DIR, 'index.json'), JSON.stringify(indexRows), 'utf8');
  const indexBytes = Buffer.byteLength(JSON.stringify(indexRows), 'utf8');

  console.log(
    `Built ${indexRows.length} emojis (${exactMatches} exact, ${normalizedMatches} normalized, 0 unresolved) into ${shardNumber} category shards (index.json: ${(indexBytes / 1024).toFixed(1)} KB).`,
  );
  const smileysBytes = shardStats
    .filter((s) => s.group === 'Smileys & Emotion')
    .reduce((acc, s) => acc + s.bytes, 0);
  console.log(`Smileys & Emotion total shard size: ${(smileysBytes / 1024).toFixed(1)} KB`);
}

main();
