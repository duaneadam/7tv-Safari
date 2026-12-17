import type { Catalog } from '../../domain/catalog';
import { PROVIDERS, type Emote, type EmoteScope } from '../../domain/emote';
import { baseImageUrl, buildSrcset } from '../../domain/srcset';
import { tokenize } from '../../domain/tokenize';
import { TEXT_HOST } from './selectors';

export interface EmoteNodeMeta {
  readonly emote: Emote;
  readonly overlays: readonly Emote[];
  readonly scope: EmoteScope;
}

export interface ChatDecorator {
  redecorateAll(): void;
  destroy(): void;
  getMeta(el: Element): EmoteNodeMeta | undefined;
}

export const emoteNodeMetaMap = new WeakMap<Element, EmoteNodeMeta>();

export function getEmoteNodeMeta(el: Element): EmoteNodeMeta | undefined {
  return emoteNodeMetaMap.get(el);
}

const catalogScopeCache = new WeakMap<Catalog, Map<string, EmoteScope>>();

function getScopeMap(catalog: Catalog): Map<string, EmoteScope> {
  const cached = catalogScopeCache.get(catalog);
  if (cached !== undefined) {
    return cached;
  }

  const map = new Map<string, EmoteScope>();
  for (const provider of PROVIDERS) {
    for (const set of catalog.byProvider[provider]) {
      for (const emote of set.emotes) {
        if (!map.has(emote.key)) {
          map.set(emote.key, set.scope);
        }
      }
    }
  }

  catalogScopeCache.set(catalog, map);
  return map;
}

function hasForeignElementChild(host: Element): boolean {
  for (let i = 0; i < host.children.length; i += 1) {
    if (host.children[i]!.getAttribute('data-stv-owned') !== '1') {
      return true;
    }
  }
  return false;
}

function hasOwnedChild(host: Element): boolean {
  for (let i = 0; i < host.children.length; i += 1) {
    if (host.children[i]!.getAttribute('data-stv-owned') === '1') {
      return true;
    }
  }
  return false;
}

function createRasterImg(
  doc: Document,
  emote: Emote,
  className: string,
  alt: string,
): HTMLImageElement {
  const img = doc.createElement('img');
  img.className = className;
  img.alt = alt;
  img.decoding = 'async';
  img.loading = 'lazy';

  if (emote.image.kind === 'raster') {
    const src = baseImageUrl(emote.image.sources);
    const srcset = buildSrcset(emote.image.sources);
    if (src.length > 0) {
      img.src = src;
    }
    if (srcset.length > 0) {
      img.srcset = srcset;
    }
    if (
      emote.image.width !== null &&
      emote.image.height !== null &&
      emote.image.width > 0 &&
      emote.image.height > 0
    ) {
      img.width = emote.image.width;
      img.height = emote.image.height;
    }
  }

  return img;
}

