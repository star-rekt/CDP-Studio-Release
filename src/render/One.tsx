/** One asset, drawn. The single place that decides which renderer an asset
 *  gets, so the studio view and the screenshot the judge looks at cannot be
 *  two different pictures of the same thing. */
import { useContext, useMemo } from 'react';
import { EmailBody } from './Email';
import { AssetView } from './Asset';
import type { Doc } from '../model/compose';
import type { TemplateSpec } from '../templates/spec';
import type { Template } from '../templates/registry';
import type { SheetAsset } from '../sheet/types';
import { Cdp, cdpHas } from './templates/cdp-campaigns/Cdp';
import { emailVariant, siteDesign } from '../templates/variants';
import { BadgingMock, CampaignBanner, GlobalText } from './templates/SiteCommerce';
import { BoardHero } from './templates/BoardHero';
import { HalftoneTile } from './templates/HalftoneTile';
import { DerivedSite, DerivedTile, SITE_ACCENT } from './templates/BoardExtras';
import { useEdits, graphicSlot } from '../edit/store';
import { Media } from '../edit/Media';
import { Movable } from '../edit/Editable';
import { SuggestedImage } from '../edit/Picture';
import { BriefFiles, FeedCtx, briefFeed } from '../edit/feed';
import { plpDesktopOf } from './templates/cdp-campaigns/PlpFiles';
import { matchImage } from '../model/matchImage';
import { CustomBoard, CustomTexts, addDroppedCustomMedia } from './CustomBoard';

type Props = { asset: SheetAsset; doc: Doc; template: Template; outlook: TemplateSpec };

export function One(props: Props) {
  const api = useEdits();
  const graphics = api.edits.graphics?.[props.asset.id] ?? [];
  // A custom board draws its own text layers; any other asset has them over it.
  const texts = props.asset.custom ? [] : api.edits.customText?.[props.asset.id] ?? [];
  const files = useContext(BriefFiles);
  // The brief's files dealt into the slots (briefFeed). (A PLP card's files: dealt as its desktop card is, so the file
  // and the mock show one picture.)
  const feed = useMemo(() => files?.files.length ? briefFeed(api.library, files.files, files.order, props.asset.format === 'plp-card-files' ? plpDesktopOf(props.asset.id) : props.asset.id, files.reads, files.assign, files.photoOrder, files.gifAssign) : null,
    [files, api.library, props.asset.id, props.asset.format]);
  const base = <FeedCtx.Provider value={feed}><SuggestedImage.Provider value={matchImage(props.asset, api.library)}>
    <OneBase {...props} />
  </SuggestedImage.Provider></FeedCtx.Provider>;
  if (!graphics.length && !texts.length) return base;
  return <div className="layered-sheet"
    onDragOver={props.asset.custom ? e => e.preventDefault() : undefined}
    onDrop={props.asset.custom ? e => { void addDroppedCustomMedia(props.asset, api, e); } : undefined}
    style={{ position:'relative', width:props.asset.size[0],
      height: props.asset.custom ? props.asset.size[1] : undefined,
      overflow: props.asset.custom ? 'hidden' : undefined }}>
    {base}
    {graphics.map(layer => {
      const slot = graphicSlot(props.asset.id, layer);
      return <Movable key={layer.id} id={`${slot}/group`}
        style={{ position:'absolute', left:layer.left, top:layer.top,
          width:layer.width, height:layer.height, zIndex:50 }}>
        <Media id={slot} src={layer.src} alt={layer.name}
          style={{ width:layer.width, height:layer.height, objectFit:'contain' }} />
      </Movable>;
    })}
    {texts.length > 0 && <CustomTexts assetId={props.asset.id} />}
  </div>;
}

function OneBase({ asset, doc, template, outlook }: Props) {
  if (asset.custom) return <CustomBoard asset={asset} />;
  const i = asset.scope.send ? doc.sends.findIndex(s => s.id === asset.scope.send) : -1;
  // CDP Campaigns: every format its boards have, the board design chosen for the asset.
  if (outlook.id === 'cdp_campaigns' && cdpHas(asset.format))
    return <Cdp asset={asset} design={asset.format === 'email-body' && i >= 0
      ? emailVariant('cdp_campaigns', asset.variant, i)?.id : asset.variant} />;
  if (asset.format === 'email-body' && i >= 0) {
    const heroSpec = template.formats.find(f => f.format === 'email-hero');
    const heroAsset: SheetAsset = heroSpec ? {
      ...asset, id: `${asset.id}/hero`, format: 'email-hero', size: heroSpec.size,
      sections: undefined,
    } : asset;
    const hero = heroSpec
      ? <AssetView spec={heroSpec} asset={heroAsset} template={outlook} />
      : undefined;
    return <EmailBody doc={doc} i={i} hero={hero} />;
  }
  if (asset.format === 'hero-desktop')
    return <BoardHero asset={asset} />;
  // The small formats the templates draw differently: the design chosen, in this campaign's colours.
  const design = siteDesign(outlook.id, asset.format, asset.variant);
  if (asset.format === 'cplp-tile') return design === 'halftone'
    ? <HalftoneTile asset={asset} colour={SITE_ACCENT} />
    : <DerivedTile asset={asset} />;
  if (['hero-mobile','logo-strip','compact-mobile','text-banner',
       'text-banner-mobile','text-link'].includes(asset.format))
    return <DerivedSite asset={asset} design={design} />;
  if (asset.format === 'cb')
    return <CampaignBanner asset={asset} />;
  if (asset.format === 'gt')
    return <GlobalText asset={asset} />;
  if (asset.format === 'pdp-badging-mock' || asset.format === 'plp-badging-mock')
    return <BadgingMock asset={asset} />;
  const spec = template.formats.find(f => f.format === asset.format);
  return spec
    ? <AssetView spec={spec} asset={asset} template={outlook} />
    : <div className="gap">no measured geometry for {asset.format}</div>;
}
