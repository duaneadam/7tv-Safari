import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountPickerButton } from '../../src/content/dom/picker-button';

async function flushMutations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('picker-button', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('mounts fail-open, sets data-stv-replaced, mirrors disabled state, and restores native button on teardown', async () => {
    const inputBar = document.createElement('div');
    inputBar.className = 'chat-input';

    const bitsWrapper = document.createElement('div');
    const bitsBtn = document.createElement('button');
    bitsBtn.setAttribute('data-a-target', 'bits-button');
    bitsBtn.textContent = 'Bits';
    bitsWrapper.appendChild(bitsBtn);

    const emoteWrapper = document.createElement('div');
    const nativeBtn = document.createElement('button');
    nativeBtn.setAttribute('data-a-target', 'emote-picker-button');
    emoteWrapper.appendChild(nativeBtn);

    inputBar.append(bitsWrapper, emoteWrapper);
    document.body.appendChild(inputBar);

    const bitsBefore = bitsWrapper.outerHTML;

    const controller = new AbortController();
    let open = false;
    const onToggle = vi.fn(() => {
      open = !open;
    });

    const handle = mountPickerButton(nativeBtn, {
      onToggle,
      isOpen: () => open,
      signal: controller.signal,
    });

    expect(handle).not.toBeNull();
    expect(nativeBtn.getAttribute('data-stv-replaced')).toBe('1');
    expect(emoteWrapper.style.position).toBe('relative');

    const btn = handle!.buttonEl;
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.type).toBe('button');
    expect(btn.className).toBe('stv-picker-btn');
    expect(btn.getAttribute('aria-label')).toBe('7TV Emotes');
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.querySelector('svg path')).not.toBeNull();

    // Clicking invokes onToggle and setExpanded updates ARIA & open state
    btn.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
    handle!.setExpanded(true);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(btn.getAttribute('data-stv-open')).toBe('1');

    // Mirror disabled state from native button
    nativeBtn.disabled = true;
    await flushMutations();
    expect(btn.disabled).toBe(true);
    btn.click();
    expect(onToggle).toHaveBeenCalledTimes(1);

    nativeBtn.disabled = false;
    await flushMutations();
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(onToggle).toHaveBeenCalledTimes(2);

    // Sibling buttons remain untouched
    expect(bitsWrapper.outerHTML).toBe(bitsBefore);

    // Teardown restores native button completely
    controller.abort();
    expect(nativeBtn.hasAttribute('data-stv-replaced')).toBe(false);
    expect(emoteWrapper.querySelector('.stv-picker-btn')).toBeNull();
    expect(emoteWrapper.style.position).toBe('');
    expect(bitsWrapper.outerHTML).toBe(bitsBefore);
  });

  it('fails open without hiding native button if parentElement is missing', () => {
    const detachedNative = document.createElement('button');
    detachedNative.setAttribute('data-a-target', 'emote-picker-button');

    const controller = new AbortController();
    const handle = mountPickerButton(detachedNative, {
      onToggle: vi.fn(),
      isOpen: () => false,
      signal: controller.signal,
    });

    expect(handle).toBeNull();
    expect(detachedNative.hasAttribute('data-stv-replaced')).toBe(false);
  });
});
