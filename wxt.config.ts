import { defineConfig } from 'wxt';
import { readXcconfig } from './scripts/xcconfig';

const xcconfig = readXcconfig();

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-vue'],
  manifestVersion: 3,
  manifest: {
    name: xcconfig('APP_DISPLAY_NAME'),
    version: xcconfig('MARKETING_VERSION'),
    description: '7TV, FFZ, BTTV, Twitch, and Emoji emotes for Twitch on Safari',
    icons: {
      16: 'icon/icon-16.png',
      48: 'icon/icon-48.png',
      128: 'icon/icon-128.png',
    },
    permissions: [],
    host_permissions: [
      '*://*.twitch.tv/*',
      'https://7tv.io/*',
      'https://api.betterttv.net/*',
      'https://api.frankerfacez.com/*',
    ],
    web_accessible_resources: [
      {
        resources: ['twitch-bridge.js'],
        matches: ['*://*.twitch.tv/*'],
      },
    ],
    browser_specific_settings: {
      safari: {
        strict_min_version: '18.0',
      },
    },
  },
  hooks: {
    'build:manifestGenerated'(_wxt, manifest) {
      if (manifest.background && 'scripts' in manifest.background) {
        const bg = manifest.background as Record<string, unknown>;
        if (!bg.service_worker && Array.isArray(bg.scripts) && bg.scripts.length > 0) {
          bg.service_worker = bg.scripts[0];
        }
        delete bg.scripts;
        delete bg.persistent;
      }
    },
  },
});
