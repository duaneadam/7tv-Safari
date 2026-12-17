import { startMainWorldBridge } from '../main-world/bridge';

export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    startMainWorldBridge();
  },
});
