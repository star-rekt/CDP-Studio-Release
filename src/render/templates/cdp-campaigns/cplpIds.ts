/** The brand page's shared content ids (Cplp.tsx draws them, edit/feed.ts finds their plan):
 *  `cplp/<scope>/<module>/<slot>`, module one of billboard, callout-N, card-N. */
// The scope only ("all", a category): a second callout's id has no phase in it, the first's does.
export const cplpRoot = (assetId: string) => `cplp/${assetId.split('/')[1] ?? 'all'}`;
export const cplpIndex = (assetId: string) => Number(/\/v(\d+)(?:\/|$)/.exec(assetId)?.[1] ?? 1);
/** The module an asset is, from its id (whose first segment is its format). */
export const cplpModule = (assetId: string) => {
  const format = assetId.split('/')[0];
  return format === 'brand-billboard' ? 'billboard' : /^cplp-callout/.test(format) ? `callout-${cplpIndex(assetId)}`
    : format === 'cplp-card' ? `card-${cplpIndex(assetId)}` : undefined;
};
export const CPLP_FORMATS = new Set(['brand-billboard', 'cplp-callout', 'cplp-callout-mobile', 'cplp-card']);

/** Paid social is one ad in three sizes (the user, 2026-11-12): the 1x1, 4x5 and 9x16 share one design
 *  and one content (`paid/<scope>/<slot>`); the IG Story is a bucket of its own, frame by frame. */
/** The homepage card in its two sizes (the user, 2026-12-10): one creative -- a brief asking for an HP card gets both,
 *  filled alike, and the designer keeps either. */
export const HP_SIZES = new Set(['hp-card', 'hp-card-4x3']);
export const PAID_SIZES = new Set(['paid-social-1x1', 'paid-social-4x5', 'paid-social-9x16']);
export const paidRoot = (assetId: string) => `paid/${assetId.split('/').slice(1).join('/')}`;
/** The content an asset shares with others (a paid size with its set, a CPLP module with its desktop
 *  or mobile twin), or nothing. */
export const sharedRootOf = (assetId: string) => {
  const format = assetId.split('/')[0], m = cplpModule(assetId);
  return PAID_SIZES.has(format) ? paidRoot(assetId) : m ? `${cplpRoot(assetId)}/${m}` : undefined;
};
