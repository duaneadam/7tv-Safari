import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import type { Emote } from '@/domain/emote';
import { compactTooltip, detailedTooltip } from '@/domain/tooltip';
import CompactTooltip from '@/ui/tooltip/CompactTooltip.vue';
import DetailedTooltip from '@/ui/tooltip/DetailedTooltip.vue';
import TooltipHost from '@/ui/tooltip/TooltipHost.vue';
import { createTooltipController } from '@/ui/tooltip/controller';
import { computeMenuPosition, computeTooltipPosition } from '@/ui/tooltip/place';

function makeRasterEmote(overrides: Partial<Emote> = {}): Emote {
  return {
    key: '7TV:emote-1',
    id: 'emote-1',
    provider: '7TV',
    name: 'Prayge',
    originalName: 'PraygeOriginal',
    author: { displayName: 'CreatorX', color: 'rgba(41, 182, 246, 1)' },
    zeroWidth: false,
    insertText: 'Prayge',
    image: {
      kind: 'raster',
      width: 32,
      height: 32,
      sources: [
        { scale: 1, url: 'https://cdn.7tv.app/emote/emote-1/1x.webp' },
        { scale: 2, url: 'https://cdn.7tv.app/emote/emote-1/2x.webp' },
        { scale: 4, url: 'https://cdn.7tv.app/emote/emote-1/4x.webp' },
      ],
    },
    ...overrides,
  };
}

