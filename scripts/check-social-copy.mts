// Every social says something different (src/sheet/socialCopy.ts): which socials get copy of their own written -- a story
// frame or the paid post that would repeat another's line -- and which keep theirs (the first to show a line; a frame
// the brief scripts; a paid post with the brief's own copy).   node scripts/vite-run.mjs scripts/check-social-copy.mts
import { socialNeeds } from '../src/sheet/socialCopy';
import type { Sheet } from '../src/sheet/types';
import type { Content } from '../src/model/briefContent';

const asset = (id: string, format: string, title: string, body = '') => ({ id, format, variant: 'layout-1', scope: {}, copy: { title, body } });
const sheet = (assets: ReturnType<typeof asset>[], text: Record<string, string> = {}) =>
  ({ templateId: 'cdp_campaigns', brief: { text: 'A brief.' }, assets, edits: { text } }) as unknown as Sheet;
const story = (n: number, t: string, l = '') => asset(`paid-social-story/concept-${n}/base`, 'paid-social-story', t, l);
const paid = (t: string, l = '') => ['1x1', '4x5', '9x16'].map(s => asset(`paid-social-${s}/all/launch/base`, `paid-social-${s}`, t, l));
const content = (copy: Content['copy'] = []) => ({ brand: 'Dynafit', products: [], copy }) as unknown as Content;
const got = (s: Sheet, c: Content, composed = true) => socialNeeds(s, c, composed).want.map(w => w.kind === 'story' ? `story ${w.frame}` : 'paid').join(', ') || 'none';

const cases: [string, string, string][] = [
  ['every frame and the post the same', got(sheet([story(1, 'Radical Pro.', 'Shop boots'), story(2, 'Radical Pro.', 'Shop boots'), story(3, 'Radical Pro.', 'Shop boots'), ...paid('Radical Pro.', 'Shop boots')]), content()), 'story 2, story 3, paid'],
  ['all different already', got(sheet([story(1, 'A', 'a'), story(2, 'B', 'b'), story(3, 'C', 'c'), ...paid('D', 'd')]), content()), 'none'],
  ['a new headline but the same line', got(sheet([story(1, 'A', 'same'), story(2, 'B', 'same')]), content()), 'story 2'],
  ['an empty frame', got(sheet([story(1, 'A', 'a'), story(2, '', '')]), content()), 'story 2'],
  ['frames the brief scripts alike: kept', got(sheet([story(1, 'Shop Now', 'x'), story(2, 'Shop Now', 'x')]),
    content([{ text: 'Shop Now', role: 'headline', for: 'story', part: 'Frame 1' }, { text: 'Shop Now', role: 'headline', for: 'story', part: 'Frame 2' }] as Content['copy'])), 'none'],
  ['the paid post\'s own copy (the brief\'s): kept', got(sheet([story(1, 'A', 'a'), ...paid('A', 'a')]),
    content([{ text: 'A', role: 'headline', for: 'paid-social' }] as Content['copy'])), 'none'],
  ['a paid post nothing gave copy (not composed): written', got(sheet([story(1, 'A', 'a'), ...paid('B', 'b')]), content(), false), 'paid'],
  ['a line typed on a frame counts, not the asset\'s copy', got(sheet([story(1, 'A', 'a'), story(2, 'A', 'a')], { 'paid-social-story/concept-2/base/headline': 'Typed', 'paid-social-story/concept-2/base/line': 'typed' }), content()), 'none'],
];
let bad = 0;
for (const [what, have, want] of cases) if (have !== want) { bad++; console.log(`FAIL ${what}: ${have} (want ${want})`); }
console.log(bad ? `check:social-copy FAILED: ${bad} of ${cases.length}` : `check:social-copy: ${cases.length} cases -- every social says something different, the brief's own kept`);
process.exitCode = bad ? 1 : 0;
