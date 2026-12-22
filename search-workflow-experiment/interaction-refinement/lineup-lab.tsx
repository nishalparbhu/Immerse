import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { Premiere } from '../../src/prototypes/premiere/app';
import { Action } from '../../src/prototypes/shared-homepages/components';
import { focusKey, focusOn } from '../../src/prototypes/shared-homepages/spatial';
import { GlassSearch } from '../../src/ui/liquid-glass';
import { airing, clock, day, fullName, halfHour, SceneArt, slotAt, stations } from './lineup-sample';
import type { Airing, Station } from './lineup-sample';

const views = [
  ['grid', 'Timetable', 'Scan across time and down the channel list.'],
  ['dial', 'Channels', 'Pick a station and read its running order.'],
  ['wall', 'Poster wall', 'See the same moment across every channel.'],
  ['surf', 'Surf', 'Flip channels with ↑ ↓ and step through time with ← →.'],
  ['genre', 'Collections', 'Filter by genre and browse sideways through each shelf.'],
  ['compare', 'Compare', 'Line up two or three stations and plan your evening.'],
] as const;
type View = typeof views[number][0];
const params = new URLSearchParams(location.search);
export const lineupView = views.find(([id]) => id === params.get('lineup'))?.[0];
const layers = [{
  value: 'stations', label: 'Channels', icon: <span>#</span>,
  items: stations.map(c => ({ value: String(c.number), label: c.number + '  ' + fullName(c), keywords: [fullName(c)] })),
}];
const first = stations[0];
const offsets = (start: number, length: number) => Array.from({ length }, (_, i) => start + i);
const genres = [...new Set(stations.map(c => c.genre))];
const stopFor = (c: Station, slot: number) => 'air-' + c.number + '-' + slot;
const screen = () => ({
  mobile: matchMedia('(max-width:760px)').matches,
  tv: params.get('device') === 'tv' || matchMedia('(min-width:1600px) and (min-height:850px)').matches,
});

function Mark({ c }: { c: Station }) {
  return <span className="air-mark"><b style={{color:c.color}}>{c.number}</b><span>{c.name}<small>{c.region}</small></span></span>;
}

function Artwork({ show }: { show: Airing }) {
  return <SceneArt scene={show.c.scene} variant={show.index}/>;
}

