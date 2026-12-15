/**
 * Where the floating controls leave the cabinet free (docs/ui/PLAN.md R3). Elements with
 * data-edge="top|right|bottom|left" keep that side of the canvas clear; their layout boxes are
 * measured, so CSS stays the only place with sizes. Transforms (opening animations) don't count.
 */
export type Insets = [top: number, right: number, bottom: number, left: number];

const SIDE = { top: 0, right: 1, bottom: 2, left: 3 } as const;

/** room between a control and the cabinet, px */
const GAP = 12;

export function clearInsets(width: number, height: number, bleed: boolean): Insets {
  const out: Insets = [0, 0, 0, 0];
  for (const el of document.querySelectorAll<HTMLElement>('#ui-root [data-edge]')) {
    if (!el.offsetWidth) continue;
    const side = el.dataset.edge as keyof typeof SIDE;
    // fixed elements: offsetLeft / offsetTop are viewport coordinates
    const px = { top: el.offsetTop + el.offsetHeight, right: width - el.offsetLeft, bottom: height - el.offsetTop, left: el.offsetLeft + el.offsetWidth }[side];
    out[SIDE[side]] = Math.max(out[SIDE[side]], px + GAP);
  }
  // the close-up may run past the top: only the printed panel above the reels is lost there
  if (bleed && out[2]) out[0] -= Math.min(out[2], height * 0.1);
  return out;
}
