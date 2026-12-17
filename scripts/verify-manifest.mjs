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
if (contentScripts.length !== 1) {
  errors.push(`Expected 1 isolated content script, got ${contentScripts.length}`);
}

for (const cs of contentScripts) {
  for (const pattern of cs.matches ?? []) {
    if (pattern !== '*://*.twitch.tv/*') {
      errors.push(`Disallowed content_script match pattern: ${pattern}`);
    }
  }
  if ('world' in cs) {
    errors.push('Manifest content_scripts must not use unsupported Safari key "world"');
  }
}

const war = Array.isArray(manifest.web_accessible_resources) ? manifest.web_accessible_resources : [];
const hasBridgeWar = war.some(
  (entry) =>
    Array.isArray(entry.resources) &&
    entry.resources.includes('twitch-bridge.js') &&
    Array.isArray(entry.matches) &&
    entry.matches.length === 1 &&
    entry.matches[0] === '*://*.twitch.tv/*',
);
if (!hasBridgeWar) {
  errors.push('Missing web_accessible_resources entry for twitch-bridge.js scoped to *://*.twitch.tv/*');
}
if (!existsSync(resolve(outputDir, 'twitch-bridge.js'))) {
  errors.push('Missing built twitch-bridge.js in output directory');
}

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
