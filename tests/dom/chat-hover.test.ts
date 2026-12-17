import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChatDecorator } from '../../src/content/dom/chat-decorator';
import { attachChatHover, type TooltipSink } from '../../src/content/dom/chat-hover';
import { createAppStore } from '../../src/content/store';
import { normalizeTwitchSets } from '../../src/content/twitch-emotes';
import type { Emote } from '../../src/domain/emote';
import type { DetailedTooltipContent, TooltipContent } from '../../src/domain/tooltip';

function createMockTooltipSink() {
  const events: Array<{ type: string; anchor?: Element; content?: TooltipContent }> = [];
  const sink: TooltipSink = {
    enter: vi.fn((anchor: Element, content: TooltipContent) => {
      events.push({ type: 'enter', anchor, content });
    }),
    leave: vi.fn((anchor: Element) => {
      events.push({ type: 'leave', anchor });
    }),
    hide: vi.fn(() => {
      events.push({ type: 'hide' });
    }),
    revalidate: vi.fn(() => {
      events.push({ type: 'revalidate' });
    }),
  };
  return { sink, events };
}

function make7tvEmote(
  id: string,
  name: string,
  opts: { originalName?: string | null; zeroWidth?: boolean } = {},
): Emote {
  return {
    key: `7TV:${id}`,
    id,
    provider: '7TV',
    name,
    originalName: opts.originalName ?? null,
    author: { displayName: 'PixelCraft', color: 'rgba(41, 182, 246, 1)' },
    zeroWidth: opts.zeroWidth ?? false,
    insertText: name,
    image: {
      kind: 'raster',
      width: 32,
      height: 32,
      sources: [{ scale: 1, url: `https://cdn.7tv.app/emote/${id}/1x.webp` }],
    },
  };
}

