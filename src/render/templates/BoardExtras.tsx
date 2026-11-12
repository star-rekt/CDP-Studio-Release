/** Theme-derived treatments for deliverables without a framed example on a
 * linked page. They deliberately reuse that campaign's own photograph,
 * palette and component language instead of drawing from another board. */
import type { SheetAsset } from '../../sheet/types';
import { Editable, Ground } from '../../edit/Editable';
import { Picture } from '../../edit/Picture';
import { Media } from '../../edit/Media';
import { ZONE_LIST, photoFor } from '../../model/compose';
import { stack } from '../../fonts';
import { fitText, measureAndFit, measuredContract } from '../../model/textContracts';
import { fitText as siteFitText } from './siteTextContracts';

const ink = '#333', orange = '#f14222';
/** The campaign's colour on its site formats. */
export const SITE_ACCENT = '#79ac41';
const text = (size:number, extra?:React.CSSProperties):React.CSSProperties => ({
  fontFamily:stack('Quiet Sans'),fontSize:size,lineHeight:1,fontWeight:800,...extra,
});

function ThemePicture({asset,style}: {asset:SheetAsset;style:React.CSSProperties}) {
  const zone = ZONE_LIST.find(z=>z.id===asset.media.photo) ?? photoFor('hike',0);
  return <Picture id={`${asset.id}/photo`} zone={zone} style={style} />;
}

export function DerivedTile({asset}: {asset:SheetAsset}) {
  const [w,h] = asset.size;
  return <Ground id={`${asset.id}/fill`} className="sheet" style={{width:w,height:h,position:'relative',overflow:'hidden',
    background:'#24241b'}}>
    <ThemePicture asset={asset}
      style={{position:'absolute',inset:0,width:w,height:h}} />
    <div style={{position:'absolute',inset:0,pointerEvents:'none',
      background:'linear-gradient(90deg,#111b 0%,#1115 55%,transparent 100%)'}} />
    {(() => {
      const label = asset.scope.category || asset.label || 'CATEGORY';
      // A wrapped second line here has nothing stopping it from growing
      // down into the CTA pinned near the bottom -- shrink to one line
      // instead of letting a long category name wrap into it.
      // Measure the UPPERCASE form: this font's capital glyphs render
      // noticeably wider than the mixed-case source string once CSS
      // `text-transform: uppercase` is applied -- measuring the source
      // string as typed understated the real rendered width by ~28%.
      const font = { family: stack('Quiet Sans'), weight: 800 };
      const opts = { widthBudget: w * .78, fontMax: 118, fontMin: 36 };
      const fontSize = measureAndFit(label.toUpperCase(), font, opts);
      return <Editable id={`${asset.id}/category`} fit={measuredContract('board.category', font, opts)} style={{position:'absolute',left:65,top:h*.42,
        ...text(fontSize, {color:'#fff',textTransform:'uppercase',whiteSpace:'nowrap'})}}>{label}</Editable>;
    })()}
    {(() => { const cta = asset.copy.cta || 'Shop Now';
      const fit = fitText(cta, 'section.cta', { widthBudget: w * .6, fontMax: 34 });
      const { fontSize } = fit;
      return <div style={{position:'absolute',left:70,bottom:39,display:'inline-block'}}>
        <Media id={`${asset.id}/cta/mark`} src="/graphics/pill-tile.svg"
          fill={SITE_ACCENT} style={{position:'absolute',inset:0}} />
        <Editable id={`${asset.id}/cta`} fit={fit.contract} style={{position:'relative',
          ...text(fontSize!,{color:'#fff',padding:'15px 23px',whiteSpace:'nowrap'})}}>{cta}</Editable>
      </div>; })()}
  </Ground>;
}

/** `design`: the shared design chosen (templates/variants.ts siteDesign) --
 *  the affiliate link's row or bar, the mobile hero's cream or photo -- in
 *  this campaign's colours. */
