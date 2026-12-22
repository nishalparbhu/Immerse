import { useState } from 'react';
import type { CSSProperties } from 'react';
import { art } from '../../src/prototypes/shared-homepages/catalogue';
import { NeutralGlass, Tabs } from '../../src/prototypes/shared-homepages/components';
import { spatial } from '../../src/prototypes/shared-homepages/spatial';
import { GlassButton, GlassCard, GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuTrigger, GlassPopover, GlassPopoverContent, GlassPopoverTrigger } from '../../src/ui/liquid-glass';
import { GlassLayer } from '../../src/ui/vendor/liquid-glass/glass-layer';
import { NavigationIcon } from './navigation-icons';

const strategies = [
  { value: 'smart', label: 'Recommended first' },
  { value: 'groups', label: 'Audio groups' },
  { value: 'manual', label: 'Choose once' },
] as const;
type Strategy = (typeof strategies)[number]['value'];
const copies = [
  { id: 'a', height: 1080, quality: '1080p', audio: 'English', subtitles: 'English', format: 'Stereo' },
  { id: 'b', height: 2160, quality: '4K', audio: 'English', subtitles: 'French', format: '5.1 audio' },
  { id: 'c', height: 2160, quality: '4K', audio: 'French', subtitles: 'English', format: '5.1 audio' },
  { id: 'd', height: 720, quality: '720p', audio: 'English', subtitles: 'English', format: 'Stereo' },
  { id: 'e', height: 1080, quality: '1080p', audio: 'Spanish', subtitles: '', format: 'Stereo' },
];
type Copy = (typeof copies)[number];
const summary = (copy: Copy) => `${copy.quality} · ${copy.audio} audio · ${copy.subtitles ? copy.subtitles + ' subtitles' : 'No subtitles'}`;

function Preference({ label, value, values, pick }: { label: string; value: string; values: string[]; pick: (value: string) => void }) {
  return <label className="version-preference"><span>{label}</span><GlassDropdownMenu>
    <GlassDropdownMenuTrigger className="trial-action" data-stop={label} aria-label={`${label}, ${value}`}>{value}<span aria-hidden="true">⌄</span></GlassDropdownMenuTrigger>
    <GlassDropdownMenuContent>{values.map(option => <GlassDropdownMenuItem key={option} onSelect={() => pick(option)} aria-current={option === value || undefined}>
      {option}{option === value && <span aria-hidden="true">✓</span>}
    </GlassDropdownMenuItem>)}</GlassDropdownMenuContent>
  </GlassDropdownMenu></label>;
}

