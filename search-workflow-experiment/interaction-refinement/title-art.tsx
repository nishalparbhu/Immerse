import { useState } from 'react';
import { art } from '../../src/prototypes/shared-homepages/catalogue';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { NavigationIcon } from './navigation-icons';
import { Skeleton } from './loading-skeleton';
import { brandChannelLogo } from './channel-logo';

const decoded = new Set<string>();

export function TitleArt({ item, className, eager }: { item: Programme; className?: string; eager?: boolean }) {
  const source = item.imageUrl || (item.artwork && art(item.artwork));
  const channel = item.kind === 'live' || item.kind === 'replay';
  const logos = channel ? [item.channelLogo, item.channelLogoFallback, brandChannelLogo(item.channel || item.title)] : [];
  return <Artwork key={JSON.stringify([source, logos])} source={source} logos={logos}
    kind={item.kind === 'movies' ? 'movie' : 'tv'} className={className} eager={eager} />;
}

function Artwork({ source, logos, kind, className = '', eager }: {
  source?: string; logos: (string | undefined)[]; kind: 'movie' | 'tv'; className?: string; eager?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<string>();
  const image = [source, ...logos].find((url) => url && !failed.includes(url));
  const ready = image && (loaded === image || decoded.has(image));
  const state = image ? logos.includes(image) ? 'channel-logo' : 'image' : kind;
  return <span className={'picture ' + className} data-title-art={state} aria-hidden="true">
    {image ? <><img key={image} src={image} width="768" height="512" alt="" decoding="async"
      loading={className || eager ? 'eager' : 'lazy'} data-art-loading={!ready || undefined}
      onLoad={(event) => {
        const artwork = event.currentTarget;
        const markReady = () => {
          if (decoded.size >= 1500) decoded.delete(decoded.values().next().value!);
          decoded.add(image);
          setLoaded(image);
        };
        if (typeof artwork.decode === 'function') void artwork.decode().then(markReady, markReady);
        else markReady();
      }} onError={() => { decoded.delete(image); setFailed((previous) => [...previous, image]); }} />{!ready && <Skeleton className="title-art-loading" />}</>
      : <span className="title-art-icon">{kind === 'movie'
        ? <span className="tile-clapperboard" data-icon="clapperboard" /> : <NavigationIcon name="guide" />}</span>}
  </span>;
}
