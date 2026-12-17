import type { Catalog } from '../../domain/catalog';
import type { Emote, EmoteScope, RasterSource } from '../../domain/emote';
import { sanitizeImageUrl } from '../../domain/providers';
import { detailedTooltip, type TooltipContent } from '../../domain/tooltip';
import type { EmoteNodeMeta } from './chat-decorator';
import { CHAT_SCROLLER, NATIVE_EMOTE } from './selectors';

export interface TooltipSink {
  enter(anchor: Element, content: TooltipContent): void;
  leave(anchor: Element): void;
  hide(): void;
  revalidate(): void;
}

export interface AttachChatHoverOptions {
  readonly getCatalog: () => Catalog;
  readonly getEmoteMeta: (el: Element) => EmoteNodeMeta | undefined;
  readonly tooltip: TooltipSink;
  readonly signal: AbortSignal;
}

const TWITCH_EMOTE_URL_RE =
  /^https:\/\/static-cdn\.jtvnw\.net\/emoticons\/v2\/([^/?#]+)\/([^/?#]+)\/(dark|light)\//i;

const TWITCH_EMOTE_ID_FALLBACK_RE =
  /^https:\/\/static-cdn\.jtvnw\.net\/emoticons\/v2\/([^/?#]+)\//i;

function extractTwitchEmoteId(img: HTMLImageElement): {
  readonly id: string;
  readonly theme: 'dark' | 'light';
} | null {
  const candidates: string[] = [];
  const srcAttr = img.getAttribute('src');
  if (srcAttr) {
    candidates.push(srcAttr);
  }
  if (img.currentSrc) {
    candidates.push(img.currentSrc);
  }
  const srcset = img.getAttribute('srcset');
  if (srcset) {
    for (const part of srcset.split(',')) {
      const url = part.trim().split(/\s+/)[0];
      if (url) {
        candidates.push(url);
      }
    }
  }

  for (const raw of candidates) {
    const trimmed = raw.trim();
    const fullMatch = trimmed.match(TWITCH_EMOTE_URL_RE);
    if (fullMatch) {
      try {
        return {
          id: decodeURIComponent(fullMatch[1]!),
          theme: fullMatch[3]!.toLowerCase() === 'light' ? 'light' : 'dark',
        };
      } catch {
        return null;
      }
    }
    const fallbackMatch = trimmed.match(TWITCH_EMOTE_ID_FALLBACK_RE);
    if (fallbackMatch) {
      try {
        return {
          id: decodeURIComponent(fallbackMatch[1]!),
          theme: 'dark',
        };
      } catch {
        return null;
      }
    }
  }

  return null;
}

function buildTransientTwitchSources(id: string, theme: 'dark' | 'light'): RasterSource[] {
  const encodedId = encodeURIComponent(id);
  const sources: RasterSource[] = [];
  for (const [scale, suffix] of [
    [1, '1.0'],
    [2, '2.0'],
    [3, '3.0'],
  ] as const) {
    const safeUrl = sanitizeImageUrl(
      `https://static-cdn.jtvnw.net/emoticons/v2/${encodedId}/default/${theme}/${suffix}`,
      'TWITCH',
    );
    if (safeUrl !== null) {
      sources.push({ scale, url: safeUrl });
    }
  }
  return sources;
}

function findTwitchScope(catalog: Catalog, emoteId: string, hasAuthor: boolean): EmoteScope {
  for (const set of catalog.byProvider.TWITCH) {
    for (const emote of set.emotes) {
      if (emote.id === emoteId) {
        return set.scope;
      }
    }
  }
  return hasAuthor ? 'CHANNEL' : 'GLOBAL';
}

function resolveElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) {
    return target;
  }
  if (target instanceof Node) {
    return target.parentElement;
  }
  return null;
}

export function attachChatHover(container: Element, opts: AttachChatHoverOptions): void {
  const { getCatalog, getEmoteMeta, tooltip, signal } = opts;
  if (signal.aborted) {
    return;
  }

  const doc = container.ownerDocument;
  const win = doc.defaultView ?? window;
  let activeAnchor: Element | null = null;
  let revalidateRaf: number | null = null;

  function setTooltipFlag(active: boolean): void {
    const root = doc.documentElement;
    if (!root) {
      return;
    }
    if (active) {
      root.setAttribute('data-stv-tooltip', '1');
    } else {
      root.removeAttribute('data-stv-tooltip');
    }
  }

  function findHoverAnchor(el: Element): Element | null {
    const owned = el.closest('.stv-emote, .stv-emoji');
    if (owned !== null && container.contains(owned)) {
      return owned;
    }

    const nativeImg = el.closest(NATIVE_EMOTE);
    if (nativeImg !== null && nativeImg.tagName === 'IMG' && container.contains(nativeImg)) {
      return nativeImg;
    }

    return null;
  }

  function resolveTooltipContent(anchor: Element): TooltipContent | null {
    if (anchor.classList.contains('stv-emote') || anchor.classList.contains('stv-emoji')) {
      const meta = getEmoteMeta(anchor);
      if (meta === undefined) {
        return null;
      }
      return detailedTooltip(meta.emote, meta.overlays, meta.scope);
    }

    if (anchor.tagName === 'IMG' && anchor.matches(NATIVE_EMOTE)) {
      const img = anchor as HTMLImageElement;
      const parsed = extractTwitchEmoteId(img);
      if (parsed === null) {
        return null;
      }

      const name = img.getAttribute('alt')?.trim() ?? '';
      if (name.length === 0) {
        return null;
      }

      const catalog = getCatalog();
      const known = catalog.twitchById.get(parsed.id);
      if (known !== undefined) {
        const scope = findTwitchScope(catalog, parsed.id, known.author !== null);
        return detailedTooltip(known, [], scope);
      }

      const sources = buildTransientTwitchSources(parsed.id, parsed.theme);
      if (sources.length === 0) {
        return null;
      }

      const transient: Emote = {
        key: `TWITCH:${parsed.id}`,
        id: parsed.id,
        provider: 'TWITCH',
        name,
        originalName: null,
        author: null,
        zeroWidth: false,
        insertText: name,
        image: {
          kind: 'raster',
          width: img.naturalWidth > 0 ? img.naturalWidth : null,
          height: img.naturalHeight > 0 ? img.naturalHeight : null,
          sources,
        },
      };
      return detailedTooltip(transient, [], 'CHANNEL');
    }

    return null;
  }

  function onPointerOver(event: Event): void {
    const targetEl = resolveElement(event.target);
    if (targetEl === null) {
      return;
    }

    const anchor = findHoverAnchor(targetEl);
    if (anchor === null) {
      return;
    }

    if (anchor === activeAnchor) {
      return;
    }

    const content = resolveTooltipContent(anchor);
    if (content === null) {
      return;
    }

    activeAnchor = anchor;
    setTooltipFlag(true);
    tooltip.enter(anchor, content);
  }

  function onPointerOut(event: Event): void {
    const pointerEvent = event as PointerEvent;
    const targetEl = resolveElement(pointerEvent.target);
    if (targetEl === null) {
      return;
    }

    const anchor = findHoverAnchor(targetEl);
    if (anchor === null) {
      return;
    }

    const related = pointerEvent.relatedTarget;
    if (related instanceof Node && anchor.contains(related)) {
      return;
    }

    tooltip.leave(anchor);
    if (activeAnchor === anchor) {
      activeAnchor = null;
      setTooltipFlag(false);
    }
  }

  function scheduleRevalidate(): void {
    if (activeAnchor === null || revalidateRaf !== null || signal.aborted) {
      return;
    }
    revalidateRaf = win.requestAnimationFrame(() => {
      revalidateRaf = null;
      if (signal.aborted || activeAnchor === null) {
        return;
      }
      if (!container.contains(activeAnchor)) {
        activeAnchor = null;
        setTooltipFlag(false);
        tooltip.hide();
        return;
      }
      tooltip.revalidate();
    });
  }

  function onBlur(): void {
    if (activeAnchor !== null) {
      activeAnchor = null;
      setTooltipFlag(false);
    }
    tooltip.hide();
  }

  function onAbort(): void {
    if (revalidateRaf !== null) {
      win.cancelAnimationFrame(revalidateRaf);
      revalidateRaf = null;
    }
    if (activeAnchor !== null) {
      activeAnchor = null;
      setTooltipFlag(false);
    }
    tooltip.hide();
  }

  container.addEventListener('pointerover', onPointerOver, { signal });
  container.addEventListener('pointerout', onPointerOut, { signal });
  container.addEventListener('scroll', scheduleRevalidate, {
    capture: true,
    passive: true,
    signal,
  });

  const scroller = container.closest(CHAT_SCROLLER);
  if (scroller !== null && scroller !== container) {
    scroller.addEventListener('scroll', scheduleRevalidate, { passive: true, signal });
  }

  win.addEventListener('blur', onBlur, { signal });
  signal.addEventListener('abort', onAbort, { once: true });
}