function makeEmojiEmote(): Emote {
  return {
    key: 'EMOJI:1f600',
    id: '1f600',
    provider: 'EMOJI',
    name: 'grinning-face',
    originalName: null,
    author: null,
    zeroWidth: false,
    insertText: '😀',
    image: {
      kind: 'sprite',
      glyph: '1f600',
      shard: 0,
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('place.ts geometry helpers', () => {
  it('centers tooltip above anchor when there is room', () => {
    const pos = computeTooltipPosition(
      { left: 200, top: 200, right: 240, bottom: 240, width: 40, height: 40 },
      { width: 100, height: 30 },
      { width: 800, height: 600 },
    );

    expect(pos).toEqual({
      x: 170,
      y: 164,
      placement: 'top',
    });
  });

  it('flips tooltip below anchor when tight at top', () => {
    const pos = computeTooltipPosition(
      { left: 200, top: 10, right: 240, bottom: 40, width: 40, height: 30 },
      { width: 100, height: 60 },
      { width: 800, height: 600 },
    );

    expect(pos.placement).toBe('bottom');
    expect(pos.y).toBe(46);
    expect(pos.x).toBe(170);
  });

  it('clamps tooltip horizontally and vertically within viewport margin', () => {
    const leftEdge = computeTooltipPosition(
      { left: 2, top: 100, right: 22, bottom: 120, width: 20, height: 20 },
      { width: 120, height: 40 },
      { width: 400, height: 300 },
      8,
      6,
    );
    expect(leftEdge.x).toBe(8);

    const rightEdge = computeTooltipPosition(
      { left: 375, top: 100, right: 395, bottom: 120, width: 20, height: 20 },
      { width: 120, height: 40 },
      { width: 400, height: 300 },
      8,
      6,
    );
    expect(rightEdge.x).toBe(272);
  });

  it('aligns menu bottom-right above anchor and clamps inside viewport', () => {
    const normal = computeMenuPosition(
      { left: 700, top: 550, right: 740, bottom: 580, width: 40, height: 30 },
      { width: 336, height: 400 },
      { width: 800, height: 600 },
    );
    expect(normal).toEqual({ x: 404, y: 144 });

    const clamped = computeMenuPosition(
      { left: 10, top: 550, right: 40, bottom: 580, width: 30, height: 30 },
      { width: 336, height: 400 },
      { width: 800, height: 600 },
    );
    expect(clamped.x).toBe(8);
    expect(clamped.y).toBe(144);
  });
});

describe('tooltip controller', () => {
  it('ignores stale leave calls from a previous anchor', () => {
    const controller = createTooltipController();
    const anchorA = document.createElement('button');
    const anchorB = document.createElement('button');
    document.body.append(anchorA, anchorB);

    const emoteA = makeRasterEmote({ name: 'FirstEmote' });
    const emoteB = makeRasterEmote({ name: 'SecondEmote' });

    controller.enter(anchorA, compactTooltip(emoteA));
    expect(controller.state.value.phase).toBe('visible');

    controller.enter(anchorB, compactTooltip(emoteB));
    controller.leave(anchorA);

    expect(controller.state.value.phase).toBe('visible');
    if (controller.state.value.phase === 'visible') {
      expect(controller.state.value.anchor).toBe(anchorB);
      expect(controller.state.value.content.label).toBe('SecondEmote');
    }

    controller.leave(anchorB);
    expect(controller.state.value.phase).toBe('hidden');
  });

  it('hides on revalidate when anchor disconnects or scrolls away from pointer', () => {
    const controller = createTooltipController();
    const anchor = document.createElement('span');
    document.body.append(anchor);

    let currentRect = { left: 100, top: 100, right: 132, bottom: 132, width: 32, height: 32 };
    anchor.getBoundingClientRect = () => currentRect as DOMRect;

    controller.setPointer(110, 110);
    controller.enter(anchor, compactTooltip(makeRasterEmote()));
    expect(controller.state.value.phase).toBe('visible');

    // Anchor moved slightly, still under pointer -> remains visible and refreshes state object
    const beforeState = controller.state.value;
    currentRect = { left: 102, top: 102, right: 134, bottom: 134, width: 32, height: 32 };
    controller.revalidate();
    expect(controller.state.value.phase).toBe('visible');
    expect(controller.state.value).not.toBe(beforeState);

    // Anchor scrolled away from pointer -> hides
    currentRect = { left: 100, top: 20, right: 132, bottom: 52, width: 32, height: 32 };
    controller.revalidate();
    expect(controller.state.value.phase).toBe('hidden');

    // Re-enter and disconnect anchor -> hides
    currentRect = { left: 100, top: 100, right: 132, bottom: 132, width: 32, height: 32 };
    controller.enter(anchor, compactTooltip(makeRasterEmote()));
    anchor.remove();
    controller.revalidate();
    expect(controller.state.value.phase).toBe('hidden');
  });
});

describe('CompactTooltip.vue', () => {
  it('renders ONLY the abbreviation and never author, provider, or preview image', () => {
    const emote = makeRasterEmote({
      name: 'Prayge',
      originalName: 'PraygeOriginal',
      author: { displayName: 'CreatorX', color: '#29b6f6' },
    });

    const wrapper = mount(CompactTooltip, {
      props: {
        content: compactTooltip(emote),
      },
    });

    expect(wrapper.text().trim()).toBe('Prayge');
    expect(wrapper.text()).not.toContain('CreatorX');
    expect(wrapper.text()).not.toContain('7TV');
    expect(wrapper.text()).not.toContain('PraygeOriginal');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('svg').exists()).toBe(false);
  });
});

describe('DetailedTooltip.vue', () => {
  it('renders preview with 90ms upgrade, abbreviation, aka, colored author, provider, scope, and overlays', async () => {
    vi.useFakeTimers();

    const baseEmote = makeRasterEmote();
    const overlayEmote = makeRasterEmote({
      key: '7TV:hat-1',
      id: 'hat-1',
      name: 'SantaHat',
      originalName: null,
      zeroWidth: true,
      image: {
        kind: 'raster',
        width: 32,
        height: 32,
        sources: [{ scale: 1, url: 'https://cdn.7tv.app/emote/hat-1/1x.webp' }],
      },
    });

    const content = detailedTooltip(baseEmote, [overlayEmote], 'GLOBAL');
    const wrapper = mount(DetailedTooltip, {
      props: {
        content,
        getEmojiDataUrl: () => null,
        requestEmojiShard: () => undefined,
      },
    });

    const previewImg = wrapper.find('.stv-tooltip-preview img');
    expect(previewImg.exists()).toBe(true);
    expect(previewImg.attributes('src')).toBe('https://cdn.7tv.app/emote/emote-1/1x.webp');

    // Upgrades to 4x after 90ms dwell timer
    vi.advanceTimersByTime(90);
    await nextTick();
    expect(wrapper.find('.stv-tooltip-preview img').attributes('src')).toBe(
      'https://cdn.7tv.app/emote/emote-1/4x.webp',
    );

    // 3x intrinsic (32 * 3 = 96px)
    expect(wrapper.find('.stv-tooltip-preview').attributes('style')).toContain('width: 96px');
    expect(wrapper.find('.stv-tooltip-preview').attributes('style')).toContain('height: 96px');

    expect(wrapper.find('.stv-tooltip-title').text()).toBe('Prayge');
    expect(wrapper.find('.stv-tooltip-provider-label').text()).toBe('7TV');
    expect(wrapper.find('.stv-tooltip-provider svg').exists()).toBe(true);
    expect(wrapper.find('.stv-tooltip-aka').text()).toBe('aka PraygeOriginal');
    expect(wrapper.find('.stv-tooltip-author').text()).toBe('by CreatorX');
    expect(wrapper.find('.stv-tooltip-author-name').attributes('style')).toContain(
      'rgba(41, 182, 246, 1)',
    );
    expect(wrapper.find('.stv-tooltip-scope').text()).toBe('Global Emote');
    expect(wrapper.find('.stv-tooltip-scope').classes()).toContain('stv-tooltip-scope--global');

    const overlays = wrapper.findAll('.stv-tooltip-overlay-item');
    expect(overlays).toHaveLength(1);
    expect(overlays[0]?.text()).toContain('SantaHat');
    expect(overlays[0]?.find('img').attributes('src')).toBe(
      'https://cdn.7tv.app/emote/hat-1/1x.webp',
    );
  });

  it('requests emoji shard and renders 64x64 preview for sprite emoji', () => {
    const requestEmojiShard = vi.fn();
    const emoji = makeEmojiEmote();
    const wrapper = mount(DetailedTooltip, {
      props: {
        content: detailedTooltip(emoji, [], 'GLOBAL'),
        getEmojiDataUrl: () => null,
        requestEmojiShard,
      },
    });

    expect(requestEmojiShard).toHaveBeenCalledWith(0);
    expect(wrapper.find('.stv-tooltip-preview').attributes('style')).toContain('width: 64px');
    expect(wrapper.find('.stv-tooltip-preview').attributes('style')).toContain('height: 64px');
    expect(wrapper.find('.stv-emoji-fallback').text().trim()).toBe('😀');
    expect(wrapper.find('.stv-tooltip-provider-label').text()).toBe('Emoji');
  });
});

describe('TooltipHost.vue', () => {
  it('dispatches strictly between CompactTooltip and DetailedTooltip', async () => {
    const controller = createTooltipController();
    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () =>
      ({ left: 120, top: 150, right: 160, bottom: 190, width: 40, height: 40 }) as DOMRect;
    document.body.append(anchor);

    const wrapper = mount(TooltipHost, {
      props: {
        controller,
        getEmojiDataUrl: () => null,
        requestEmojiShard: () => undefined,
      },
    });

    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false);

    const emote = makeRasterEmote();
    controller.enter(anchor, compactTooltip(emote));
    await nextTick();
    await nextTick();

    expect(wrapper.find('[role="tooltip"]').exists()).toBe(true);
    expect(wrapper.find('.stv-tooltip--compact').exists()).toBe(true);
    expect(wrapper.find('.stv-tooltip--detailed').exists()).toBe(false);

    controller.enter(anchor, detailedTooltip(emote, [], 'CHANNEL'));
    await nextTick();
    await nextTick();

    expect(wrapper.find('.stv-tooltip--compact').exists()).toBe(false);
    expect(wrapper.find('.stv-tooltip--detailed').exists()).toBe(true);
    expect(wrapper.find('.stv-tooltip-scope').text()).toBe('Channel Emote');
  });
});
