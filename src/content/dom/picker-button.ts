export interface MountPickerButtonOptions {
  readonly onToggle: () => void;
  readonly isOpen: () => boolean;
  readonly signal: AbortSignal;
}

export interface PickerButtonHandle {
  readonly buttonEl: HTMLButtonElement;
  setExpanded(open: boolean): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEVENTV_LOGO_PATH =
  'M2.383,0,0,4.127,1.473,6.676H11.7L3.426,21,4.9,23.551H9.66Q14.532,15.113,19.4,6.676L15.549,0ZM18.492,0l3.856,6.676h2.945l2.381-4.125L26.2,0Zm2.383,9.225L17.021,15.9l4.417,7.649H26.2L33,11.775l-1.473-2.55H26.764l-2.944,5.1Z';

function createLogoSvg(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 33 23.551');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', SEVENTV_LOGO_PATH);
  svg.appendChild(path);

  return svg;
}

export function mountPickerButton(
  nativeBtn: HTMLButtonElement,
  opts: MountPickerButtonOptions,
): PickerButtonHandle | null {
  const { onToggle, isOpen, signal } = opts;
  if (signal.aborted) {
    return null;
  }

  const rawParent = nativeBtn.parentElement;
  if (rawParent === null) {
    return null;
  }
  const parentEl: HTMLElement = rawParent;

  const doc = nativeBtn.ownerDocument;
  const win = doc.defaultView;
  let restoredPosition: string | null = null;
  let adjustedPosition = false;

  const buttonEl = doc.createElement('button');
  buttonEl.className = 'stv-picker-btn';
  buttonEl.type = 'button';
  buttonEl.setAttribute('aria-label', '7TV Emotes');
  buttonEl.setAttribute('aria-haspopup', 'dialog');

  function setExpanded(open: boolean): void {
    buttonEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      buttonEl.setAttribute('data-stv-open', '1');
    } else {
      buttonEl.removeAttribute('data-stv-open');
    }
  }

  function syncDisabled(): void {
    const isDisabled = nativeBtn.disabled || nativeBtn.hasAttribute('disabled');
    buttonEl.disabled = isDisabled;
    if (isDisabled) {
      buttonEl.setAttribute('aria-disabled', 'true');
    } else {
      buttonEl.removeAttribute('aria-disabled');
    }
  }

  setExpanded(isOpen());
  syncDisabled();
  buttonEl.appendChild(createLogoSvg(doc));

  function onClick(event: MouseEvent): void {
    event.preventDefault();
    if (buttonEl.disabled) {
      return;
    }
    onToggle();
  }

  try {
    const computedPos = win?.getComputedStyle(parentEl).position ?? parentEl.style.position;
    if (!computedPos || computedPos === 'static') {
      restoredPosition = parentEl.style.position;
      parentEl.style.position = 'relative';
      adjustedPosition = true;
    }

    buttonEl.addEventListener('click', onClick, { signal });
    parentEl.appendChild(buttonEl);

    // Fail-open invariant (I5): hide native button only after ours is mounted and wired.
    nativeBtn.setAttribute('data-stv-replaced', '1');
  } catch {
    buttonEl.remove();
    if (adjustedPosition) {
      parentEl.style.position = restoredPosition ?? '';
    }
    return null;
  }

  const disabledObserver = new MutationObserver(() => {
    syncDisabled();
  });
  disabledObserver.observe(nativeBtn, {
    attributes: true,
    attributeFilter: ['disabled'],
  });

  function teardown(): void {
    disabledObserver.disconnect();
    buttonEl.remove();
    nativeBtn.removeAttribute('data-stv-replaced');
    if (adjustedPosition) {
      parentEl.style.position = restoredPosition ?? '';
    }
  }

  signal.addEventListener('abort', teardown, { once: true });

  return {
    buttonEl,
    setExpanded,
  };
}
