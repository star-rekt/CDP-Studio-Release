/** CDP's social layouts and formats (Social.tsx draws them), apart from the drawing so the
 *  pickers (variants.ts) can list them without loading the editor. */
export const SOCIAL_FORMATS = new Set(['paid-social-story', 'paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16']);

export const SOCIAL_LAYOUTS = [
  { id: 'layout-1', name: 'Full-bleed photo, caption, link' },
  { id: 'layout-2', name: 'Framed photo' },
  { id: 'layout-3', name: 'Headline over a photo' },
  { id: 'layout-4', name: 'Product on a light photo' },
  { id: 'layout-5', name: 'Product on torn paper' },
] as const;

/** What each layout draws (Social.tsx), in the containers' vocabulary (src/sheet/contracts.ts): its slots, by the
 *  ids Social.tsx gives them (`<asset>/<slot>`). The same at every paid size and on a story. check:section-draw holds
 *  this list to Social.tsx. */
export const SOCIAL_CONTAINERS: Record<(typeof SOCIAL_LAYOUTS)[number]['id'], { slot: string; kind: string }[]> = {
  'layout-1': [{ slot: 'background/photo', kind: 'background-photo' }, { slot: 'brand/0', kind: 'logo' }, { slot: 'headline', kind: 'headline' },
    { slot: 'line', kind: 'line' }, { slot: 'cta', kind: 'button' }],
  'layout-2': [{ slot: 'background/photo', kind: 'background-photo' }, { slot: 'frame/photo', kind: 'photo' }, { slot: 'brand/0', kind: 'logo' },
    { slot: 'headline', kind: 'headline' }, { slot: 'line', kind: 'line' }, { slot: 'cta', kind: 'button' }],
  'layout-3': [{ slot: 'background/photo', kind: 'background-photo' }, { slot: 'brand/0', kind: 'logo' }, { slot: 'headline', kind: 'headline' },
    { slot: 'line', kind: 'line' }, { slot: 'cta', kind: 'button' }],
  'layout-4': [{ slot: 'ground/photo', kind: 'texture' }, { slot: 'headline', kind: 'headline' }, { slot: 'line', kind: 'line' },
    { slot: 'product/photo', kind: 'product-cutout' }, { slot: 'brand/0', kind: 'logo' }, { slot: 'cta', kind: 'button' }],
  'layout-5': [{ slot: 'background/photo', kind: 'background-photo' }, { slot: 'headline', kind: 'headline' }, { slot: 'line', kind: 'line' },
    { slot: 'panel/photo', kind: 'texture' }, { slot: 'product/photo', kind: 'product-cutout' }, { slot: 'brand/0', kind: 'logo' }, { slot: 'cta', kind: 'button' }],
};

/** The brand page's modules' designs (Cplp.tsx). */
export const CPLP_MODULE_DESIGNS: Record<string, { id: string; name: string }[]> = {
  'cplp-callout': [{ id: 'image-right', name: 'Card Hero · image right' }, { id: 'image-left', name: 'Card Hero · image left' }],
  'cplp-callout-mobile': [{ id: 'image-top', name: 'Card Hero · mobile' }],
  'cplp-card': [{ id: 'text', name: 'Category card · on Sandstone' }, { id: 'photo', name: 'Category card · on a photo' }],
};
