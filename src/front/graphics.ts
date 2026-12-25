/**
 * How much of the picture is drawn (docs/specs/cabinet.md, decision 0040). Materials and shaders are made from it once,
 * so a change takes effect when the page loads again. `?graphics=` wins over the stored choice, for tools.
 */
export const GRAPHICS = ['full', 'light', 'lightest'] as const;
export type Graphics = (typeof GRAPHICS)[number];
export const GRAPHICS_KEY = 'rs.graphics';

export const cleanGraphics = (v: string | null): Graphics => GRAPHICS.find((g) => g === v) ?? 'full';

function active(): Graphics {
  // tools and tests run without a page
  if (typeof location === 'undefined') return 'full';
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(GRAPHICS_KEY);
  } catch {
    /* storage is blocked */
  }
  return cleanGraphics(new URLSearchParams(location.search).get('graphics') ?? stored);
}
/** what this page is drawn with */
export const graphics = active();
/** clear coats, grain, flakes, contact shadows and images in the lacquer */
export const DETAIL = graphics === 'full';
/** the hall behind the machine and the neighbours */
export const SURROUNDINGS = graphics !== 'lightest';
