/** Every CDP asset type drawn by code rather than from a board -- its designs and what each draws, in the containers'
 *  vocabulary (src/sheet/contracts.ts), and where its slots live (the id its component gives them). check:section-draw
 *  holds each list to its component's code, so what the app is read to hold is what it draws. The board-drawn types
 *  (email, LP, PLP card, secondary email) are read off their boards. */
import { SOCIAL_FORMATS, SOCIAL_LAYOUTS, SOCIAL_CONTAINERS } from './socialLayouts';
import { PAID_SIZES, paidRoot, cplpRoot, cplpIndex } from './cplpIds';

export type CodedContainer = { slot: string; kind: string };
export type CodedTemplate = { file: string; designs: { id: string; name: string; containers: CodedContainer[] }[];
  /** The id its slots hang off (`<root>/<slot>`): the asset's own, or the content it shares. */
  root: (assetId: string, format: string) => string };

const C = (slot: string, kind: string): CodedContainer => ({ slot, kind });
const own = (assetId: string) => assetId;
const social: CodedTemplate = { file: 'Social.tsx', designs: SOCIAL_LAYOUTS.map(l => ({ id: l.id, name: l.name, containers: SOCIAL_CONTAINERS[l.id] })),
  root: (assetId, format) => PAID_SIZES.has(format) ? paidRoot(assetId) : assetId };
const callout = (id: string, name: string) => ({ id, name, containers: [C('image/photo', 'photo'), C('brand/0', 'logo'), C('eyebrow', 'eyebrow'), C('headline', 'headline'),
  C('line', 'line'), C('cta', 'button'), C('cta-2', 'button')] });

export const CODED: Record<string, CodedTemplate> = {
  ...Object.fromEntries([...SOCIAL_FORMATS].map(f => [f, social])),
  'hp-card': { file: 'HpCard.tsx', root: own, designs: [{ id: 'base', name: 'Homepage card', containers: [C('background/photo', 'background-photo'),
    C('brand/0', 'logo'), C('headline', 'headline'), C('line', 'line'), C('cta', 'button')] }] },
  // The 4:3 card (HpCard.tsx CdpHpCard43): its photo, then its words and button under it.
  'hp-card-4x3': { file: 'HpCard.tsx', root: own, designs: [{ id: 'base', name: 'Homepage card · 4:3', containers: [C('photo', 'photo'),
    C('headline', 'headline'), C('line', 'line'), C('cta', 'button')] }] },
  'brand-billboard': { file: 'Cplp.tsx', root: a => `${cplpRoot(a)}/billboard`, designs: [{ id: 'base', name: 'Billboard',
    containers: [C('background/photo', 'background-photo'), C('brand/0', 'logo'), C('line', 'line')] }] },
  'cplp-callout': { file: 'Cplp.tsx', root: a => `${cplpRoot(a)}/callout-${cplpIndex(a)}`, designs: [callout('image-right', 'Card Hero · image right'), callout('image-left', 'Card Hero · image left')] },
  'cplp-callout-mobile': { file: 'Cplp.tsx', root: a => `${cplpRoot(a)}/callout-${cplpIndex(a)}`, designs: [callout('image-top', 'Card Hero · mobile')] },
  'cplp-card': { file: 'Cplp.tsx', root: a => `${cplpRoot(a)}/card-${cplpIndex(a)}`, designs: [
    { id: 'text', name: 'Category card · on Sandstone', containers: [C('label', 'button')] },
    { id: 'photo', name: 'Category card · on a photo', containers: [C('background/photo', 'background-photo'), C('label', 'button')] }] },
  'text-banner': { file: 'Banners.tsx', root: own, designs: [{ id: 'base', name: 'Text banner', containers: [C('headline', 'headline'), C('cta', 'button')] }] },
  'text-banner-mobile': { file: 'Banners.tsx', root: own, designs: [{ id: 'base', name: 'Text banner · mobile', containers: [C('headline', 'headline'), C('cta', 'button')] }] },
  gt: { file: 'Banners.tsx', root: own, designs: [{ id: 'base', name: 'GT banner', containers: [C('brand/0', 'logo'), C('headline', 'headline'), C('cta', 'button')] }] },
};
