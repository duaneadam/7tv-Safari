import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChatDecorator } from '../../src/content/dom/chat-decorator';
import { createDomWatcher } from '../../src/content/dom/dom-watcher';
import { createAppStore } from '../../src/content/store';
import type { Emote, EmoteSet } from '../../src/domain/emote';

function makeRasterEmote(
  provider: '7TV' | 'FFZ' | 'BTTV',
  id: string,
  name: string,
  opts: {
    originalName?: string | null;
    zeroWidth?: boolean;
    width?: number | null;
    height?: number | null;
  } = {},
): Emote {
  const host =
    provider === '7TV'
      ? 'https://cdn.7tv.app/emote'
      : provider === 'FFZ'
        ? 'https://cdn.frankerfacez.com/emote'
        : 'https://cdn.betterttv.net/emote';
  return {
    key: `${provider}:${id}`,
    id,
    provider,
    name,
    originalName: opts.originalName ?? null,
    author: { displayName: 'Creator', color: 'rgba(41, 182, 246, 1)' },
    zeroWidth: opts.zeroWidth ?? false,
    insertText: name,
    image: {
      kind: 'raster',
      width: opts.width === undefined ? 32 : opts.width,
      height: opts.height === undefined ? 32 : opts.height,
      sources: [
        { scale: 1, url: `${host}/${id}/1x.webp` },
        { scale: 2, url: `${host}/${id}/2x.webp` },
      ],
    },
  };
}

function makeEmoji(glyph: string, char: string, name: string): Emote {
  return {
    key: `EMOJI:${glyph}`,
    id: glyph,
    provider: 'EMOJI',
    name,
    originalName: null,
    author: null,
    zeroWidth: false,
    insertText: char,
    image: { kind: 'sprite', glyph, shard: 0 },
  };
}

function createChatLine(bodyHtml: string): HTMLElement {
  const line = document.createElement('div');
  line.className = 'chat-line__message';
  const body = document.createElement('span');
  body.setAttribute('data-a-target', 'chat-line-message-body');
  body.innerHTML = bodyHtml;
  line.appendChild(body);
  return line;
}

