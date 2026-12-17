import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const outputDir = resolve(process.cwd(), '.output/safari-mv3');
const manifestPath = resolve(outputDir, 'manifest.json');

if (!existsSync(manifestPath)) {
  console.error(`Missing manifest at ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const errors = [];

if (manifest.manifest_version !== 3) {
  errors.push(`Expected manifest_version 3, got ${manifest.manifest_version}`);
}

const bg = manifest.background ?? {};
if (!bg.service_worker) {
  errors.push('Missing background.service_worker');
}
if ('scripts' in bg || 'page' in bg) {
  errors.push(`Expected service_worker as sole background entry, got keys: ${Object.keys(bg).join(', ')}`);
}

const contentScripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];
if (contentScripts.length < 2) {
  errors.push(`Expected at least 2 content scripts (isolated + MAIN), got ${contentScripts.length}`);
}

let hasMainWorld = false;
let hasIsolatedWorld = false;
for (const cs of contentScripts) {
  for (const pattern of cs.matches ?? []) {
    if (pattern !== '*://*.twitch.tv/*') {
      errors.push(`Disallowed content_script match pattern: ${pattern}`);
    }
  }
  if (cs.world === 'MAIN') hasMainWorld = true;
  else hasIsolatedWorld = true;
}

if (!hasMainWorld) errors.push('Missing MAIN world content script in manifest');
if (!hasIsolatedWorld) errors.push('Missing isolated world content script in manifest');

const disallowedPerms = ['tabs', 'cookies', 'storage', 'webRequest', 'scripting', 'history'];
for (const perm of manifest.permissions ?? []) {
  if (disallowedPerms.includes(perm)) {
    errors.push(`Disallowed permission: ${perm}`);
  }
}

const allowedHosts = new Set([
  '*://*.twitch.tv/*',
  'https://7tv.io/*',
  'https://api.betterttv.net/*',
  'https://api.frankerfacez.com/*',
]);
for (const host of manifest.host_permissions ?? []) {
  if (!allowedHosts.has(host)) {
    errors.push(`Unexpected host_permission: ${host}`);
  }
}

const emojiIndexPath = resolve(outputDir, 'emoji/index.json');
if (!existsSync(emojiIndexPath)) {
  errors.push(`Missing bundled emoji index at ${emojiIndexPath}`);
}

if (errors.length > 0) {
  console.error('Safari MV3 manifest verification FAILED:');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('Safari MV3 manifest verification PASSED:', {
  manifest_version: manifest.manifest_version,
  background: manifest.background,
  content_scripts: contentScripts.map((c) => ({ matches: c.matches, world: c.world ?? 'ISOLATED', js: c.js })),
  host_permissions: manifest.host_permissions,
});
