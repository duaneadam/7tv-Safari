export interface ReactFiber {
  readonly return?: ReactFiber | null;
  readonly stateNode?: unknown;
  readonly memoizedProps?: unknown;
}

const FIBER_PREFIXES = ['__reactFiber$', '__reactInternalInstance$'] as const;

function isDomNode(value: unknown): boolean {
  if (typeof Element !== 'undefined' && value instanceof Element) {
    return true;
  }
  if (typeof Node !== 'undefined' && value instanceof Node) {
    return true;
  }
  return false;
}

export function getReactFiber(el: Element): ReactFiber | null {
  const record = el as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (FIBER_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      const candidate = record[key];
      if (typeof candidate === 'object' && candidate !== null) {
        return candidate as ReactFiber;
      }
    }
  }
  return null;
}

export function findAncestorInstance<T>(
  el: Element,
  predicate: (inst: unknown) => boolean,
  maxDepth = 150,
): T | null {
  let fiber: ReactFiber | null | undefined = getReactFiber(el);

  for (let depth = 0; fiber && depth < maxDepth; depth += 1) {
    const stateNode = fiber.stateNode;
    if (
      typeof stateNode === 'object' &&
      stateNode !== null &&
      !isDomNode(stateNode) &&
      predicate(stateNode)
    ) {
      return stateNode as T;
    }
    fiber = fiber.return;
  }

  return null;
}

interface ApolloCacheLike {
  readonly data?: { readonly data?: unknown } | null;
  extract?: () => unknown;
}

function extractCacheData(candidate: unknown): Record<string, unknown> | null {
  if (typeof candidate !== 'object' || candidate === null) {
    return null;
  }
  const cache = candidate as ApolloCacheLike;
  const direct = cache.data?.data;
  if (typeof direct === 'object' && direct !== null && !Array.isArray(direct)) {
    return direct as Record<string, unknown>;
  }
  if (typeof cache.extract === 'function') {
    try {
      const extracted = cache.extract();
      if (typeof extracted === 'object' && extracted !== null && !Array.isArray(extracted)) {
        return extracted as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function findApolloCacheData(
  el: Element,
  maxDepth = 400,
): Record<string, unknown> | null {
  let fiber: ReactFiber | null | undefined = getReactFiber(el);

  for (let depth = 0; fiber && depth < maxDepth; depth += 1) {
    const props = fiber.memoizedProps as Record<string, unknown> | null | undefined;
    if (typeof props === 'object' && props !== null) {
      const value = props.value as Record<string, unknown> | null | undefined;
      const clientFromContext =
        typeof value === 'object' && value !== null
          ? (value.client as Record<string, unknown> | null | undefined)
          : null;
      const cacheFromContext = extractCacheData(clientFromContext?.cache);
      if (cacheFromContext !== null) {
        return cacheFromContext;
      }

      const clientFromProps = props.client as Record<string, unknown> | null | undefined;
      const cacheFromProps = extractCacheData(clientFromProps?.cache);
      if (cacheFromProps !== null) {
        return cacheFromProps;
      }
    }
    fiber = fiber.return;
  }

  return null;
}