export function createChatDecorator(
  container: Element,
  getCatalog: () => Catalog,
  getVersion: () => number,
  onRevalidateTooltip?: () => void,
): ChatDecorator {
  const doc = container.ownerDocument;
  const decoratedText = new WeakMap<Element, string>();
  const hostVersion = new WeakMap<Element, number>();
  const decoratedHosts = new Set<Element>();
  let destroyed = false;

  function decorateHost(
    host: Element,
    catalog: Catalog,
    version: number,
    scopeMap: Map<string, EmoteScope>,
    forceRecheck: boolean,
  ): boolean {
    if (hasForeignElementChild(host)) {
      return false;
    }

    const owned = hasOwnedChild(host);
    let source: string;

    if (owned) {
      const remembered = decoratedText.get(host);
      if (remembered === undefined) {
        return false;
      }
      if (!forceRecheck && hostVersion.get(host) === version) {
        return false;
      }
      source = remembered;
    } else {
      decoratedText.delete(host);
      decoratedHosts.delete(host);
      if (!forceRecheck && hostVersion.get(host) === version) {
        return false;
      }
      source = host.textContent ?? '';
    }

    const segments = tokenize(source, catalog);
    const hasDecoratedSegment = segments.some(
      (segment) => segment.type === 'emote' || segment.type === 'emoji',
    );

    if (!hasDecoratedSegment) {
      hostVersion.set(host, version);
      if (owned) {
        host.textContent = source;
        decoratedText.delete(host);
        decoratedHosts.delete(host);
        return true;
      }
      return false;
    }

    const nodes: Node[] = [];
    for (const segment of segments) {
      if (segment.type === 'text') {
        nodes.push(doc.createTextNode(segment.source));
        continue;
      }

      if (segment.type === 'emoji') {
        const span = doc.createElement('span');
        span.className = 'stv-emoji';
        span.setAttribute('data-stv-owned', '1');
        span.textContent = segment.source;
        emoteNodeMetaMap.set(span, {
          emote: segment.emote,
          overlays: [],
          scope: 'GLOBAL',
        });
        nodes.push(span);
        continue;
      }

      const span = doc.createElement('span');
      span.className = 'stv-emote';
      span.setAttribute('data-stv-owned', '1');

      const baseImg = createRasterImg(doc, segment.emote, 'stv-emote-img', segment.emote.name);
      span.appendChild(baseImg);

      for (const overlay of segment.overlays) {
        const overlayImg = createRasterImg(doc, overlay, 'stv-emote-zw', ` ${overlay.name}`);
        span.appendChild(overlayImg);
      }

      const scope = scopeMap.get(segment.emote.key) ?? 'CHANNEL';
      emoteNodeMetaMap.set(span, {
        emote: segment.emote,
        overlays: segment.overlays,
        scope,
      });
      nodes.push(span);
    }

    host.replaceChildren(...nodes);
    decoratedText.set(host, source);
    hostVersion.set(host, version);
    decoratedHosts.add(host);
    return true;
  }

  function decorateCandidates(candidates: Iterable<Element>, forceRecheck: boolean): void {
    if (destroyed) {
      return;
    }

    const catalog = getCatalog();
    const version = getVersion();
    const scopeMap = getScopeMap(catalog);
    let mutated = false;

    for (const host of candidates) {
      if (!container.contains(host) || !host.matches(TEXT_HOST)) {
        continue;
      }
      if (decorateHost(host, catalog, version, scopeMap, forceRecheck)) {
        mutated = true;
      }
    }

    if (mutated) {
      observer.takeRecords();
    }
  }

  const observer = new MutationObserver((records) => {
    if (destroyed) {
      return;
    }

    const candidates = new Set<Element>();

    for (const record of records) {
      if (record.type === 'characterData') {
        const parent = record.target.parentElement;
        if (parent !== null && parent.matches(TEXT_HOST)) {
          candidates.add(parent);
        }
        continue;
      }

      if (record.type === 'childList') {
        if (record.target instanceof Element && record.target.matches(TEXT_HOST)) {
          candidates.add(record.target);
        }

        for (let i = 0; i < record.addedNodes.length; i += 1) {
          const added = record.addedNodes[i]!;
          if (!(added instanceof Element)) {
            continue;
          }
          if (added.matches(TEXT_HOST)) {
            candidates.add(added);
          }
          const nested = added.querySelectorAll(TEXT_HOST);
          for (let j = 0; j < nested.length; j += 1) {
            candidates.add(nested[j]!);
          }
        }
      }
    }

    if (candidates.size > 0) {
      decorateCandidates(candidates, true);
    }

    onRevalidateTooltip?.();
  });

  function redecorateAll(): void {
    if (destroyed) {
      return;
    }

    for (const host of decoratedHosts) {
      if (!container.contains(host)) {
        decoratedHosts.delete(host);
      }
    }

    const hosts = container.querySelectorAll(TEXT_HOST);
    decorateCandidates(hosts, false);
  }

  function destroy(): void {
    if (destroyed) {
      return;
    }
    destroyed = true;
    observer.disconnect();

    for (const host of decoratedHosts) {
      if (!hasOwnedChild(host)) {
        continue;
      }
      const original = decoratedText.get(host);
      if (original !== undefined) {
        host.textContent = original;
      }
      decoratedText.delete(host);
    }
    decoratedHosts.clear();
  }

  observer.observe(container, {
    childList: true,
    characterData: true,
    subtree: true,
  });

  redecorateAll();

  return {
    redecorateAll,
    destroy,
    getMeta: getEmoteNodeMeta,
  };
}
