import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readXcconfig } from '../../../scripts/xcconfig';

describe('readXcconfig', () => {
  let dir: string;
  let shared: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'xcconfig-'));
    shared = join(dir, 'Shared.xcconfig');
    writeFileSync(
      shared,
      '// comment\nBASE = me.example.app // trailing\nCHILD = $(BASE).Extension\nNAME = My App\n#include? "Local.xcconfig"\n',
    );
  });

  afterEach(() => rmSync(dir, { recursive: true }));

  it('expands references and drops comments when the optional include is absent', () => {
    const get = readXcconfig(shared);
    expect(get('CHILD')).toBe('me.example.app.Extension');
    expect(get('NAME')).toBe('My App');
  });

  it('lets a later include override a value that other settings reference', () => {
    writeFileSync(join(dir, 'Local.xcconfig'), 'BASE = me.example.fork\n');
    expect(readXcconfig(shared)('CHILD')).toBe('me.example.fork.Extension');
  });

  it('rejects a key that no file defines', () => {
    expect(() => readXcconfig(shared)('MISSING')).toThrow(/does not define MISSING/);
  });
});
