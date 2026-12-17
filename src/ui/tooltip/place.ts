export interface RectLike {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface TooltipPosition {
  readonly x: number;
  readonly y: number;
  readonly placement: 'top' | 'bottom';
}

export interface MenuPosition {
  readonly x: number;
  readonly y: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

export function computeTooltipPosition(
  anchorRect: RectLike,
  tipSize: Size,
  viewport: Size,
  margin = 8,
  gap = 6,
): TooltipPosition {
  const maxX = viewport.width - margin - tipSize.width;
  const maxY = viewport.height - margin - tipSize.height;

  const centeredX = anchorRect.left + anchorRect.width / 2 - tipSize.width / 2;
  const x = clamp(centeredX, margin, maxX);

  const aboveY = anchorRect.top - gap - tipSize.height;
  if (aboveY >= margin) {
    return {
      x,
      y: clamp(aboveY, margin, maxY),
      placement: 'top',
    };
  }

  const belowY = anchorRect.bottom + gap;
  const spaceAbove = anchorRect.top - gap - margin;
  const spaceBelow = viewport.height - margin - belowY;
  const fitsBelow = belowY + tipSize.height <= viewport.height - margin;

  if (fitsBelow || spaceBelow >= spaceAbove) {
    return {
      x,
      y: clamp(belowY, margin, maxY),
      placement: 'bottom',
    };
  }

  return {
    x,
    y: clamp(aboveY, margin, maxY),
    placement: 'top',
  };
}

export function computeMenuPosition(
  anchorRect: RectLike,
  menuSize: Size,
  viewport: Size,
  margin = 8,
  gap = 6,
): MenuPosition {
  const maxX = viewport.width - margin - menuSize.width;
  const maxY = viewport.height - margin - menuSize.height;

  const rightAlignedX = anchorRect.right - menuSize.width;
  const x = clamp(rightAlignedX, margin, maxX);

  const aboveY = anchorRect.top - gap - menuSize.height;
  if (aboveY >= margin) {
    return {
      x,
      y: clamp(aboveY, margin, maxY),
    };
  }

  const belowY = anchorRect.bottom + gap;
  const fitsBelow = belowY + menuSize.height <= viewport.height - margin;
  if (fitsBelow) {
    return {
      x,
      y: clamp(belowY, margin, maxY),
    };
  }

  return {
    x,
    y: clamp(aboveY, margin, maxY),
  };
}
