import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SHARED_XCCONFIG = resolve(import.meta.dirname, '../macos/Config/Shared.xcconfig');

function readRawSettings(path: string): Map<string, string> {
  const settings = new Map<string, string>();
  for (const rawLine of readFileSync(path, 'utf8').split('\n')) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    const include = /^#include(\?)?\s+"([^"]+)"$/.exec(line);
    if (include) {
      const includePath = resolve(dirname(path), include[2]!);
      if (include[1] === '?' && !existsSync(includePath)) continue;
      for (const [key, value] of readRawSettings(includePath)) settings.set(key, value);
      continue;
    }
    const assignment = /^(\w+)\s*=\s*(.*)$/.exec(line);
    if (assignment) settings.set(assignment[1]!, assignment[2]!);
  }
  return settings;
}

/** Reads `KEY = value` lines, `#include`, and `$(KEY)`. Conditional settings such as `KEY[sdk=*]` are ignored. */
export function readXcconfig(path: string = SHARED_XCCONFIG): (key: string) => string {
  const settings = readRawSettings(path);
  return function get(key: string): string {
    const value = settings.get(key);
    if (value === undefined) throw new Error(`${path} does not define ${key}`);
    return value.replace(/\$\((\w+)\)/g, (_, name: string) => get(name));
  };
}