export function LineupLab({ initial, rail }: { initial: View; rail: (mobile: boolean, tv: boolean) => ReactNode }) {
  const [view, setView] = useState(initial);
  const [size, setSize] = useState(screen);
  const [now, setNow] = useState(Date.now);
  const live = slotAt(now);
  const [anchor, setAnchor] = useState<number>();
  const slot = anchor ?? live;
  const [channel, setChannel] = useState(first);
  const [pins, setPins] = useState([first, stations[5], stations[7]]);
  const [filter, setFilter] = useState('All');
  const [preview, setPreview] = useState<Airing>();
  const [detail, setDetail] = useState<Airing>();
  const [panel, setPanel] = useState<'views' | 'find' | 'pick'>();
  const [digits, setDigits] = useState('');
  const [playing, setPlaying] = useState(false);
  const [saved, setSaved] = useState<number[]>([]);
  const returnPoint = useRef({ key: '', top: 0 });
  const target = useRef('');
  const hoverTimer = useRef<number>(0);
  const [scrolled, setScrolled] = useState(false);
  const selected = airing(channel, slot, now);
  const hovered = detail ?? preview;
  const current = hovered ? airing(hovered.c, hovered.slot, now) : selected;
  const label = views.find(([key]) => key === view)![1];
  const activeStop = stopFor(channel, slot);
  const overlay = panel || detail;
  const position = (time: number) => day(time, now) + ' · ' + clock(time);

  useEffect(() => {
    const resize = () => setSize(screen());
    const scroll = () => setScrolled(window.scrollY > 165);
    const tick = window.setInterval(() => {
      const time = Date.now();
      if (slotAt(time) !== live && anchor === undefined && !overlay && !playing) {
        if (focusKey() === activeStop) target.current = stopFor(channel, slotAt(time));
        setPreview(undefined);
      }
      setNow(time);
    }, 10000);
    window.addEventListener('scroll', scroll);
    window.addEventListener('resize', resize);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(hoverTimer.current);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', resize);
    };
  }, [live, anchor, overlay, playing, activeStop, channel]);

  useLayoutEffect(() => {
    if (playing) return;
    if (target.current) {
      const key = target.current;
      target.current = '';
      if (key === 'find') document.querySelector<HTMLInputElement>('.air-find input')?.focus();
      else if (key === 'restore') {
        window.scrollTo(0, returnPoint.current.top);
        focusOn(returnPoint.current.key, false) || focusOn(activeStop);
      } else focusOn(key) || focusOn(activeStop);
    }
  });

  useEffect(() => {
    if (size.tv) {
      document.documentElement.dataset.remote = 'true';
      focusOn(activeStop);
    }
  }, []);

  function inspect(show: Airing) {
    window.clearTimeout(hoverTimer.current);
    setPreview(show);
  }

  function hover(show: Airing) {
    return {
      onFocus: () => {
        inspect(show);
        setChannel(show.c);
      },
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType !== 'mouse') return;
        window.clearTimeout(hoverTimer.current);
        hoverTimer.current = window.setTimeout(() => inspect(show), 155);
      },
      onPointerLeave: () => window.clearTimeout(hoverTimer.current),
    };
  }

  function tune(c: Station, time: number, focus = true) {
    window.clearTimeout(hoverTimer.current);
    const next = Math.min(live + 95, Math.max(live - 48, time));
    setChannel(c);
    setAnchor(next === live ? undefined : next);
    setPreview(undefined);
    setDigits('');
    setPanel(undefined);
    setDetail(undefined);
    if (view === 'compare' && !pins.includes(c)) setPins([c, ...pins.slice(0, 2)]);
    if (filter !== c.genre) setFilter('All');
    if (focus) {
      if (next === slot && c === channel && !overlay && !digits) focusOn(stopFor(c, next));
      else target.current = stopFor(c, next);
    }
  }

  function step(delta: number) {
    tune(stations[(stations.indexOf(channel) + delta + stations.length) % stations.length], slot);
  }

  function enter(next: typeof panel, show?: Airing) {
    window.clearTimeout(hoverTimer.current);
    if (!overlay) {
      returnPoint.current = { key: focusKey(), top: scrollY };
      history.pushState({ lineupPanel: true }, '');
    }
    window.scrollTo(0, 0);
    setPanel(next);
    setDetail(show);
    target.current = next === 'find' ? 'find' : next === 'views' ? 'mode-' + view : next === 'pick' ? 'pin-' + channel.number : 'air-back';
  }

  function dismiss() {
    if (history.state?.lineupPanel) history.back();
    else closePanel();
  }

  function closePanel() {
    target.current = 'restore';
    setPanel(undefined);
    setDetail(undefined);
  }

  useEffect(() => {
    if (playing) return;
    const restore = () => {
      if (overlay) closePanel();
      const id = new URLSearchParams(location.search).get('lineup');
      const previous = views.find(([key]) => key === id);
      if (previous && previous[0] !== view) {
        setView(previous[0]);
        if (previous[0] === 'compare' && !pins.includes(channel)) setPins([channel, ...pins.slice(0,2)]);
      }
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [overlay, playing, view, pins, channel]);

  function choose(c: Station, mode = view) {
    const url = new URL(location.href);
    url.searchParams.set('lineup', mode);
    history.replaceState(null, '', url);
    if (mode === 'compare' && !pins.includes(c)) setPins([c, ...pins.slice(0,2)]);
    setView(mode);
    tune(c, slot);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (!digits) return;
    const match = stations.find(c => c.number === Number(digits));
    const timer = window.setTimeout(() => match ? choose(match) : setDigits(''), match ? 250 : 1900);
    return () => window.clearTimeout(timer);
  }, [digits]);

  const back = () => {
    if (digits) setDigits('');
    else if (overlay) dismiss();
    else if (view === 'surf' && focusKey() === activeStop) focusOn('air-views');
    else if (slot !== live) tune(channel, live);
    else if (focusKey() !== 'nav-guide') focusOn('nav-guide');
    else return false;
    return true;
  };

  return <div className="premiere-comparison revised-premiere interaction-preview air-shell" data-nav="rail" data-tile="wide" data-composition="split" data-page="lineup" data-tv={size.tv}>
    <link rel="stylesheet" href="lineup.css"/>
    <Premiere extension={{
      header: rail(size.mobile, size.tv), initial: activeStop, pageFocus: overlay ? 'air-back' : activeStop,
      leftRailHome: 'nav-guide', sideNavigation: true, inlinePlayback: true, back,
      onPlaybackChange: setPlaying, metadata: () => null,
      playbackArtwork: item => <div className="air-broadcast"><SceneArt scene={item.artwork as Station['scene']} variant={current.index}/></div>,
      remote: key => {
        if (document.activeElement instanceof HTMLInputElement) {
          if (key === 'ArrowDown' && document.activeElement.getAttribute('aria-expanded') !== 'true') return focusOn('find-101');
          return false;
        }
        if (/^[0-9]$/.test(key)) {
          setDigits(value => value.length >= 3 ? key : value + key);
          return true;
        }
        if (digits && key === 'Enter') {
          const c = stations.find(c => c.number === Number(digits));
          if (c) choose(c);
          return true;
        }
        if (overlay) return false;
        if (key === 'ChannelUp' || key === 'ChannelDown' || key === 'PageUp' || key === 'PageDown') {
          step(key.endsWith('Up') ? 1 : -1);
          return true;
        }
        if (key === 'F3' || key === 'Search' || key === '/') { enter('find'); return true; }
        if (key === 'Home') { tune(channel, live); return true; }
        if (key === 'MediaPlay' || key === 'MediaPlayPause') {
          document.querySelector<HTMLElement>('[data-stop="air-watch"]')?.click();
          return true;
        }
        if (view === 'grid' && preview && focusKey() === stopFor(preview.c, preview.slot)) {
          if (key === 'ArrowUp' || key === 'ArrowDown') {
            const next = stations[stations.indexOf(preview.c) + (key === 'ArrowUp' ? -1 : 1)];
            if (next) return focusOn(stopFor(next, preview.slot));
            return key === 'ArrowUp' ? focusOn('air-now') : true;
          }
          if (key === 'ArrowRight' && preview.slot === slot + (size.mobile ? 1 : 2)) {
            tune(preview.c, preview.slot + 1);
            return true;
          }
          if (key === 'ArrowLeft' && preview.slot === slot - (size.mobile ? 0 : 1)) {
            tune(preview.c, preview.slot - 1);
            return true;
          }
        }
        if (view === 'surf' && focusKey() === activeStop && key.startsWith('Arrow')) {
          if (key === 'ArrowUp' || key === 'ArrowDown') step(key === 'ArrowUp' ? -1 : 1);
          else tune(channel, slot + (key === 'ArrowLeft' ? -1 : 1));
          return true;
        }
        return false;
      },
      page: ({play}) => {
        function watch(show: Airing) {
          if (show.playable) play(show.item, { title: show.item.title, position: 'Simulation · ' + fullName(show.c) + ' · ' + (show.live ? 'Live' : 'Catch-up · 00:00') });
        }
        function controls(show: Airing) {
          return <div className="air-actions">
            <Action id="air-watch" primary={show.playable} disabled={!show.playable} run={() => watch(show)}>{show.action}</Action>
            {!detail && <Action id="air-info" run={() => enter(undefined, show)}>Details</Action>}
            {detail && <Action id="air-save" active={saved.includes(show.c.number)} run={() => setSaved(saved.includes(show.c.number)
              ? saved.filter(n => n !== show.c.number) : [...saved, show.c.number])}>{saved.includes(show.c.number) ? '★ Favourite' : '☆ Favourite'}</Action>}
          </div>;
        }
        function feature(show: Airing) {
          return <section className="air-feature">
            <Artwork show={show}/>
            <div className="air-copy">
              <div className="air-meta"><span className={show.live ? 'air-live' : ''}>{show.status}</span> <span>{show.c.number} · {fullName(show.c)}</span> <span>{!show.live && day(show.slot, now)+' · '}{show.item.detail}</span>
                {show.live && <span>{Math.ceil(((show.slot+1)*halfHour - now)/60000)} min left</span>}</div>
              <h2>{show.item.title}</h2>
              <p>{show.item.summary}</p>
              {detail && <p>{day(show.slot, now)} · 30 min · {show.c.genre} · English</p>}
              {controls(show)}
            </div>
          </section>;
        }
        function cell(c: Station, time: number, art = false) {
          const show = airing(c, time, now);
          const key = stopFor(c, time);
          return <div key={key} className="air-cell" data-state={show.status} {...hover(show)}>
            <Action id={key} className="air-tile" name={fullName(c) + ', ' + show.item.title + ', ' + show.item.detail + ', ' + show.status}
              run={() => enter(undefined, show)}>
              <span className="air-tile-body">
                {art && <Artwork show={show}/>}
                <span className="air-text">
                  {art && <Mark c={c}/>}
                  <strong>{show.item.title}</strong>
                  <small>{clock(time)} · {show.status}</small>
                  {view === 'dial' && <span>{show.item.summary}</span>}
                </span>
                {show.live && <span className="air-progress" style={{width:(now / halfHour - live)*100+'%'}}/>}
              </span>
            </Action>
          </div>;
        }
        function station(c: Station) {
          const show = airing(c, live, now);
          return <div className="air-station" {...hover(show)}>
            <Action id={'station-'+c.number} run={() => enter(undefined, show)}><Mark c={c}/></Action>
          </div>;
        }
        function content() {
          switch (view) {
            case 'grid': {
              const times = size.mobile ? [slot, slot + 1] : offsets(slot - 1, 4);
              return <div className="air-table">
                <div className="air-row air-times"><span>Channel</span>{times.map(t => <span key={t}>{clock(t)}</span>)}</div>
                {stations.map(c => <div className="air-row" key={c.number}>{station(c)}{times.map(t => cell(c, t))}</div>)}
              </div>;
            }
            case 'dial':
              return <div className="air-dial">
                <div className="air-directory">{stations.map(c => <Action id={'dial-'+c.number} key={c.number} active={channel === c}
                  run={() => channel === c ? enter(undefined, airing(c, live, now)) : tune(c, slot)}><Mark c={c}/></Action>)}</div>
                <div className="air-agenda">
                  {station(channel)}
                  {offsets(slot - 1, 9).map(t => cell(channel, t))}
                </div>
                {!size.mobile && feature(current)}
              </div>;
            case 'wall':
              return <div className="air-wall">{stations.map(c => cell(c, slot, true))}</div>;
            case 'surf':
              return <div className="air-surf" onFocus={e => {
                if (e.target.closest('.air-flip')) setPreview(undefined);
              }}>
                <div className="air-flip">
                  <Action id="previous-station" run={() => step(-1)}>↑ Channel</Action>
                  <Action id={activeStop} run={() => enter(undefined, selected)}><Mark c={channel}/></Action>
                  <Action id="next-station" run={() => step(1)}>↓ Channel</Action>
                </div>
                {feature(current)}
                <div className="air-neighbours">{[-1, 1].map(n => <div key={n} {...hover(airing(channel,slot+n,now))}>
                  <Action id={'adjacent-'+n} run={() => enter(undefined, airing(channel,slot+n,now))}>
                    <span><small>{n < 0 ? 'Previous' : 'Next'} · {clock(slot+n)} · {airing(channel,slot+n,now).status}</small>{airing(channel, slot+n, now).item.title}</span>
                  </Action>
                </div>)}</div>
              </div>;
            case 'genre':
              return <>
                <div className="air-filters">{['All', ...genres].map(g => <Action key={g} id={'filter-'+g} active={filter === g} run={() => {
                  if (g !== 'All') tune(stations.find(c => c.genre === g)!, slot, false);
                  setFilter(g);
                }}>{g}</Action>)}</div>
                {genres.filter(g => filter === 'All' || filter === g).map(g => <section key={g} className="air-shelf">
                  <h2>{g}</h2><div>{stations.filter(c => c.genre === g).map(c => cell(c, slot, true))}</div>
                </section>)}
              </>;
            case 'compare':
              return <>
                <div className="air-select"><h2>My line-up</h2><Action id="edit-pins" run={() => enter('pick')}>Choose channels</Action></div>
                <div className="air-compare">{pins.map(c => <div key={c.number}>
                  {station(c)}{offsets(slot, 6).map(t => cell(c, t, t === slot))}
                </div>)}</div>
              </>;
          }
        }
        function picker() {
          if (panel === 'views') return <div className="air-modes">{views.map(([id, title, hint], i) =>
            <Action id={'mode-'+id} active={view === id} key={id} run={() => choose(channel, id)}>
              <span><b>0{i+1}</b><strong>{title}</strong><small>{hint}</small></span>
            </Action>)}</div>;
          if (panel === 'find' || panel === 'pick') {
            const pick = panel === 'pick';
            return <>
              {pick ? <p>Choose up to three channels. Deselect one to make room.</p> :
                <div className="air-find"><GlassSearch className="w-full" layers={layers} placeholder="Channel name or number" label="Channel name or number"
                  onAction={item => choose(stations.find(c => String(c.number) === item.value)!)} empty="No matching channels"/></div>}
              <div className="air-list">{[...stations].sort((a,b) => Number(stations.some(s => s.name === b.name && saved.includes(s.number))) - Number(stations.some(s => s.name === a.name && saved.includes(s.number)))).map(c =>
                <Action key={c.number} id={panel+'-'+c.number} active={pick ? pins.includes(c) : c === channel}
                  disabled={pick && (pins.includes(c) ? pins.length === 1 : pins.length === 3)}
                  run={() => {
                    if (!pick) return choose(c);
                    const next = pins.includes(c) ? pins.filter(p => p !== c) : [...pins, c];
                    setPins(next);
                    if (!next.includes(channel)) setChannel(next[0]);
                  }}><Mark c={c}/>{saved.includes(c.number) && ' ★'}{pick && pins.includes(c) && ' ✓'}</Action>)}</div>
            </>;
          }
          if (detail) return <div className="air-detail">{feature(current)}
            <h2>On {fullName(current.c)}</h2>
            <div className="air-related">{[-1,1].map(n => {
              const other = airing(current.c, current.slot+n, now);
              return <Action key={n} id={'related-'+n} run={() => enter(undefined, other)}>
                <span><small>{n < 0 ? 'Before' : 'After'} · {position(other.slot)}</small>{other.item.title} · {other.status}</span>
              </Action>;
            })}</div>
          </div>;
        }
        return <div className={'air-lab air-view-'+view} data-overlay={!!overlay}>
          {digits && <output className="air-number">{digits} · {stations.find(c => c.number === Number(digits))?.name ??
            (stations.some(c => String(c.number).startsWith(digits)) ? 'Channel' : 'No channel')}</output>}
          {overlay ? <>
            <header className="air-head"><Action id="air-back" run={dismiss}>{panel === 'pick' ? 'Done' : '← Back'}</Action>
              <h1>{detail ? 'Programme details' : panel === 'find' ? 'Find a channel' : panel === 'pick' ? 'Compare channels' : 'Guide views'}</h1></header>
            {picker()}
          </> : <>
            <header className="air-head">
              <h1>TV Guide</h1>
              <Action id="air-views" name={'Guide views · '+label} run={() => enter('views')}>{label} ▾</Action>
              <Action id="air-search" icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>} run={() => enter('find')}>Find channel</Action>
              <div className="air-time">
                <Action id="air-yesterday" name="Previous day" disabled={slot <= live-48} run={() => tune(channel,slot-48)}>−1d</Action>
                <Action id="air-earlier" name="Earlier" disabled={slot <= live-48} run={() => tune(channel,slot-1)}>‹</Action>
                <strong>{position(slot)}</strong>
                <Action id="air-later" name="Later" disabled={slot >= live+95} run={() => tune(channel,slot+1)}>›</Action>
                <Action id="air-tomorrow" name="Next day" disabled={slot >= live+95} run={() => tune(channel,slot+48)}>+1d</Action>
                <Action id="air-now" active={slot === live} run={() => tune(channel, live)}>Now</Action>
              </div>
            </header>
            {view !== 'surf' && (view !== 'dial' || size.mobile) && feature(current)}
            {content()}
            {scrolled && <div className="air-return"><Action id="air-top" run={() => { window.scrollTo(0,0); focusOn('air-now',false); }}>↑ Timeline</Action></div>}
          </>}
        </div>;
      }
    }}/>
  </div>;
}
