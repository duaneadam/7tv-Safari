import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DIST = resolve(ROOT, '.output/safari-mv3');

const inlineSvgDataUrl = (color, label) =>
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56"><rect width="56" height="56" rx="12" fill="${color}"/><text x="28" y="34" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#fff">${label}</text></svg>`,
  );

const FAKE_IMG_PRAYGE = inlineSvgDataUrl('#4caf50', 'Pray');
const FAKE_IMG_RAIN = inlineSvgDataUrl('#dcaa32', 'Rain');
const FAKE_IMG_KEKW = inlineSvgDataUrl('#3b82f6', 'KEKW');
const FAKE_IMG_CATJAM = inlineSvgDataUrl('#a855f7', 'JAM');
const FAKE_IMG_KAPPA = inlineSvgDataUrl('#64748b', 'Kap');

const FIXTURE_HTML = `<!doctype html>
<html lang="en" class="tw-root--theme-dark">
<head>
<meta charset="utf-8" />
<title>Twitch WebKit E2E Fixture</title>
<style>
  html, body { margin: 0; height: 100%; background: #0e0e10; color: #efeff1; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 13px; }
  .layout { display: grid; grid-template-columns: 1fr 360px; height: 100vh; }
  .stage { display: grid; place-items: center; border-right: 1px solid #26262c; color: #adadb8; }
  .chat-room__content { display: flex; flex-direction: column; height: 100vh; background: #18181b; }
  [data-a-target="chat-scroller"] { flex: 1; overflow-y: auto; padding: 12px; }
  .chat-line__message { padding: 5px 4px; line-height: 1.8; }
  .chat-author__display-name { font-weight: 700; color: #9147ff; margin-right: 6px; }
  .chat-input { border-top: 1px solid #26262c; padding: 10px 12px; display: flex; align-items: center; gap: 8px; }
  .chat-input-box { flex: 1; background: #1f1f23; border: 1px solid #3a3a3d; border-radius: 6px; padding: 8px 10px; color: #efeff1; font-size: 13px; }
  .btn-wrap { position: relative; display: inline-flex; width: 32px; height: 32px; align-items: center; justify-content: center; }
  button[data-a-target="emote-picker-button"] { width: 32px; height: 32px; border: 0; border-radius: 4px; background: transparent; color: #efeff1; cursor: pointer; }
  .gif-card { margin-top: 4px; display: inline-flex; align-items: center; gap: 8px; padding: 6px; background: #26262c; border-radius: 6px; }
  .gif-card img { width: 72px; height: 48px; border-radius: 4px; object-fit: cover; }
  .gif-report { background: #3a3a3d; color: #fff; border: 0; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 11px; }
</style>
</head>
<body>
<div class="layout">
  <div class="stage">
    <div>
      <h2>Twitch WebKit E2E Stage</h2>
      <p id="status">Player hotkey count: <strong id="hotkey-count">0</strong></p>
      <p>Native GIF picker section: <strong id="gif-section">closed</strong></p>
      <p>GIF report clicks: <strong id="gif-report-count">0</strong></p>
    </div>
  </div>
  <div class="chat-room__content">
    <div data-a-target="chat-scroller">
      <div class="chat-scrollable-area__message-container">
        <div class="chat-line__message" id="msg-7tv">
          <span class="chat-author__display-name">viewer1:</span>
          <span data-a-target="chat-line-message-body">
            <span class="text-fragment" data-a-target="chat-message-text">please win Prayge RainTime</span>
          </span>
        </div>
        <div class="chat-line__message" id="msg-ffz-bttv">
          <span class="chat-author__display-name">viewer2:</span>
          <span data-a-target="chat-line-message-body">
            <span class="text-fragment" data-a-target="chat-message-text">KEKW CatJAM 😀</span>
          </span>
        </div>
        <div class="chat-line__message" id="msg-twitch">
          <span class="chat-author__display-name">viewer3:</span>
          <span data-a-target="chat-line-message-body">
            <img class="chat-line__message--emote" alt="Kappa" src="https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/1.0" width="28" height="28" />
          </span>
        </div>
        <div class="chat-line__message" id="msg-giphy">
          <span class="chat-author__display-name">viewer4:</span>
          <span data-a-target="chat-line-message-body">
            <div class="gif-card">
              <picture><img src="${FAKE_IMG_CATJAM}" alt="Prayge" /></picture>
              <button type="button" class="gif-report" id="gif-report-btn">Report GIF</button>
            </div>
          </span>
        </div>
      </div>
    </div>
    <div class="chat-input">
      <input id="draft-input" class="chat-input-box" type="text" value="" placeholder="Send a message" />
      <div class="btn-wrap">
        <button data-a-target="emote-picker-button" type="button" aria-label="Native Emote Picker">☺</button>
      </div>
    </div>
  </div>
</div>
<script>
  window.__e2e = {
    hotkeyCount: 0,
    openedPickerSection: null,
    closeBitsCalled: 0,
    clearMenusCalled: 0,
    gifReportClicks: 0,
    gifRowBefore: document.getElementById('msg-giphy').innerHTML,
  };

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'f' || ev.key === 'm') {
      window.__e2e.hotkeyCount += 1;
      document.getElementById('hotkey-count').textContent = String(window.__e2e.hotkeyCount);
    }
  });

  document.getElementById('gif-report-btn').addEventListener('click', () => {
    window.__e2e.gifReportClicks += 1;
    document.getElementById('gif-report-count').textContent = String(window.__e2e.gifReportClicks);
  });

  const draftEl = document.getElementById('draft-input');

  const chatController = {
    pushMessage() {},
    props: {
      messageHandlerAPI: { addMessageHandler() {} },
      channelID: '1001',
      channelLogin: 'gorgc',
      channelDisplayName: 'Gorgc',
      userID: '9999',
      isLoggedIn: true,
      emoteSetsData: {
        loading: false,
        emoteSets: [
          {
            id: '0',
            owner: null,
            emotes: [{ id: '25', token: 'Kappa' }],
          },
        ],
      },
    },
  };

  const chatInputController = {
    isShowingEmotePicker: false,
    onEmotePickerButtonClick() {},
    closeBitsCard() { window.__e2e.closeBitsCalled += 1; },
    showEmotePicker(section) {
      window.__e2e.openedPickerSection = section || 'DEFAULT';
      document.getElementById('gif-section').textContent = window.__e2e.openedPickerSection;
    },
    closeEmotePicker() {},
    autocompleteInputRef: {
      getValue: () => draftEl.value,
      setValue: (v) => { draftEl.value = v; },
    },
    chatInputRef: {
      focus: () => draftEl.focus(),
    },
    props: {
      clearMenus() { window.__e2e.clearMenusCalled += 1; },
    },
  };

  const apolloProviderFiber = {
    memoizedProps: {
      value: {
        client: {
          cache: {
            data: {
              data: {
                ROOT_QUERY: {
                  'gifPickerConfig({"channelID":"1001"})': {
                    isEnabled: true,
                    isAllowlisted: true,
                  },
                },
                'User:1001': {
                  id: '1001',
                  self: {
                    subscriptionBenefit: { tier: '2000' },
                  },
                },
              },
            },
          },
        },
      },
    },
    return: null,
  };

  document.querySelector('[data-a-target="chat-scroller"]').__reactFiber$e2e = {
    stateNode: chatController,
    return: apolloProviderFiber,
  };
  document.querySelector('.chat-input').__reactFiber$e2e = {
    stateNode: chatInputController,
    return: apolloProviderFiber,
  };

  // Extension runtime shim serving real RPC payloads + real packaged emoji index/shards
  const mockSets = {
    '7TV:GLOBAL': [{
      id: '7tv-global',
      provider: '7TV',
      scope: 'GLOBAL',
      name: '7TV Global',
      iconUrl: null,
      emotes: [
        {
          key: '7TV:p1',
          id: 'p1',
          provider: '7TV',
          name: 'Prayge',
          originalName: 'SadgePray',
          author: { displayName: '7tvArtist', color: 'rgba(41, 182, 246, 1)' },
          zeroWidth: false,
          insertText: 'Prayge',
          image: { kind: 'raster', width: 28, height: 28, sources: [{ scale: 1, url: '${FAKE_IMG_PRAYGE}' }, { scale: 4, url: '${FAKE_IMG_PRAYGE}' }] },
        },
        {
          key: '7TV:zw1',
          id: 'zw1',
          provider: '7TV',
          name: 'RainTime',
          originalName: null,
          author: { displayName: 'WeatherMaker', color: null },
          zeroWidth: true,
          insertText: 'RainTime',
          image: { kind: 'raster', width: 28, height: 28, sources: [{ scale: 1, url: '${FAKE_IMG_RAIN}' }] },
        },
      ],
    }],
    '7TV:CHANNEL': [],
    'FFZ:GLOBAL': [],
    'FFZ:CHANNEL': [{
      id: 'ffz-chan',
      provider: 'FFZ',
      scope: 'CHANNEL',
      name: 'FFZ Channel',
      iconUrl: null,
      emotes: [
        {
          key: 'FFZ:f1',
          id: 'f1',
          provider: 'FFZ',
          name: 'KEKW',
          originalName: null,
          author: { displayName: 'FFZAuthor', color: null },
          zeroWidth: false,
          insertText: 'KEKW',
          image: { kind: 'raster', width: 28, height: 28, sources: [{ scale: 1, url: '${FAKE_IMG_KEKW}' }] },
        },
      ],
    }],
    'BTTV:GLOBAL': [],
    'BTTV:CHANNEL': [{
      id: 'bttv-chan',
      provider: 'BTTV',
      scope: 'CHANNEL',
      name: 'BTTV Channel',
      iconUrl: null,
      emotes: [
        {
          key: 'BTTV:b1',
          id: 'b1',
          provider: 'BTTV',
          name: 'CatJAM',
          originalName: null,
          author: { displayName: 'Gorgc', color: null },
          zeroWidth: false,
          insertText: 'CatJAM',
          image: { kind: 'raster', width: 28, height: 28, sources: [{ scale: 1, url: '${FAKE_IMG_CATJAM}' }] },
        },
      ],
    }],
  };

  const runtimeShim = {
    id: 'e2e-ext',
    getManifest() {
      return { manifest_version: 3 };
    },
    getURL(path) {
      return '/' + path.replace(/^\\/+/, '');
    },
    async sendMessage(req) {
      if (req.op === 'emotes.global') {
        return { ok: true, data: mockSets[req.provider + ':GLOBAL'] || [] };
      }
      if (req.op === 'emotes.channel') {
        return { ok: true, data: mockSets[req.provider + ':CHANNEL'] || [] };
      }
      if (req.op === 'emoji.index') {
        const resp = await fetch('/emoji/index.json');
        return { ok: true, data: await resp.json() };
      }
      if (req.op === 'emoji.shard') {
        const resp = await fetch('/emoji/shard-' + req.shard + '.svg');
        return { ok: true, data: await resp.text() };
      }
      return { ok: false, error: { code: 'bad-request' } };
    },
  };
  window.browser = { runtime: runtimeShim };
  window.chrome = { runtime: runtimeShim };
</script>
<script src="/content-scripts/twitch.js"></script>
</body>
</html>`;

const server = createServer((req, res) => {
  const url = (req.url ?? '/').split('?')[0];
  if (url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(FIXTURE_HTML);
    return;
  }
  const filePath = resolve(DIST, '.' + url);
  if (!filePath.startsWith(DIST)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const content = readFileSync(filePath);
    const ext = filePath.split('.').pop();
    const mime =
      ext === 'js'
        ? 'application/javascript; charset=utf-8'
        : ext === 'json'
          ? 'application/json; charset=utf-8'
          : ext === 'svg'
            ? 'image/svg+xml; charset=utf-8'
            : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

async function pw(args) {
  const { stdout } = await execFileAsync('playwright-cli', ['-s=safari-e2e', ...args], {
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  return stdout;
}

server.listen(0, '127.0.0.1', async () => {
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/`;
  try {
    await pw(['open', '--browser=webkit', baseUrl]);
    await pw(['resize', '1280', '820']);

    // Wait briefly for bridge + RPC + decoration
    const reportRaw = await pw([
      '--raw',
      'eval',
      `new Promise(async (resolve) => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        await wait(750);

        const ourBtn = document.querySelector('button.stv-picker-btn');
        const nativeBtn = document.querySelector('button[data-a-target="emote-picker-button"]');
        const msg7tv = document.querySelector('#msg-7tv .stv-emote');
        const zwOverlay = document.querySelector('#msg-7tv .stv-emote-zw');
        const msgFfz = document.querySelectorAll('#msg-ffz-bttv .stv-emote');
        const msgEmoji = document.querySelector('#msg-ffz-bttv .stv-emoji');
        const gifAfter = document.getElementById('msg-giphy').innerHTML;

        // Open picker
        ourBtn.click();
        await wait(120);
        const shadow = document.getElementById('stv-safari-ui').shadowRoot;
        const tabs = [...shadow.querySelectorAll('.stv-provider-tab')].map(b => b.getAttribute('data-provider'));
        const hasGifsPill = !!shadow.querySelector('.stv-gifs-pill');
        const hasNativeMenuToggle = shadow.textContent.includes('Native Emote Menu');

        // Hover Prayge in picker -> compact tooltip ONLY
        const praygeCell = [...shadow.querySelectorAll('.stv-cell')].find(c => c.getAttribute('aria-label') === 'Prayge');
        praygeCell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }));
        await wait(80);
        const pickerTipText = shadow.querySelector('[role="tooltip"]')?.textContent?.trim() || '';
        const pickerTipHasAuthor = pickerTipText.includes('7tvArtist') || pickerTipText.includes('by ');

        resolve(JSON.stringify({
          ourBtnMounted: !!ourBtn,
          nativeHidden: nativeBtn.getAttribute('data-stv-replaced') === '1',
          msg7tvDecorated: !!msg7tv,
          zwStacked: !!zwOverlay,
          ffzBttvCount: msgFfz.length,
          emojiWrapped: !!msgEmoji,
          gifIdentical: gifAfter === window.__e2e.gifRowBefore,
          tabs,
          hasGifsPill,
          hasNativeMenuToggle,
          pickerTipText,
          pickerTipHasAuthor,
        }));
      })`,
    ]);
    const step1 = JSON.parse(JSON.parse(reportRaw));
    await pw(['screenshot', '--filename=/tmp/e2e-picker-hover.png']);

    // Test search isolation ('f' hotkey), auto-switch to FFZ for 'KEKW', snap-back on clear, Emoji shard load, insert, and GIFs pill
    const step2Raw = await pw([
      '--raw',
      'eval',
      `new Promise(async (resolve) => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const shadow = document.getElementById('stv-safari-ui').shadowRoot;
        const searchInput = shadow.querySelector('.stv-search-input');

        // Type 'f' to confirm Twitch player hotkey does not fire
        searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, composed: true }));
        const hotkeysAfterF = window.__e2e.hotkeyCount;

        // Filter for KEKW -> debounces 120ms and auto-switches to FFZ
        searchInput.value = 'KEKW';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(180);
        const activeAfterSearch = shadow.querySelector('.stv-provider-tab[data-selected="true"]')?.getAttribute('data-provider');
        const visibleTabsDuringSearch = [...shadow.querySelectorAll('.stv-provider-tab')].map(b => b.getAttribute('data-provider'));

        // Clear search -> restores 7TV tab
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(80);
        const activeAfterClear = shadow.querySelector('.stv-provider-tab[data-selected="true"]')?.getAttribute('data-provider');

        // Click Prayge -> inserts into draft
        const praygeCell = [...shadow.querySelectorAll('.stv-cell')].find(c => c.getAttribute('aria-label') === 'Prayge');
        praygeCell.click();
        await wait(120);
        const draftAfterClick = document.getElementById('draft-input').value;

        // Switch to Emoji tab -> real shard-0.svg loads data:image/svg+xml
        shadow.querySelector('.stv-provider-tab[data-provider="EMOJI"]').click();
        await wait(250);
        const emojiImgSrc = shadow.querySelector('.stv-cell img')?.getAttribute('src') || '';

        // Click GIFs pill -> closes menu, calls closeBitsCard + clearMenus + showEmotePicker('GIFS')
        shadow.querySelector('.stv-gifs-pill').click();
        await wait(120);
        const menuOpenAfterGifs = !!shadow.querySelector('.stv-menu');

        // Click native GIF report button -> still works!
        document.getElementById('gif-report-btn').click();

        // Hover Prayge in chat -> detailed tooltip (abbreviation, aka, author, provider, overlay)
        const chatPrayge = document.querySelector('#msg-7tv .stv-emote');
        chatPrayge.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        await wait(140);
        const chatTipText = shadow.querySelector('[role="tooltip"]')?.textContent?.replace(/\\s+/g, ' ').trim() || '';

        resolve(JSON.stringify({
          hotkeysAfterF,
          activeAfterSearch,
          visibleTabsDuringSearch,
          activeAfterClear,
          draftAfterClick,
          emojiUsesDataUrl: emojiImgSrc.startsWith('data:image/svg+xml'),
          menuOpenAfterGifs,
          openedPickerSection: window.__e2e.openedPickerSection,
          closeBitsCalled: window.__e2e.closeBitsCalled,
          gifReportClicks: window.__e2e.gifReportClicks,
          chatTipText,
        }));
      })`,
    ]);
    const step2 = JSON.parse(JSON.parse(step2Raw));
    await pw(['screenshot', '--filename=/tmp/e2e-chat-hover.png']);

    console.log('WebKit E2E Step 1:', step1);
    console.log('WebKit E2E Step 2:', step2);

    const failures = [];
    if (!step1.ourBtnMounted) failures.push('picker button not mounted');
    if (!step1.nativeHidden) failures.push('native button not hidden');
    if (!step1.msg7tvDecorated) failures.push('7TV chat emote not decorated');
    if (!step1.zwStacked) failures.push('zero-width emote not stacked');
    if (step1.ffzBttvCount !== 2) failures.push(`expected 2 FFZ/BTTV emotes, got ${step1.ffzBttvCount}`);
    if (!step1.emojiWrapped) failures.push('unicode emoji not wrapped for tooltip');
    if (!step1.gifIdentical) failures.push('Giphy GIF row was mutated');
    if (step1.tabs.join(',') !== '7TV,FFZ,BTTV,TWITCH,EMOJI') failures.push(`unexpected tabs: ${step1.tabs}`);
    if (!step1.hasGifsPill) failures.push('GIFs pill missing');
    if (step1.hasNativeMenuToggle) failures.push('excluded Native Emote Menu toggle appeared');
    if (step1.pickerTipText !== 'Prayge' || step1.pickerTipHasAuthor) failures.push(`picker tooltip wrong: "${step1.pickerTipText}"`);
    if (step2.hotkeysAfterF !== 0) failures.push(`Twitch hotkey leaked: ${step2.hotkeysAfterF}`);
    if (step2.activeAfterSearch !== 'FFZ') failures.push(`search did not auto-switch to FFZ: ${step2.activeAfterSearch}`);
    if (step2.visibleTabsDuringSearch.join(',') !== 'FFZ') failures.push(`empty tabs not hidden: ${step2.visibleTabsDuringSearch}`);
    if (step2.activeAfterClear !== '7TV') failures.push(`tab did not snap back to 7TV: ${step2.activeAfterClear}`);
    if (step2.draftAfterClick !== 'Prayge ') failures.push(`draft mismatch: "${step2.draftAfterClick}"`);
    if (!step2.emojiUsesDataUrl) failures.push('Emoji shard did not render SVG data URL');
    if (step2.menuOpenAfterGifs) failures.push('menu did not close on GIFs pill click');
    if (step2.openedPickerSection !== 'GIFS') failures.push(`showEmotePicker not called with GIFS: ${step2.openedPickerSection}`);
    if (step2.closeBitsCalled < 1) failures.push('closeBitsCard not called');
    if (step2.gifReportClicks !== 1) failures.push('native GIF report button click did not fire');
    for (const expected of ['Prayge', 'SadgePray', '7tvArtist', '7TV', 'RainTime']) {
      if (!step2.chatTipText.includes(expected)) {
        failures.push(`chat tooltip missing "${expected}": "${step2.chatTipText}"`);
      }
    }

    if (failures.length > 0) {
      console.error('WebKit E2E FAILED:', failures);
      process.exitCode = 1;
    } else {
      console.log('WebKit E2E PASSED all assertions!');
    }
  } finally {
    try {
      await pw(['close']);
    } catch {}
    server.close();
  }
});
