/** One content, placed per asset: the paid social set (1x1, 4x5, 9x16) shares its words, its picture and logo
 *  choices and its look under one id (`paid/...`, cplpIds.ts), but where things sit -- a move, a size, a turn, a
 *  photo's crop and smart placement's own -- belongs to each size. Inside this lens the components keep using the
 *  shared ids; position reads and writes go to the asset's own ids instead. The first render and the design choice
 *  stay in parity; moving a component on one size moves it there only. */
import { useMemo, type ReactNode } from 'react';
import { Ctx, FRESH_PIC, useEdits, type Api, type Edits, type Pic } from './store';

/** A photo's placement, as opposed to which photo it is and how it looks. */
const PLACE = ['x', 'y', 'scale', 'auto', 'autoFor', 'autoV', 'autoClean', 'autoTough', 'follow', 'autoSig'] as const;
/** Where a photo sits before anyone places it on a size: centred, at the design's fit. */
const UNPLACED = { x: FRESH_PIC.x, y: FRESH_PIC.y, scale: FRESH_PIC.scale };

export function lens(api: Api, shared: string, own: string): Api {
  const under = (id: string) => id === shared || id.startsWith(`${shared}/`);
  const map = (id: string) => under(id) ? own + id.slice(shared.length) : id;
  const back = (id: string) => shared + id.slice(own.length);
  const mine = (id: string) => id === own || id.startsWith(`${own}/`);
  // Positions: the shared ids show this asset's own entries (and never another size's).
  const placed = <T,>(all: Record<string, T>) => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(all)) if (!under(k)) out[k] = v;
    for (const [k, v] of Object.entries(all)) if (mine(k)) out[back(k)] = v;
    return out;
  };
  const pic: Record<string, Pic> = {};
  for (const [k, v] of Object.entries(api.edits.pic)) if (!mine(k)) pic[k] = v;
  for (const [k, v] of Object.entries(api.edits.pic)) {
    if (!mine(k)) continue;
    const name = back(k), content = { ...(pic[name] ?? {}) } as Pic;
    for (const f of PLACE) delete (content as Record<string, unknown>)[f];
    const placement = Object.fromEntries(PLACE.filter(f => f in v).map(f => [f, (v as Record<string, unknown>)[f]]));
    pic[name] = { ...FRESH_PIC, ...content, ...placement } as Pic;
  }
  // A shared photo nobody has placed on this size yet: its content, no other size's crop.
  for (const k of Object.keys(pic)) if (under(k) && !(map(k) in api.edits.pic)) {
    const content = { ...pic[k] } as Record<string, unknown>;
    for (const f of PLACE) delete content[f];
    pic[k] = { ...FRESH_PIC, ...content, ...UNPLACED } as Pic;
  }
  const edits: Edits = { ...api.edits, move: placed(api.edits.move), size: placed(api.edits.size), pic };
  return {
    ...api, edits,
    nudge: (id, dx, dy) => api.nudge(map(id), dx, dy),
    resize: (id, s) => api.resize(map(id), s),
    setPic: (id, p) => {
      if (!under(id)) return api.setPic(id, p);
      const placement = Object.fromEntries(Object.entries(p).filter(([f]) => (PLACE as readonly string[]).includes(f)));
      const content = Object.fromEntries(Object.entries(p).filter(([f]) => !(PLACE as readonly string[]).includes(f)));
      if (Object.keys(content).length) api.setPic(id, content as Partial<Pic>);
      if (Object.keys(placement).length) api.setPic(map(id), placement as Partial<Pic>);
    },
    reset: id => { api.reset(id); if (under(id)) api.reset(map(id)); },
  };
}

/** The lens over its children, when `shared` is given (a paid size); otherwise the edits as they are. */
export function PlaceLens({ shared, own, children }: { shared?: string; own: string; children: ReactNode }) {
  const api = useEdits();
  const value = useMemo(() => shared ? lens(api, shared, own) : api, [api, shared, own]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
