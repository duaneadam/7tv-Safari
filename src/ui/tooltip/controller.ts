import { shallowRef, type ShallowRef } from 'vue';
import {
  HIDDEN_TOOLTIP,
  hideTooltip,
  leaveTooltip,
  showTooltip,
  type TooltipContent,
  type TooltipState,
} from '@/domain/tooltip';

export interface TooltipController {
  readonly state: ShallowRef<TooltipState<Element>>;
  enter(anchor: Element, content: TooltipContent): void;
  leave(anchor: Element): void;
  hide(): void;
  revalidate(): void;
  setPointer(x: number, y: number): void;
}

interface RectSnapshot {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

function snapshotRect(anchor: Element): RectSnapshot | null {
  if (typeof anchor.getBoundingClientRect !== 'function') {
    return null;
  }
  const rect = anchor.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
  };
}

function rectsEqual(a: RectSnapshot | null, b: RectSnapshot | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
}

export function createTooltipController(): TooltipController {
  const state = shallowRef<TooltipState<Element>>(HIDDEN_TOOLTIP);
  let pointer: { x: number; y: number } | null = null;
  let lastRect: RectSnapshot | null = null;

  function hide(): void {
    lastRect = null;
    if (state.value.phase !== 'hidden') {
      state.value = hideTooltip<Element>();
    }
  }

  function enter(anchor: Element, content: TooltipContent): void {
    lastRect = snapshotRect(anchor);
    state.value = showTooltip(anchor, content);
  }

  function leave(anchor: Element): void {
    const next = leaveTooltip(state.value, anchor);
    if (next !== state.value) {
      if (next.phase === 'hidden') {
        lastRect = null;
      }
      state.value = next;
    }
  }

  function setPointer(x: number, y: number): void {
    pointer = { x, y };
  }

  function revalidate(): void {
    const current = state.value;
    if (current.phase !== 'visible') {
      return;
    }

    const { anchor, content } = current;
    if (!anchor.isConnected) {
      hide();
      return;
    }

    const rect = snapshotRect(anchor);
    if (pointer !== null && rect !== null) {
      const width = rect.right - rect.left;
      const height = rect.bottom - rect.top;
      const inside =
        width > 0 &&
        height > 0 &&
        pointer.x >= rect.left &&
        pointer.x <= rect.right &&
        pointer.y >= rect.top &&
        pointer.y <= rect.bottom;

      if (!inside) {
        hide();
        return;
      }
    }

    if (!rectsEqual(lastRect, rect)) {
      lastRect = rect;
      state.value = showTooltip(anchor, content);
    }
  }

  return {
    state,
    enter,
    leave,
    hide,
    revalidate,
    setPointer,
  };
}