describe('chat-hover', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-stv-tooltip');
  });

  it('shows detailed tooltip with abbreviation, aka, author, provider, and overlays for owned emotes', () => {
    const store = createAppStore();
    const aliased = make7tvEmote('e1', 'myKEK', { originalName: 'KEKW' });
    const hat = make7tvEmote('e2', 'PartyHat', { zeroWidth: true });

    store.dispatch({ type: 'channel-changed', ref: { id: '7', login: 'ch', displayName: 'Ch' } });
    store.dispatch({
      type: 'channel-slot',
      channelId: '7',
      provider: '7TV',
      slot: {
        status: 'ready',
        sets: [
          {
            id: '7tv:c',
            provider: '7TV',
            scope: 'CHANNEL',
            name: 'Channel',
            iconUrl: null,
            emotes: [aliased, hat],
          },
        ],
      },
    });

    const container = document.createElement('div');
    const line = document.createElement('div');
    line.innerHTML =
      '<span data-a-target="chat-line-message-body"><span class="text-fragment" data-a-target="chat-message-text">myKEK PartyHat</span></span>';
    container.appendChild(line);
    document.body.appendChild(container);

    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );

    const controller = new AbortController();
    const { sink } = createMockTooltipSink();
    attachChatHover(container, {
      getCatalog: () => store.catalog.value,
      getEmoteMeta: decorator.getMeta,
      tooltip: sink,
      signal: controller.signal,
    });

    const parentListener = vi.fn();
    document.body.addEventListener('pointerover', parentListener);

    const img = container.querySelector<HTMLImageElement>('.stv-emote img.stv-emote-img')!;
    const span = container.querySelector('.stv-emote')!;
    img.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));

    // Does not stop propagation so Twitch hover-to-pause continues to work
    expect(parentListener).toHaveBeenCalledTimes(1);
    expect(document.documentElement.getAttribute('data-stv-tooltip')).toBe('1');
    expect(sink.enter).toHaveBeenCalledTimes(1);

    const [, content] = (sink.enter as ReturnType<typeof vi.fn>).mock.calls[0] as [
      Element,
      DetailedTooltipContent,
    ];
    expect(content.kind).toBe('detailed');
    expect(content.label).toBe('myKEK');
    expect(content.aka).toBe('KEKW');
    expect(content.author?.displayName).toBe('PixelCraft');
    expect(content.provider).toBe('7TV');
    expect(content.scope).toBe('CHANNEL');
    expect(content.overlays.map((o) => o.label)).toEqual(['PartyHat']);

    // Moving from img to parent span inside the same .stv-emote must NOT leave
    img.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: span }));
    expect(sink.leave).not.toHaveBeenCalled();

    // Leaving the emote span clears data-stv-tooltip
    span.dispatchEvent(
      new PointerEvent('pointerout', { bubbles: true, relatedTarget: container }),
    );
    expect(sink.leave).toHaveBeenCalledWith(span);
    expect(document.documentElement.hasAttribute('data-stv-tooltip')).toBe(false);

    document.body.removeEventListener('pointerover', parentListener);
    controller.abort();
    decorator.destroy();
  });

  it('resolves native Twitch emote ID from jtvnw URL, shows author when owned, and omits author when unowned', () => {
    const store = createAppStore();
    store.dispatch({ type: 'channel-changed', ref: { id: '99', login: 'streamer', displayName: 'Streamer' } });
    store.dispatch({
      type: 'twitch-sets',
      channelId: '99',
      sets: normalizeTwitchSets([
        {
          id: 'set-1',
          owner: {
            id: '99',
            displayName: 'Streamer',
            avatarUrl: 'https://static-cdn.jtvnw.net/jtv_user_pictures/avatar.png',
          },
          emotes: [{ id: 'emotesv2_abc123', token: 'streamerWave' }],
        },
      ]),
    });

    const container = document.createElement('div');
    const ownedImg = document.createElement('img');
    ownedImg.className = 'chat-line__message--emote';
    ownedImg.alt = 'streamerWave';
    ownedImg.src =
      'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_abc123/default/dark/1.0';

    const unownedImg = document.createElement('img');
    unownedImg.className = 'chat-line__message--emote';
    unownedImg.alt = 'otherSubEmote';
    unownedImg.src =
      'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_other999/default/dark/1.0';

    container.append(ownedImg, unownedImg);
    document.body.appendChild(container);

    const controller = new AbortController();
    const { sink } = createMockTooltipSink();
    attachChatHover(container, {
      getCatalog: () => store.catalog.value,
      getEmoteMeta: () => undefined,
      tooltip: sink,
      signal: controller.signal,
    });

    ownedImg.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const [, ownedContent] = (sink.enter as ReturnType<typeof vi.fn>).mock.calls[0] as [
      Element,
      DetailedTooltipContent,
    ];
    expect(ownedContent.provider).toBe('TWITCH');
    expect(ownedContent.label).toBe('streamerWave');
    expect(ownedContent.author?.displayName).toBe('Streamer');
    expect(ownedContent.scope).toBe('CHANNEL');

    // Move directly to unowned sub emote
    unownedImg.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const [, unownedContent] = (sink.enter as ReturnType<typeof vi.fn>).mock.calls[1] as [
      Element,
      DetailedTooltipContent,
    ];
    expect(unownedContent.provider).toBe('TWITCH');
    expect(unownedContent.label).toBe('otherSubEmote');
    expect(unownedContent.author).toBeNull();

    // Stale leave on ownedImg must NOT clear data-stv-tooltip while unownedImg is active
    ownedImg.dispatchEvent(
      new PointerEvent('pointerout', { bubbles: true, relatedTarget: container }),
    );
    expect(document.documentElement.getAttribute('data-stv-tooltip')).toBe('1');

    controller.abort();
    expect(document.documentElement.hasAttribute('data-stv-tooltip')).toBe(false);
  });

  it('never triggers emote tooltip for Giphy GIF images or cheer images', () => {
    const store = createAppStore();
    const container = document.createElement('div');

    const giphyImg = document.createElement('img');
    giphyImg.src = 'https://media1.giphy.com/media/12345/giphy.gif';
    giphyImg.alt = 'lmao';

    const spoofedClassGiphy = document.createElement('img');
    spoofedClassGiphy.className = 'chat-line__message--emote';
    spoofedClassGiphy.src = 'https://media2.giphy.com/media/999/giphy.gif';
    spoofedClassGiphy.alt = 'lmao';

    const cheerImg = document.createElement('img');
    cheerImg.className = 'chat-line__message--emote';
    cheerImg.src = 'https://d3aqoihi2n8ty8.cloudfront.net/actions/cheer/dark/animated/100/1.gif';
    cheerImg.alt = 'Cheer100';

    container.append(giphyImg, spoofedClassGiphy, cheerImg);
    document.body.appendChild(container);

    const controller = new AbortController();
    const { sink } = createMockTooltipSink();
    attachChatHover(container, {
      getCatalog: () => store.catalog.value,
      getEmoteMeta: () => undefined,
      tooltip: sink,
      signal: controller.signal,
    });

    giphyImg.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    spoofedClassGiphy.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    cheerImg.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));

    expect(sink.enter).not.toHaveBeenCalled();
    expect(document.documentElement.hasAttribute('data-stv-tooltip')).toBe(false);
    controller.abort();
  });

  it('revalidates active tooltip at most once per animation frame on chat scroll', () => {
    const store = createAppStore();
    const emote = make7tvEmote('e1', 'KEKW');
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
            emotes: [emote],
          },
        ],
      },
    });

    const container = document.createElement('div');
    container.innerHTML =
      '<div><span data-a-target="chat-line-message-body"><span class="text-fragment" data-a-target="chat-message-text">KEKW</span></span></div>';
    document.body.appendChild(container);

    const decorator = createChatDecorator(
      container,
      () => store.catalog.value,
      () => store.catalogVersion.value,
    );

    const rafQueue: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });

    const controller = new AbortController();
    const { sink } = createMockTooltipSink();
    attachChatHover(container, {
      getCatalog: () => store.catalog.value,
      getEmoteMeta: decorator.getMeta,
      tooltip: sink,
      signal: controller.signal,
    });

    const span = container.querySelector('.stv-emote')!;
    span.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));

    // Multiple scroll events within a single frame coalesce into one revalidate call
    container.dispatchEvent(new Event('scroll'));
    container.dispatchEvent(new Event('scroll'));
    container.dispatchEvent(new Event('scroll'));

    expect(rafQueue).toHaveLength(1);
    rafQueue[0]!(16);
    expect(sink.revalidate).toHaveBeenCalledTimes(1);

    rafSpy.mockRestore();
    controller.abort();
    decorator.destroy();
  });
});
