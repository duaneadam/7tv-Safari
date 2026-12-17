import { startTab } from '../content/tab';

export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'manual',
  main(ctx) {
    const controller = new AbortController();
    ctx.onInvalidated(() => {
      controller.abort();
    });
    startTab({ signal: controller.signal });
    void injectScript('/twitch-bridge.js', { keepInDom: false }).catch(() => {});
  },
});