async function flushMutations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('chat-decorator', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps Twitch GIF messages (<picture>, Report GIF button, GIF titled "lmao") byte-identical', async () => {
    const store = createAppStore();
    const lmaoEmote = makeRasterEmote('7TV', 'lmao-id', 'lmao');
    const set: EmoteSet = {
      id: '7tv:ch',
      provider: '7TV',
      scope: 'CHANNEL',
      name: 'Channel',
      iconUrl: null,
      emotes: [lmaoEmote],
    };
    store.dispatch({ type: 'channel-changed', ref: { id: '1', login: 'ch', displayName: 'Ch' } });
    store.dispatch({
      type: 'channel-slot',
      channelId: '1',
      provider: '7TV',
      slot: { status: 'ready', sets: [set] },
    });

    const container = document.createElement('div');
    container.className = 'chat-scrollable-area__message-container';
    const gifLine = createChatLine(
      '<div class="gif-fragment"><picture><img src="https://media1.giphy.com/media/abc/giphy.gif" alt="lmao"></picture><span class="gif-title">lmao</span><button type="button">Report GIF</button></div>',
    );
    container.appendChild(gifLine);
    document.body.appendChild(container);

    const beforeHtml = gifLine.outerHTML;
    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );

    await flushMutations();
    expect(gifLine.outerHTML).toBe(beforeHtml);

    // Dynamically appended GIF line must also remain byte-identical
    const dynamicGifLine = createChatLine(
      '<div class="gif-fragment"><picture><img src="https://media2.giphy.com/media/xyz/giphy.gif" alt="lmao"></picture><span>lmao</span><button type="button">Report GIF</button></div>',
    );
    const dynamicBefore = dynamicGifLine.outerHTML;
    container.appendChild(dynamicGifLine);
    await flushMutations();

    expect(dynamicGifLine.outerHTML).toBe(dynamicBefore);
    decorator.destroy();
  });

  it('decorates 7TV/FFZ/BTTV emotes, zero-width overlays, and emoji spans with metadata', () => {
    const store = createAppStore();
    const kekw = makeRasterEmote('7TV', 'e1', 'KEKW', { width: 28, height: 28 });
    const santaHat = makeRasterEmote('BTTV', 'b1', 'SantaHat', {
      zeroWidth: true,
      width: 28,
      height: 28,
    });
    const ffzPog = makeRasterEmote('FFZ', 'f1', 'Pog', { width: 32, height: 32 });
    const grin = makeEmoji('1f600', '😀', 'grinning-face');

    store.dispatch({ type: 'channel-changed', ref: { id: '42', login: 'x', displayName: 'X' } });
    store.dispatch({
      type: 'channel-slot',
      channelId: '42',
      provider: '7TV',
      slot: {
        status: 'ready',
        sets: [
          { id: '7tv:c', provider: '7TV', scope: 'CHANNEL', name: 'C', iconUrl: null, emotes: [kekw] },
        ],
      },
    });
    store.dispatch({
      type: 'global-slot',
      provider: 'FFZ',
      slot: {
        status: 'ready',
        sets: [
          { id: 'ffz:g', provider: 'FFZ', scope: 'GLOBAL', name: 'G', iconUrl: null, emotes: [ffzPog] },
        ],
      },
    });
    store.dispatch({
      type: 'global-slot',
      provider: 'BTTV',
      slot: {
        status: 'ready',
        sets: [
          {
            id: 'bttv:g',
            provider: 'BTTV',
            scope: 'GLOBAL',
            name: 'BG',
            iconUrl: null,
            emotes: [santaHat],
          },
        ],
      },
    });
    store.dispatch({
      type: 'emoji-ready',
      sets: [
        {
          id: 'emoji:smileys',
          provider: 'EMOJI',
          scope: 'GLOBAL',
          name: 'Smileys & Emotion',
          iconUrl: null,
          emotes: [grin],
        },
      ],
    });

    const container = document.createElement('div');
    const line = createChatLine(
      '<span class="text-fragment" data-a-target="chat-message-text">hi KEKW SantaHat Pog 😀!</span>',
    );
    container.appendChild(line);
    document.body.appendChild(container);

    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );

    const host = line.querySelector('span.text-fragment')!;
    const emotes = host.querySelectorAll('.stv-emote');
    expect(emotes).toHaveLength(2);

    const firstEmote = emotes[0]!;
    expect(firstEmote.getAttribute('data-stv-owned')).toBe('1');
    const baseImg = firstEmote.querySelector<HTMLImageElement>('img.stv-emote-img')!;
    const zwImg = firstEmote.querySelector<HTMLImageElement>('img.stv-emote-zw')!;
    expect(baseImg.alt).toBe('KEKW');
    expect(baseImg.width).toBe(28);
    expect(baseImg.height).toBe(28);
    expect(baseImg.srcset).toContain('1x,');
    expect(zwImg.alt).toBe(' SantaHat');

    const firstMeta = decorator.getMeta(firstEmote);
    expect(firstMeta).toBeDefined();
    expect(firstMeta?.emote.name).toBe('KEKW');
    expect(firstMeta?.scope).toBe('CHANNEL');
    expect(firstMeta?.overlays.map((o) => o.name)).toEqual(['SantaHat']);

    const secondMeta = decorator.getMeta(emotes[1]!);
    expect(secondMeta?.emote.provider).toBe('FFZ');
    expect(secondMeta?.scope).toBe('GLOBAL');

    const emojiSpan = host.querySelector('.stv-emoji')!;
    expect(emojiSpan.getAttribute('data-stv-owned')).toBe('1');
    expect(emojiSpan.textContent).toBe('😀');
    expect(decorator.getMeta(emojiSpan)?.emote.provider).toBe('EMOJI');

    decorator.destroy();
    expect(host.textContent).toBe('hi KEKW SantaHat Pog 😀!');
    expect(host.children).toHaveLength(0);
  });

  it('does not revert to stale remembered text when React overwrites host.textContent', async () => {
    const store = createAppStore();
    const kekw = makeRasterEmote('7TV', 'e1', 'KEKW');
    const pog = makeRasterEmote('7TV', 'e2', 'Pog');
    store.dispatch({
      type: 'global-slot',
      provider: '7TV',
      slot: {
        status: 'ready',
        sets: [
          {
            id: '7tv:g',
            provider: '7TV',
            scope: 'GLOBAL',
            name: 'Global',
            iconUrl: null,
            emotes: [kekw, pog],
          },
        ],
      },
    });

    const container = document.createElement('div');
    const line = createChatLine(
      '<span class="text-fragment" data-a-target="chat-message-text">KEKW</span>',
    );
    container.appendChild(line);
    document.body.appendChild(container);

    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );
    const host = line.querySelector('span.text-fragment')!;
    expect(host.querySelector('img')?.alt).toBe('KEKW');

    // Simulate React overwriting textContent with plain text
    host.textContent = 'React updated plain text';
    await flushMutations();

    expect(host.textContent).toBe('React updated plain text');
    expect(host.querySelectorAll('.stv-emote')).toHaveLength(0);

    // Now simulate catalog update + redecorateAll — must NOT revert to 'KEKW'
    store.dispatch({
      type: 'global-slot',
      provider: 'BTTV',
      slot: { status: 'ready', sets: [] },
    });
    decorator.redecorateAll();
    expect(host.textContent).toBe('React updated plain text');

    // Simulate React updating textContent to a different emote
    host.textContent = 'hello Pog';
    await flushMutations();
    expect(host.querySelector('img')?.alt).toBe('Pog');

    // destroy restores the latest React text ('hello Pog'), not stale 'KEKW'
    decorator.destroy();
    expect(host.textContent).toBe('hello Pog');
  });

  it('observes characterData edits on plain text fragments', async () => {
    const store = createAppStore();
    const kekw = makeRasterEmote('7TV', 'e1', 'KEKW');
    store.dispatch({
      type: 'global-slot',
      provider: '7TV',
      slot: {
        status: 'ready',
        sets: [
          {
            id: '7tv:g',
            provider: '7TV',
            scope: 'GLOBAL',
            name: 'Global',
            iconUrl: null,
            emotes: [kekw],
          },
        ],
      },
    });

    const container = document.createElement('div');
    const line = createChatLine(
      '<span class="text-fragment" data-a-target="chat-message-text">plain message</span>',
    );
    container.appendChild(line);
    document.body.appendChild(container);

    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );
    const host = line.querySelector('span.text-fragment')!;
    expect(host.querySelectorAll('.stv-emote')).toHaveLength(0);

    // Mutate existing Text node in place (characterData)
    host.firstChild!.nodeValue = 'now KEKW';
    await flushMutations();

    expect(host.querySelector('img')?.alt).toBe('KEKW');
    decorator.destroy();
  });

  it('skips censored/flagged fragments with non-owned child spans', () => {
    const store = createAppStore();
    const kekw = makeRasterEmote('7TV', 'e1', 'KEKW');
    store.dispatch({
      type: 'global-slot',
      provider: '7TV',
      slot: {
        status: 'ready',
        sets: [
          {
            id: '7tv:g',
            provider: '7TV',
            scope: 'GLOBAL',
            name: 'Global',
            iconUrl: null,
            emotes: [kekw],
          },
        ],
      },
    });

    const container = document.createElement('div');
    const line = createChatLine(
      '<span class="text-fragment" data-a-target="chat-message-text"><span class="censored-token">KEKW</span></span>',
    );
    container.appendChild(line);
    document.body.appendChild(container);

    const beforeHtml = line.outerHTML;
    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );

    expect(line.outerHTML).toBe(beforeHtml);
    decorator.destroy();
  });

  it('produces zero observer feedback loops during decoration', async () => {
    const store = createAppStore();
    const kekw = makeRasterEmote('7TV', 'e1', 'KEKW');
    store.dispatch({
      type: 'global-slot',
      provider: '7TV',
      slot: {
        status: 'ready',
        sets: [
          {
            id: '7tv:g',
            provider: '7TV',
            scope: 'GLOBAL',
            name: 'Global',
            iconUrl: null,
            emotes: [kekw],
          },
        ],
      },
    });

    const container = document.createElement('div');
    const line = createChatLine(
      '<span class="text-fragment" data-a-target="chat-message-text">KEKW</span>',
    );
    container.appendChild(line);
    document.body.appendChild(container);

    const onRevalidate = vi.fn();
    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
      onRevalidate,
    );

    await flushMutations();
    // Initial decoration writes must be discarded via takeRecords() — zero callback invocations
    expect(onRevalidate).not.toHaveBeenCalled();

    // External message addition invokes observer once, not twice
    const secondLine = createChatLine(
      '<span class="text-fragment" data-a-target="chat-message-text">KEKW</span>',
    );
    container.appendChild(secondLine);
    await flushMutations();
    await flushMutations();

    expect(onRevalidate).toHaveBeenCalledTimes(1);
    decorator.destroy();
  });

  it('heals automatically when chat container remounts via createDomWatcher', async () => {
    const controller = new AbortController();
    const ready: Element[] = [];
    const gone: Element[] = [];

    const firstContainer = document.createElement('div');
    firstContainer.className = 'chat-scrollable-area__message-container';
    document.body.appendChild(firstContainer);

    const watcher = createDomWatcher(controller.signal, {
      chatContainer: {
        onReady: (el) => ready.push(el),
        onGone: (el) => gone.push(el),
      },
    });

    expect(ready).toEqual([firstContainer]);
    expect(gone).toEqual([]);

    // Same-channel remount of chat container
    firstContainer.remove();
    const secondContainer = document.createElement('div');
    secondContainer.className = 'chat-scrollable-area__message-container';
    document.body.appendChild(secondContainer);

    watcher.scanNow();
    expect(gone).toEqual([firstContainer]);
    expect(ready).toEqual([firstContainer, secondContainer]);

    controller.abort();
    expect(gone).toEqual([firstContainer, secondContainer]);
  });
});
