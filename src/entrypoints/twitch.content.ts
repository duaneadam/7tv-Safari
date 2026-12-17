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
  },
});
