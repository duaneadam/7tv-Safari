export interface ReactFiber {
  readonly return?: ReactFiber | null;
  readonly stateNode?: unknown;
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
