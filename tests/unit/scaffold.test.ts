import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Unit 1 scaffold and emoji shards', () => {
  it('generates category-sharded emoji index with all 3,624 entries resolved', () => {
    const indexPath = resolve(process.cwd(), 'public/emoji/index.json');
    expect(existsSync(indexPath)).toBe(true);
    const rows = JSON.parse(readFileSync(indexPath, 'utf8')) as [
      string,
      string,
      string,
      string,
      number,
    ][];
    expect(rows.length).toBe(3624);

    // Check previously mismatched keycap and copyright IDs resolved cleanly
    const byName = new Map(rows.map((r) => [r[2], r]));
    expect(byName.get('keycap:-1')?.[0]).toBe('31-20e3');
    expect(byName.get('copyright')?.[0]).toBe('a9');
    expect(byName.get('grinning-face')?.[3]).toBe('Smileys & Emotion');
  });
});
