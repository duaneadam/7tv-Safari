import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readXcconfig } from './xcconfig';

type Plist = Record<string, unknown>;

const ROOT = resolve(import.meta.dirname, '..');
const app = resolve(process.argv[2] ?? join(ROOT, 'build/macos/unsigned/SevenTVSafari.app'));
const config = readXcconfig();
const errors: string[] = [];

function check(passed: boolean, message: string): void {
  if (!passed) errors.push(message);
}

function checkEqual(actual: unknown, expected: unknown, label: string): void {
  check(actual === expected, `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function parsePlist(input: string): Plist {
  return JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', '-'], { input, encoding: 'utf8' }));
}

function readInfoPlist(bundle: string): Plist {
  return parsePlist(readFileSync(join(bundle, 'Contents/Info.plist'), 'utf8'));
}

function readEntitlements(bundle: string): Plist {
  const { stdout } = spawnSync('codesign', ['-d', '--entitlements', '-', '--xml', bundle], { encoding: 'utf8' });
  return stdout ? parsePlist(stdout) : {};
}

function verifyInfo(label: string, info: Plist, bundleId: string): void {
  checkEqual(info.CFBundleIdentifier, bundleId, `${label} CFBundleIdentifier`);
  checkEqual(info.CFBundleDisplayName, config('APP_DISPLAY_NAME'), `${label} CFBundleDisplayName`);
  checkEqual(info.CFBundleShortVersionString, config('MARKETING_VERSION'), `${label} CFBundleShortVersionString`);
  checkEqual(info.CFBundleVersion, config('CURRENT_PROJECT_VERSION'), `${label} CFBundleVersion`);
  checkEqual(info.LSMinimumSystemVersion, config('MACOSX_DEPLOYMENT_TARGET'), `${label} LSMinimumSystemVersion`);
}

function verifyCode(label: string, bundle: string, info: Plist): void {
  const signature = spawnSync('codesign', ['--verify', '--strict', '--deep', bundle], { encoding: 'utf8' });
  check(signature.status === 0, `${label} signature is invalid: ${signature.stderr.trim()}`);

  const details = spawnSync('codesign', ['-dv', bundle], { encoding: 'utf8' }).stderr;
  check(/flags=\S*\bruntime\b/.test(details), `${label} lacks the hardened runtime`);

  const entitlements = readEntitlements(bundle);
  checkEqual(entitlements['com.apple.security.app-sandbox'], true, `${label} App Sandbox entitlement`);
  for (const forbidden of ['com.apple.security.network.client', 'com.apple.security.network.server']) {
    check(!entitlements[forbidden], `${label} must not have the ${forbidden} entitlement`);
  }
  check(
    !entitlements['com.apple.security.get-task-allow'],
    `${label} has the get-task-allow debug entitlement. Use 'xcodebuild archive', not 'xcodebuild build'`,
  );

  const executable = join(bundle, 'Contents/MacOS', String(info.CFBundleExecutable));
  const archs = spawnSync('lipo', ['-archs', executable], { encoding: 'utf8' }).stdout.trim().split(' ').sort();
  checkEqual(archs.join(' '), 'arm64 x86_64', `${label} architectures`);
}

function verifyAppResources(info: Plist): void {
  const resources = join(app, 'Contents/Resources');
  for (const name of ['NOTICE', 'LICENSE.md']) {
    const bundled = join(resources, name);
    check(
      existsSync(bundled) && readFileSync(bundled).equals(readFileSync(join(ROOT, name))),
      `app ${name} is missing or differs from the repository copy`,
    );
  }

  checkEqual(info.CFBundleIconFile, 'AppIcon', 'app CFBundleIconFile');
  const icns = join(resources, 'AppIcon.icns');
  check(existsSync(icns) && statSync(icns).size > 0, 'app is missing or empty AppIcon.icns');
  const catalog = spawnSync('assetutil', ['--info', join(resources, 'Assets.car')], { encoding: 'utf8' });
  const assets: Plist[] = catalog.status === 0 ? JSON.parse(catalog.stdout) : [];
  check(
    assets.some((asset) => asset.Name === 'AppIcon' && asset.PixelWidth === 1024),
    'app Assets.car has no 1024px AppIcon',
  );
}

function verifyWebExtension(resources: string): void {
  const manifestPath = join(resources, 'manifest.json');
  if (!existsSync(manifestPath)) {
    errors.push('extension is missing manifest.json at the root of Contents/Resources');
    return;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  checkEqual(manifest.manifest_version, 3, 'manifest manifest_version');
  checkEqual(manifest.name, config('APP_DISPLAY_NAME'), 'manifest name');
  checkEqual(manifest.version, config('MARKETING_VERSION'), 'manifest version');

  const contentScripts: { js?: string[]; css?: string[] }[] = manifest.content_scripts ?? [];
  const accessible: { resources: string[] }[] = manifest.web_accessible_resources ?? [];
  check(contentScripts.length > 0, 'manifest has no content_scripts');
  const files = new Set<string>([
    manifest.background?.service_worker ?? 'background.js',
    ...Object.values<string>(manifest.icons ?? {}),
    ...contentScripts.flatMap(({ js = [], css = [] }) => [...js, ...css]),
    ...accessible.flatMap((entry) => entry.resources),
    'emoji/index.json',
  ]);

  const emojiIndexPath = join(resources, 'emoji/index.json');
  if (existsSync(emojiIndexPath)) {
    const rows: [string, string, string, string, number][] = JSON.parse(readFileSync(emojiIndexPath, 'utf8'));
    for (const [, , , , shard] of rows) files.add(`emoji/shard-${shard}.svg`);
  }
  for (const file of files) {
    const target = join(resources, file);
    check(existsSync(target) && statSync(target).size > 0, `extension is missing or empty ${file}`);
  }
}

function verifyExtension(): void {
  const plugIns = join(app, 'Contents/PlugIns');
  const names = existsSync(plugIns) ? readdirSync(plugIns) : [];
  checkEqual(names.join(', '), 'SevenTVSafariExtension.appex', 'Contents/PlugIns');
  const appex = join(plugIns, 'SevenTVSafariExtension.appex');
  if (!existsSync(appex)) return;

  const info = readInfoPlist(appex);
  verifyInfo('extension', info, config('EXTENSION_BUNDLE_ID'));
  check(
    String(info.CFBundleIdentifier).startsWith(`${appInfo.CFBundleIdentifier}.`),
    `extension ID ${info.CFBundleIdentifier} is not prefixed by app ID ${appInfo.CFBundleIdentifier}`,
  );
  const extension = info.NSExtension as Plist | undefined;
  checkEqual(extension?.NSExtensionPointIdentifier, 'com.apple.Safari.web-extension', 'NSExtensionPointIdentifier');
  checkEqual(
    extension?.NSExtensionPrincipalClass,
    'SevenTVSafariExtension.SafariWebExtensionHandler',
    'NSExtensionPrincipalClass',
  );
  verifyCode('extension', appex, info);
  verifyWebExtension(join(appex, 'Contents/Resources'));
}

if (!existsSync(join(app, 'Contents/Info.plist'))) {
  console.error(`No app bundle at ${app}. Run 'pnpm build:macos' first.`);
  process.exit(1);
}

const appInfo = readInfoPlist(app);
verifyInfo('app', appInfo, config('APP_BUNDLE_ID'));
checkEqual(appInfo.LSApplicationCategoryType, config('APP_CATEGORY'), 'app LSApplicationCategoryType');
check(
  String(appInfo.NSHumanReadableCopyright ?? '').includes(config('APP_DISPLAY_NAME')),
  'app NSHumanReadableCopyright does not include APP_DISPLAY_NAME',
);
verifyCode('app', app, appInfo);
verifyAppResources(appInfo);
verifyExtension();

if (errors.length > 0) {
  console.error(`macOS bundle verification FAILED for ${app}:`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(
  `macOS bundle verification PASSED: ${appInfo.CFBundleIdentifier} ${appInfo.CFBundleShortVersionString} (${appInfo.CFBundleVersion})`,
);
