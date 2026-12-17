import type { Author, Emote, EmoteImage, EmoteScope, ProviderId } from './emote';

export interface TooltipOverlay {
  readonly label: string;
  readonly image: EmoteImage;
}

export interface CompactTooltipContent {
  readonly kind: 'compact';
  readonly label: string;
}

export interface DetailedTooltipContent {
  readonly kind: 'detailed';
  readonly label: string;
  readonly aka: string | null;
  readonly author: Author | null;
  readonly provider: ProviderId;
  readonly scope: EmoteScope;
  readonly image: EmoteImage;
  readonly overlays: readonly TooltipOverlay[];
}

export type TooltipContent = CompactTooltipContent | DetailedTooltipContent;

export type TooltipState<A> =
  | { readonly phase: 'hidden' }
  | { readonly phase: 'visible'; readonly anchor: A; readonly content: TooltipContent };

export const HIDDEN_TOOLTIP: TooltipState<never> = { phase: 'hidden' };

export function compactTooltip(emote: Emote): CompactTooltipContent {
  return {
    kind: 'compact',
    label: emote.name,
  };
}

export function detailedTooltip(
  emote: Emote,
  overlays: readonly Emote[] = [],
  scope: EmoteScope = 'CHANNEL',
): DetailedTooltipContent {
  return {
    kind: 'detailed',
    label: emote.name,
    aka: emote.originalName !== null && emote.originalName !== emote.name ? emote.originalName : null,
    author: emote.author,
    provider: emote.provider,
    scope,
    image: emote.image,
    overlays: overlays.map((overlay) => ({
      label: overlay.name,
      image: overlay.image,
    })),
  };
}

export function showTooltip<A>(anchor: A, content: TooltipContent): TooltipState<A> {
  return {
    phase: 'visible',
    anchor,
    content,
  };
}

export function leaveTooltip<A>(state: TooltipState<A>, anchor: A): TooltipState<A> {
  if (state.phase === 'visible' && state.anchor === anchor) {
    return { phase: 'hidden' };
  }
  return state;
}

export function hideTooltip<A>(): TooltipState<A> {
  return { phase: 'hidden' };
}
