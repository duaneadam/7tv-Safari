import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import type { EmoteSet } from '@/domain/emote';
import { decodeBridgeMessage, encodeBridgeMessage, type ToPage } from '@/shared/bridge-protocol';
import type { RpcCaller } from '@/content/rpc-client';
import type { RpcRequest, RpcResponse, RpcResult } from '@/shared/rpc';
import { startTab } from '@/content/tab';

function makeSet(id: string, provider: '7TV' | 'FFZ' | 'BTTV', scope: 'CHANNEL' | 'GLOBAL', name: string, emoteName: string, authorName: string): EmoteSet {
  return {
    id,
    provider,
    scope,
    name,
    iconUrl: null,
    emotes: [
      {
        key: `${provider}:${id}:${emoteName}`,
        id: `${id}-${emoteName}`,
        provider,
        name: emoteName,
        originalName: null,
        author: { displayName: authorName, color: null },
        zeroWidth: false,
        insertText: emoteName,
        image: {
          kind: 'raster',
          width: 28,
          height: 28,
          sources: [{ scale: 1, url: `https://cdn.7tv.app/emote/${emoteName}/1x.webp` }],
        },
      },
    ],
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 25));
}

describe('Tab composition root lifecycle', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.querySelectorAll('#stv-safari-page-style').forEach((el) => el.remove());
    document.documentElement.removeAttribute('data-stv-tooltip');
  });

  it('wires picker button, GIFs pill, emote insertion, chat decoration, remount, and clean teardown', async () => {
    const happyWindow = window as unknown as { happyDOM?: { setURL(url: string): void } };
    happyWindow.happyDOM?.setURL('https://www.twitch.tv/gorgc');

    const origPostMessage = window.postMessage.bind(window);
    window.postMessage = ((data: unknown, targetOrigin?: string) => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data,
          origin: targetOrigin || window.location.origin,
          source: window,
        }),
      );
    }) as typeof window.postMessage;

    document.body.innerHTML = `
      <div class="chat-room__content">
        <div data-a-target="chat-scroller">
          <div class="chat-scrollable-area__message-container">
            <div class="chat-line__message">
              <span data-a-target="chat-line-message-body">
                <span class="text-fragment" data-a-target="chat-message-text">hello Prayge</span>
              </span>
            </div>
            <div class="chat-line__message" id="gif-row">
              <span data-a-target="chat-line-message-body">
                <div class="gif-card"><picture><img src="https://media.giphy.com/test.gif" alt="Prayge" /></picture><button type="button">Report GIF</button></div>
              </span>
            </div>
          </div>
        </div>
        <div class="chat-input">
          <div style="position:relative;display:inline-block">
            <button data-a-target="emote-picker-button" type="button">Native</button>
          </div>
        </div>
      </div>
      <button id="outside-target" type="button">Outside</button>
    `;

    const gifBefore = document.getElementById('gif-row')!.innerHTML;
    const receivedByPage: ToPage[] = [];

    const onPageMessage = (event: MessageEvent) => {
      const msg = decodeBridgeMessage(event, 'page', window.location.origin, window);
      if (!msg) return;
      receivedByPage.push(msg);
      if (msg.t === 'command') {
        window.postMessage(
          encodeBridgeMessage('ext', { t: 'reply', id: msg.id, ok: true }),
          window.location.origin,
        );
      }
    };
    window.addEventListener('message', onPageMessage);

    const callRpc: RpcCaller = async <K extends RpcRequest['op']>(
      req: Extract<RpcRequest, { op: K }>,
    ): Promise<RpcResponse<RpcResult[K]>> => {
      const request = req as RpcRequest;
      if (request.op === 'emotes.global' && request.provider === '7TV') {
        return { ok: true, data: [makeSet('g1', '7TV', 'GLOBAL', 'Global', 'Prayge', 'CreatorA')] as unknown as RpcResult[K] };
      }
      if (request.op === 'emotes.channel' && request.provider === '7TV') {
        return { ok: true, data: [makeSet('c1', '7TV', 'CHANNEL', 'Channel', 'lmao', 'CreatorB')] as unknown as RpcResult[K] };
      }
      if (request.op === 'emoji.index') {
        return { ok: true, data: [] as unknown as RpcResult[K] };
      }
      return { ok: true, data: [] as unknown as RpcResult[K] };
    };

    const tab = startTab({ callRpc });

    // Simulate bridge announcing channel
    window.postMessage(
      encodeBridgeMessage('ext', {
        t: 'channel',
        channel: { id: '42', login: 'gorgc', displayName: 'Gorgc' },
      }),
      window.location.origin,
    );

    await flush();
    await nextTick();

    // 1. Native button hidden, our picker button mounted
    const nativeBtn = document.querySelector<HTMLButtonElement>('button[data-a-target="emote-picker-button"]')!;
    const ourBtn = document.querySelector<HTMLButtonElement>('button.stv-picker-btn')!;
    expect(nativeBtn.getAttribute('data-stv-replaced')).toBe('1');
    expect(ourBtn).toBeTruthy();

    // 2. Chat line decorated, GIF row untouched byte-for-byte
    expect(document.querySelector('.stv-emote img')?.getAttribute('alt')).toBe('Prayge');
    expect(document.getElementById('gif-row')!.innerHTML).toBe(gifBefore);

    // 3. Open picker: GIFs pill is hidden by default until bridge confirms eligibility
    ourBtn.click();
    await nextTick();

    const host = document.getElementById('stv-safari-ui')!;
    const shadow = host.shadowRoot!;
    expect(shadow.querySelector('.stv-gifs-pill')).toBeNull();

    // Bridge confirms GIF access -> GIFs pill appears, sends open-gifs, and closes picker
    window.postMessage(
      encodeBridgeMessage('ext', { t: 'gif-availability', available: true }),
      window.location.origin,
    );
    await flush();
    await nextTick();

    const gifsBtn = shadow.querySelector<HTMLButtonElement>('.stv-gifs-pill');
    expect(gifsBtn).toBeTruthy();
    gifsBtn!.click();
    await flush();
    await nextTick();

    expect(receivedByPage.some((m) => m.t === 'command' && m.command.k === 'open-gifs')).toBe(true);
    expect(shadow.querySelector('.stv-menu')).toBeNull();

    // 4. Open again, click an emote cell -> sends insert command
    ourBtn.click();
    await nextTick();
    const cell = shadow.querySelector<HTMLButtonElement>('.stv-cell');
    expect(cell).toBeTruthy();
    cell!.click();
    await flush();
    expect(receivedByPage.some((m) => m.t === 'command' && m.command.k === 'insert')).toBe(true);

    // 5. Same-channel chat container remount still decorates new messages
    const scroller = document.querySelector('[data-a-target="chat-scroller"]')!;
    scroller.innerHTML = `
      <div class="chat-scrollable-area__message-container">
        <div class="chat-line__message">
          <span data-a-target="chat-line-message-body">
            <span class="text-fragment" data-a-target="chat-message-text">after remount lmao</span>
          </span>
        </div>
      </div>
    `;
    await flush();
    expect(document.querySelector('.stv-emote img')?.getAttribute('alt')).toBe('lmao');

    // 6. Clean teardown restores native button, original text, removes Shadow UI and styles
    tab.stop();
    window.removeEventListener('message', onPageMessage);
    window.postMessage = origPostMessage;
    expect(nativeBtn.hasAttribute('data-stv-replaced')).toBe(false);
    expect(document.querySelector('button.stv-picker-btn')).toBeNull();
    expect(document.getElementById('stv-safari-ui')).toBeNull();
    expect(document.getElementById('stv-safari-page-style')).toBeNull();
    expect(document.querySelector('[data-a-target="chat-message-text"]')?.textContent).toBe('after remount lmao');
  });

  it('fails open and keeps native emote button untouched if main-world bridge never responds', async () => {
    const happyWindow = window as unknown as { happyDOM?: { setURL(url: string): void } };
    happyWindow.happyDOM?.setURL('https://www.twitch.tv/gorgc');

    document.body.innerHTML = `
      <div class="chat-room__content">
        <div class="chat-input">
          <div style="position:relative;display:inline-block">
            <button data-a-target="emote-picker-button" type="button">Native</button>
          </div>
        </div>
      </div>
    `;

    const callRpc: RpcCaller = async <K extends RpcRequest['op']>(): Promise<RpcResponse<RpcResult[K]>> => ({
      ok: true,
      data: [] as unknown as RpcResult[K],
    });

    const tab = startTab({ callRpc });
    await flush();
    await nextTick();

    const nativeBtn = document.querySelector<HTMLButtonElement>('button[data-a-target="emote-picker-button"]')!;
    expect(nativeBtn.hasAttribute('data-stv-replaced')).toBe(false);
    expect(document.querySelector('button.stv-picker-btn')).toBeNull();

    tab.stop();
  });
});
