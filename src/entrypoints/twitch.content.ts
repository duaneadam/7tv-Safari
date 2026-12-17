export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'manual',
  main() {
    // Content tab controller wired in Unit 5
  },
});