export function VersionLab({ initial, home }: { initial: string; home: string }) {
  const [strategy, setStrategy] = useState<Strategy>(strategies.find(option => option.value === initial)?.value ?? 'smart');
  const [language, setLanguage] = useState('English');
  const [minimum, setMinimum] = useState('1080p');
  const [remembered, setRemembered] = useState<Copy>();
  const [message, setMessage] = useState('');
  const [details, setDetails] = useState(false);
  const floor = parseInt(minimum, 10);
  const compare = (a: Copy, b: Copy) =>
    Number(b.audio === language) - Number(a.audio === language) ||
    Number(b.subtitles === language) - Number(a.subtitles === language) || b.height - a.height;
  const ordered = copies.toSorted(compare);
  const matches = ordered.filter(copy => copy.height >= floor);
  const recommended = matches[0] ?? ordered[0];
  const watching = (copy: Copy) => setMessage(`Would play ${summary(copy)}.`);
  const picked = strategy === 'manual' ? remembered : recommended;
  const pickStrategy = (next: Strategy) => { setStrategy(next); setDetails(false); setMessage(''); };
  const list = (options: Copy[]) => <ul className="version-options">{options.map(copy => <li key={copy.id}>
    <div><strong>{copy.quality}</strong><span>{copy.audio} audio {copy.subtitles && `· ${copy.subtitles} subtitles`}</span><small>{copy.format}</small></div>
    <GlassButton pull={false} className="trial-action trial-primary lab-watch" data-stop={`play-${copy.id}`} onClick={() => { if (strategy === 'manual') setRemembered(copy); watching(copy); }}
      aria-label={`Play ${summary(copy)}`}>{strategy === 'manual' && remembered?.id === copy.id ? 'Play saved' : 'Play'}</GlassButton>
  </li>)}</ul>;
  return <NeutralGlass.Provider value={true}><main className="interaction-preview component-lab" onKeyDown={(event) => {
    if ((event.target as HTMLElement).closest('[role=menu]')) return;
    spatial(event.nativeEvent, () => {
      if (!details) return false;
      setDetails(false);
      event.currentTarget.querySelector<HTMLElement>('[data-stop="detail-versions"]')?.focus();
      return true;
    }, () => 'versions-prototypes:' + strategies.findIndex(option => option.value === strategy), event.currentTarget);
  }}>
    <header className="version-heading"><a href={home} data-stop="lab-home">Immerse</a><h1>Playback versions</h1></header>
    <Tabs id="versions-prototypes" title="Version selection prototypes" options={strategies} value={strategy} pick={pickStrategy} />
    <div className="version-preferences">
      <Preference label="Preferred audio and subtitles" value={language} values={['English', 'French', 'Spanish']} pick={setLanguage} />
      <Preference label="Minimum quality" value={minimum} values={['720p', '1080p', '2160p']} pick={setMinimum} />
    </div>
    <div className="version-comparison">
      <GlassCard className="version-example">
        <img src={art('train')} alt="" />
        <h2>The Last Local</h2>
        <p>As the last train leaves the harbour, two passengers realise they’re headed home for very different reasons.</p>
        <div className="version-buttons">
          {picked ? <GlassButton data-stop="details-watch" className="trial-action trial-primary lab-watch" onClick={() => watching(picked)}>Watch</GlassButton> :
            <GlassButton data-stop="details-watch" className="trial-action trial-primary lab-watch" onClick={() => setDetails(true)}>Choose a version</GlassButton>}
          <GlassButton data-stop="detail-versions" onClick={() => setDetails(!details)} aria-expanded={details}>Versions</GlassButton>
        </div>
        <small>{picked ? summary(picked) : 'Choose a copy once for this title.'}</small>
      </GlassCard>
      <GlassCard className="version-example version-choices">
        <h2>{details ? 'Versions' : 'Quick play from a title'}</h2>
        {details ? strategy === 'groups' ? <>
          <h3>{language} audio</h3>{list(ordered.filter(copy => copy.audio === language))}
          <h3>{language} subtitles</h3>{list(ordered.filter(copy => copy.audio !== language && copy.subtitles === language))}
          <h3>Other copies</h3>{list(ordered.filter(copy => copy.audio !== language && copy.subtitles !== language))}
        </> : <>
          <p>{strategy === 'smart' ? 'Preferred audio first, then preferred subtitles, among copies that meet the quality minimum.' : 'Watch uses the copy you pick here the next time you open this title.'}</p>
          {list(strategy === 'smart' ? [...matches, ...ordered.filter(copy => copy.height < floor)] : ordered)}
        </> : <>
          <p>{strategy === 'smart' ? 'Go straight to the recommended copy. Open Versions to see why or pick another.' :
            strategy === 'groups' ? 'Quick play follows your defaults. Open Versions to compare preferred audio, preferred subtitles, and other copies.' :
              'The first play lets you choose. Once you pick a copy, the next play uses it.'}</p>
          <div className="version-buttons">
            <GlassButton data-stop="quick-watch" className="trial-action trial-primary lab-watch" icon={<NavigationIcon name="play" />} iconPosition="start"
              onClick={() => picked ? watching(picked) : setDetails(true)}>{picked ? 'Watch' : 'Choose a version'}</GlassButton>
            <GlassButton data-stop="quick-versions" onClick={() => setDetails(true)}>Versions</GlassButton>
          </div>
        </>}
        <p className="version-feedback" role="status">{message}</p>
      </GlassCard>
    </div>
  </main></NeutralGlass.Provider>;
}

export function FrostLab({ home }: { home: string }) {
  const [message, setMessage] = useState('');
  return <main className="interaction-preview component-lab">
    <header className="version-heading"><a href={home}>Immerse</a><h1>Button finishes</h1></header>
    <div className="frost-comparison" style={{ '--frost-art': `url(${art('tide')})` } as CSSProperties}>
      {['Current glass', 'Frosted glass'].map((variant, index) => <section key={variant} data-frost={index === 1 || undefined}>
        <h2>{variant}</h2>
        <div className="version-buttons">
          {[['Watch', 'play'], ['Details', 'info'], ['Favorite', 'heart']].map(([label, icon]) => <span className="frost-control" key={label} data-glass-host="">
            {index === 1 && <GlassLayer blur={14} tint={.24} swell={false} />}
            <GlassButton size="lg" className={label === 'Watch' ? 'trial-action trial-primary lab-watch' : 'trial-action'} iconPosition="start"
              icon={<NavigationIcon name={icon as 'play' | 'info' | 'heart'} />} onClick={() => setMessage(`${variant} · ${label}`)}>{label}</GlassButton>
          </span>)}
          <span className="frost-control" data-glass-host="">
            {index === 1 && <GlassLayer blur={14} tint={.24} swell={false} />}
            <GlassPopover tempo="quick"><GlassPopoverTrigger className="trial-action">More</GlassPopoverTrigger>
              <GlassPopoverContent side="top" over="edge">Add to favorites</GlassPopoverContent>
            </GlassPopover>
          </span>
        </div>
      </section>)}
    </div>
    <p className="version-feedback" role="status">{message}</p>
  </main>;
}