export function DerivedSite({asset,design}: {asset:SheetAsset;design?:string}) {
  const [w,h] = asset.size;
  const accent = SITE_ACCENT;
  if (asset.format==='text-link' && design==='row') {
    // The affiliate link as a row (the Flash board's design), in this campaign's colour and copy.
    const message = asset.scope.topic
      || (asset.copy.qualifier?.match(/\b\d+\+/)
      ? `Buy ${asset.copy.qualifier.match(/\b\d+\+/)![0]} eligible items, save an extra ${(asset.copy.offer || '20% off').toLowerCase()}.`
      : `${asset.copy.lead || 'EXTRA'} ${asset.copy.offer || '20% OFF'} on select gear.`);
    const cta = `${asset.copy.cta || 'Shop Now'} →`;
    // A flex row with no fixed widths on either child: a long message and a
    // long CTA have nothing stopping them from pushing each other off the
    // 1200-wide canvas (clipped by .sheet's own overflow:hidden, not shrunk).
    const msgFit = siteFitText(message, 'banner.message', { widthBudget: w * .72, fontMax: 31, fontMin: 20 });
    const { fontSize: msgSize } = msgFit;
    const ctaFit = siteFitText(cta, 'section.cta', { widthBudget: w * .2, fontMax: 31, fontMin: 18 });
    const { fontSize: ctaSize } = ctaFit;
    return <Ground id={`${asset.id}/fill`} className="sheet" style={{width:w,height:h,
      background:'#fff',display:'flex',alignItems:'center',justifyContent:'center',
      gap:18,padding:'0 24px',color:ink}}>
      <Editable id={`${asset.id}/message`} fit={msgFit.contract} style={text(msgSize!,{fontWeight:400,whiteSpace:'nowrap'})}>
        {message}
      </Editable>
      <Editable id={`${asset.id}/cta`} fit={ctaFit.contract} style={text(ctaSize!,{color:accent,
        textDecoration:'underline',whiteSpace:'nowrap'})}>
        {cta}</Editable>
    </Ground>;
  }
  if (asset.format==='logo-strip') return <Ground id={`${asset.id}/fill`} className="sheet" style={{width:w,height:h,
    background:accent,display:'flex',alignItems:'center',justifyContent:'space-around',
    padding:Math.min(20,w*.03)}}>
    {['the-north-face','patagonia','mountain-hardwear','osprey'].map((brand,n)=><Media
      key={brand} id={`${asset.id}/brand/${n}`} src={`/logos/brand-${brand}.svg`}
      alt={brand} style={{width:w*.20,height:h*.65,objectFit:'contain'}} />)}
  </Ground>;
  const cream = design==='cream';
  if (asset.format==='hero-mobile') return <Ground id={`${asset.id}/fill`} className="sheet" style={{width:w,height:h,
    position:'relative',overflow:'hidden',background:cream?'#f5ecdf':'#282820'}}>
    <ThemePicture asset={asset}
      style={{position:'absolute',left:0,top:cream?h*.48:0,width:w,height:cream?h*.52:h}} />
    {!cream && <div style={{position:'absolute',inset:0,pointerEvents:'none',
      background:'linear-gradient(180deg,#0005,transparent 46%,#0009)'}} />}
    {(() => { const urgency = asset.copy.marquee || asset.copy.eyebrow || 'LIMITED TIME';
      const fit = fitText(urgency, 'hero.urgency', { widthBudget: w - 48, fontMax: 25 });
      const { fontSize } = fit;
      return <Editable id={`${asset.id}/urgency`} fit={fit.contract} style={{position:'absolute',left:24,top:26,
        ...text(fontSize!,{color:cream?accent:'#fff',letterSpacing:2,whiteSpace:'nowrap'})}}>{urgency}</Editable>; })()}
    <Editable id={`${asset.id}/offer`} style={{position:'absolute',left:20,top:cream?83:h*.52,
      ...text(cream?65:68,{color:cream?ink:'#fff',whiteSpace:'pre-line',maxWidth:w-34})}}>
      {asset.scope.topic || `${asset.copy.lead || 'EXTRA'}\n${asset.copy.offer || '20% OFF'}`}
    </Editable>
    {(() => { const cta = asset.copy.cta || 'Shop Now';
      const fit = fitText(cta, 'hero.cta', { widthBudget: w * .5, fontMax: 25 });
      const { fontSize } = fit;
      return <div style={{position:'absolute',left:22,top:cream?h*.35:h*.81,display:'inline-block'}}>
        <Media id={`${asset.id}/cta/mark`} src="/graphics/pill-soft.svg"
          fill={cream?ink:orange} style={{position:'absolute',inset:0}} />
        <Editable id={`${asset.id}/cta`} fit={fit.contract} style={{position:'relative',
          ...text(fontSize!,{color:'#fff',padding:'17px 24px',whiteSpace:'nowrap'})}}>{cta}</Editable>
      </div>; })()}
  </Ground>;
  const small = w<500;
  const bg = asset.format==='compact-mobile' ? ink : accent;
  const offer = asset.scope.topic || `${asset.copy.lead || 'EXTRA'} ${asset.copy.offer || '20% OFF'}`;
  const message = asset.copy.marquee && /END/i.test(asset.copy.marquee)
    ? `${asset.copy.marquee}: ${offer}` : offer;
  const cta = asset.copy.cta || 'Shop Now';
  const msgFit = fitText(message, 'bar.message',
    { widthBudget: w * .6, fontMax: small ? 22 : 38, fontMin: small ? 14 : 22 });
  const { fontSize: msgSize } = msgFit;
  const ctaFit = fitText(cta, 'section.cta',
    { widthBudget: w * .25, fontMax: small ? 18 : 32, fontMin: 14 });
  const { fontSize: ctaSize } = ctaFit;
  return <Ground id={`${asset.id}/fill`} className="sheet" style={{width:w,height:h,background:bg,color:'#fff',
    display:'flex',alignItems:'center',justifyContent:'center',gap:small?7:24,
    padding:small?'0 10px':'0 40px'}}>
    <Editable id={`${asset.id}/message`} fit={msgFit.contract} style={text(msgSize!,{whiteSpace:'nowrap'})}>{message}</Editable>
    <Editable id={`${asset.id}/cta`} fit={ctaFit.contract} style={text(ctaSize!,
      {textDecoration:'underline',whiteSpace:'nowrap'})}>{cta}</Editable>
  </Ground>;
}
