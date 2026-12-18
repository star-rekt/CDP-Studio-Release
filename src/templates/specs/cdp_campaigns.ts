/** CDP Campaigns — Backcountry brand campaigns: emails, landing pages, PLP
 *  cards, stories and feed ads, several designs of each from five CDP boards
 *  (Picture Organic, Rossignol, Patagonia, POC, Cardiff).
 *
 *  Compiled by the template lab (template-lab/, outside the repo, with
 *  cdp-formats.json naming each frame's format): every frame drawn from its
 *  board (FigmaLayers), the parts a designer edits as slots. The frames live
 *  in src/render/templates/cdp-campaigns/ (designs.ts lists them); notes in
 *  docs/templates/cdp-campaigns.md. Dev only for now.
 *
 *  Formats the boards have no frame for use the class vocabulary below
 *  (carried over from SAC's Bump 2 template).
 */
import type { TemplateSpec } from '../schema';
import { CLASS_OF } from '../schema';
import { DESIGNS } from '../../render/templates/cdp-campaigns/designs';

const spec: TemplateSpec = {
  id: 'cdp_campaigns', name: 'CDP Campaigns', type: 'cdp',
  groundedIn: 'BC26_0377 CDP Picture Winter is better shared',
  figma: { fileKey: 'DsjO8k1F6V8TlVRlTOPYpp', nodeId: '1:5327' },
  why: 'A brand campaign: five CDP boards compiled whole, several designs per '
     + 'asset type, so a CDP brief picks designs, not a redraw.',
  accent: '#F14222',

  classes: {
    hero: { ground: 'cream-grain', photo: 'collage', copyAt: 'left', urgency: 'caps',
            offer: 'single', offerScale: 0.105, register: 'display', code: true,
            button: 'pill-charcoal', closing: 'none', tone: 'ink' },

    social: { ground: 'cream-grain', photo: 'window', copyAt: 'left', urgency: 'caps',
              offer: 'lead-over', offerScale: 0.115, register: 'display', code: true,
              button: 'pill-charcoal', closing: 'wordmark', tone: 'ink',
              accent: '#79AC41' },

    tile: { ground: 'accent-grain', photo: 'none', copyAt: 'centre', urgency: 'none',
            offer: 'single', offerScale: 0.26, register: 'display', code: false,
            button: 'none', closing: 'none', tone: 'cream' },

    bar: { ground: 'cream-grain', photo: 'none', copyAt: 'centre', urgency: 'none',
           offer: 'single', offerScale: 0.14, register: 'sentence', code: false,
           button: 'none', closing: 'none', tone: 'ink' },

    badge: { ground: 'white', photo: 'none', copyAt: 'left', urgency: 'none',
             offer: 'single', offerScale: 0.10, register: 'sentence', code: false,
             button: 'none', closing: 'none', tone: 'ink' },

    strip: { ground: 'cream-grain', photo: 'none', copyAt: 'centre', urgency: 'none',
             offer: 'single', offerScale: 0.08, register: 'sentence', code: false,
             button: 'none', closing: 'brand-strip', tone: 'ink' },

    email: { ground: 'cream-grain', photo: 'window', copyAt: 'left', urgency: 'caps',
             offer: 'single', offerScale: 0.174, register: 'display', code: true,
             button: 'pill-charcoal', closing: 'none', tone: 'ink',
             accent: '#79AC41' },
  },

  formats: {
    cb: { ground: 'accent-grain', tone: 'cream', offerScale: 0.22 },
    'text-banner': { ground: 'white', copyAt: 'left', register: 'display',
                     offerScale: 0.22 },
    'text-banner-mobile': { ground: 'white', copyAt: 'left', register: 'display',
                            offerScale: 0.30 },
    'compact-mobile': { ground: 'charcoal', tone: 'cream', register: 'display',
                        offerScale: 0.44 },
    'pdp-badging-mock': { ground: 'ink', tone: 'cream' },
    'plp-badging-mock': { ground: 'photo-bleed', tone: 'cream' },
  },
  // The boards' own deliverables, at the size of their first design.
  // (Not the section sources: an email takes those as sections, they're no asset of their own.)
  own: [...new Set(DESIGNS.map(d => d.format))].filter(f => !(f in CLASS_OF) && f !== 'email-section')
    .map(format => ({ format, size: DESIGNS.find(d => d.format === format)!.size.map(Math.round) as [number, number] }))
    // The homepage card: coded (HpCard.tsx), at the board's 2x1 card frame size.
    .concat([{ format: 'hp-card', size: [2628, 1314] }, { format: 'hp-card-4x3', size: [1232, 1304] }, { format: 'brand-billboard', size: [1440, 480] },
      { format: 'secondary-email', size: [1200, 665] },
      // The brand page's modules (Cplp.tsx), at ContentStack's sizes; a callout -- the CPLP page -- is its Card Hero in the
      // LP's template (cplpPage.ts), the LP's width and the page's height.
      { format: 'cplp-callout', size: [1280, 6404] }, { format: 'cplp-callout-mobile', size: [360, 7283] },
      { format: 'cplp-card', size: [1440, 480] },
      // A PLP card's files for the web team, beside its two mocks (PlpFiles.tsx: Blake Hedges's PLP card spec).
      { format: 'plp-card-files', size: [1758, 2214] }]),
};

export default spec;
