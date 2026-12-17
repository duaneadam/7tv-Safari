export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    // Main-world Twitch bridge wired in Unit 3
  },
});
