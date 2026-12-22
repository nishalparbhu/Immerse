import { useEffect, useState } from 'react';
import { Action, Signal, Surface } from '../../src/prototypes/shared-homepages/components';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { focusOn, remoteKey } from '../../src/prototypes/shared-homepages/spatial';
import { TitleArt } from './title-art';
import { channelForNumber } from './guide-channel-number';
import { GuideScheduleTools } from './tv-guide-recipe-tools';
import { guideChannels, guideDays, guideDayLabels as days, guideDirections, guideEntries, guideTimes, guideUsesRecipe } from './tv-guide-trial-data';
import type { GuideChannel, GuideDay, GuideDirection, GuideEntry } from './tv-guide-trial-data';

const status = { live: 'On now', next: 'Upcoming', replay: 'Catch-up', expired: 'Replay unavailable' };
const stepNames = guideTimes.slice(0, -1);
const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

function focusGuide(id: string) {
  requestAnimationFrame(() => focusOn(id));
}

function channelInDay(entries: GuideEntry[], channel: GuideChannel, slot: number) {
  return entries.find(entry => entry.station === channel && entry.slot === slot);
}

function Program({ entry, active, artwork, examine, choose }: {
  entry: GuideEntry; active: boolean; artwork?: boolean; examine: () => void; choose: () => void;
}) {
  return <button type="button" className="guide-trial-program" data-state={entry.state} data-selected={active || undefined}
    data-stop={entry.item.id} aria-label={entry.item.title + ', ' + entry.station.name + ', ' + entry.item.detail + ', ' + status[entry.state]}
    onFocus={examine} onPointerEnter={event => { if (event.pointerType === 'mouse' && matchMedia('(min-width: 761px)').matches) examine(); }}
    onClick={choose}>
    {artwork && <TitleArt item={entry.item} />}
    <span className="guide-trial-program-copy">
      <span className="guide-trial-time">{entry.item.detail}</span>
      <strong>{entry.item.title}</strong>
      <span className="guide-trial-program-state">{status[entry.state]}</span>
    </span>
  </button>;
}

function Preview({ entry, show, play }: {
  entry?: GuideEntry; show: (item: Programme) => void; play: (item: Programme) => void;
}) {
  return <aside className="guide-trial-preview" aria-label="Programme preview">
    <Surface className="guide-trial-preview-card">
      {entry ? <>
        <TitleArt item={entry.item} />
        <div className="guide-trial-preview-copy">
          <div className="guide-trial-preview-top"><span>{entry.station.number} · {entry.station.name}</span>
            {entry.state === 'live' ? <Signal>Live</Signal> : <span>{status[entry.state]}</span>}
          </div>
          <h2>{entry.item.title}</h2>
          <div className="guide-trial-meta">{entry.item.detail} · {entry.station.language}</div>
          <p>{entry.item.summary}</p>
          <div className="guide-trial-actions">
            {(entry.state === 'live' || entry.state === 'replay') &&
              <Action id="guide-trial-watch" primary run={() => play(entry.item)}>{entry.state === 'live' ? 'Watch live' : 'Play catch-up'}</Action>}
            <Action id="guide-trial-details" run={() => show(entry.item)}>Details</Action>
          </div>
        </div>
      </> : <div className="guide-trial-preview-copy">
        <h2>Programme listings unavailable</h2>
        <p>Try another channel or day. A missing listing can’t be played from this preview.</p>
      </div>}
    </Surface>
  </aside>;
}

export function TVGuideTrial({ direction, tv, show, play }: {
  direction: GuideDirection; tv: boolean; show: (item: Programme) => void; play: (item: Programme) => void;
}) {
  const [day, setDay] = useState<GuideDay>(0);
  const [slot, setSlot] = useState(2);
  const [channel, setChannel] = useState<GuideChannel>(guideChannels[0]);
  const [pointed, setPointed] = useState<string>();
  const [number, setNumber] = useState('');
  const [pendingDigits, setPendingDigits] = useState(false);
  const [keypad, setKeypad] = useState(false);
  const [feedback, setFeedback] = useState('');
  const entries = guideEntries.filter(entry => entry.date === day);
  const stationPreview = (station: GuideChannel) => direction === 'replay'
    ? entries.find(entry => entry.station === station && entry.state === 'replay')
    : channelInDay(entries, station, slot);
  const preview = entries.find(({ item }) => item.id === pointed) ?? stationPreview(channel);
  const name = guideDirections[direction];
  const canFilterTime = direction === 'browse' || direction === 'remote';
  const dayAction = (next: GuideDay) => {
    setDay(next);
    setPointed(undefined);
    setFeedback('');
  };

  function tune(value: string) {
    setPendingDigits(false);
    const found = channelForNumber(guideChannels, value);
    if (!found) { setFeedback(value ? 'No channel matches ' + value + '.' : 'Enter a channel number.'); return; }
    setChannel(found);
    setKeypad(false);
    const target = stationPreview(found);
    setPointed(target?.item.id);
    setFeedback('Jumped to ' + found.number + ' · ' + found.name + '.');
    focusGuide(target?.item.id ?? 'guide-channel-' + found.number);
  }

  function addDigit(digit: string) {
    setNumber(value => (value + digit).slice(0, 4));
    setFeedback('');
  }

  useEffect(() => {
    if (!tv) return;
    function keys(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
        !document.querySelector('.guide-trial')?.getClientRects().length ||
        (event.target instanceof HTMLInputElement)) return;
      const key = remoteKey(event);
      if (/^\d$/.test(key) && !event.repeat) {
        event.preventDefault();
        event.stopPropagation();
        setNumber(value => pendingDigits ? (value + key).slice(0, 4) : key);
        setPendingDigits(true);
        setFeedback('');
        return;
      }
      if (key === 'Enter' && pendingDigits && !keypad) {
        event.preventDefault();
        event.stopPropagation();
        tune(number);
      } else if (key === 'Escape' && keypad) {
        event.preventDefault();
        event.stopPropagation();
        setKeypad(false);
        focusGuide('guide-keypad-toggle');
      }
    }
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  });

  function chooseStation(station: GuideChannel) {
    setChannel(station);
    const item = stationPreview(station);
    setPointed(item?.item.id);
  }

  function chooseTime(next: number) {
    setSlot(next);
    setPointed(undefined);
  }

  function backToNow() {
    dayAction(0);
    chooseTime(2);
    if (guideUsesRecipe) focusGuide('guide-schedule-day');
  }

  function programme(entry: GuideEntry, artwork = false) {
    return <Program key={entry.item.id} entry={entry} artwork={artwork} active={preview?.item.id === entry.item.id}
      examine={() => setPointed(entry.item.id)} choose={() => {
        setChannel(entry.station);
        setPointed(entry.item.id);
        focusGuide('guide-trial-details');
      }} />;
  }

  function stationButton(station: GuideChannel) {
    return <button key={station.number} type="button" className="guide-trial-station" data-channel={station.number}
      data-stop={'guide-channel-' + station.number} aria-pressed={station === channel}
      onFocus={() => chooseStation(station)} onClick={() => chooseStation(station)}>
      <span>{station.number}</span><strong>{station.name}</strong>
    </button>;
  }

  const channels = direction === 'station' || direction === 'remote' ? [channel] : guideChannels;
  const columns = direction === 'timeline' ? stepNames : day === 0 ? ['Now', 'Next'] : [guideTimes[2], guideTimes[3]];
  const gallery = channels.flatMap(station => {
    const item = channelInDay(entries, station, slot);
    return item ? [item] : [];
  });
  const replayEntries = entries.filter(entry => entry.state === 'replay');

  return <section className="guide-trial" data-guide-variant={direction} data-page-patterns={guideUsesRecipe || undefined} data-guide-tv={tv || undefined} aria-labelledby="guide-trial-title">
    <header className="guide-trial-heading">
      <div><span className="guide-trial-kicker">{name.title} · Fixture preview</span><h1 id="guide-trial-title">TV Guide</h1>{!guideUsesRecipe && <p>{name.description}</p>}</div>
      {!guideUsesRecipe && <div className="guide-trial-clock"><span>Guide time</span><strong>19:45</strong></div>}
    </header>
    <div className="guide-trial-toolbar">
      {guideUsesRecipe ? <GuideScheduleTools day={day} select={dayAction} now={backToNow} showReturn={day !== 0 || slot !== 2} /> :
      <div className="guide-trial-dates" role="group" aria-label="Guide day">
        {guideDays.map(value => <Action key={value} id={'guide-day-' + value} active={day === value} run={() => dayAction(value)}>{days[value]}</Action>)}
        <Action id="guide-now" run={backToNow}>Back to now</Action>
      </div>}
      <form className="guide-trial-tune" aria-label="Find by channel number" onSubmit={event => { event.preventDefault(); tune(number); }}>
        <label className="guide-trial-number"><span>Channel number</span><input data-stop="guide-number" inputMode="numeric"
          value={number} placeholder="e.g. 108" maxLength={4} onChange={event => { setNumber(event.target.value.replace(/\D/g, '')); setFeedback(''); }} /></label>
        <Action id="guide-jump" run={() => tune(number)}>Jump</Action>
        <Action id="guide-keypad-toggle" active={keypad} run={() => {
          setPendingDigits(false);
          setKeypad(!keypad);
          focusGuide(keypad ? 'guide-keypad-toggle' : 'guide-key-1');
        }}>Keypad</Action>
      </form>
      {keypad && <div className="guide-trial-keypad" role="group" aria-label="Number keypad">
        {digits.map(digit => <Action key={digit} id={'guide-key-' + digit} run={() => addDigit(digit)}>{digit}</Action>)}
        <Action id="guide-key-clear" run={() => { setNumber(''); setFeedback(''); }}>Clear</Action>
        <Action id="guide-key-go" primary run={() => tune(number)}>Go</Action>
      </div>}
    </div>
    <p className="guide-trial-feedback" role="status">{feedback || (!guideUsesRecipe ? tv ? 'Use the remote’s number keys or open Keypad.' : 'Jump to a channel by number.' : '')}</p>
    {canFilterTime && <div className="guide-trial-times" role="group" aria-label="Schedule time">
      {stepNames.map((time, index) => <Action key={time} id={'guide-time-' + index} active={slot === index}
        run={() => chooseTime(index)}>{time}</Action>)}
    </div>}
    <div className="guide-trial-workspace">
      <Preview entry={preview} show={show} play={play} />
      {direction === 'timeline' || direction === 'onair' ?
        <div className="guide-trial-scroll" aria-label="Scrollable channel schedule" tabIndex={0}>
          <div className="guide-trial-table">
            <div className="guide-trial-row guide-trial-ticks"><span>Channel</span>
              {columns.map(label => <span key={label} data-now={day === 0 && (label === 'Now' || label === '19:45') || undefined}>{label}</span>)}
            </div>
            {channels.map(station => {
              const schedule = entries.filter(entry => entry.station === station && (direction === 'timeline' || entry.slot === 2 || entry.slot === 3));
              return <div className="guide-trial-row" key={station.number}>{stationButton(station)}
                {schedule.length ? direction === 'timeline'
                  ? <div className="guide-trial-slots" style={{ gridTemplateColumns: schedule.map(entry => entry.length + 'fr').join(' ') }}>
                      {schedule.map(entry => programme(entry))}
                    </div>
                  : schedule.map(entry => programme(entry))
                  : <span className="guide-trial-empty">No listings from this station</span>}
              </div>;
            })}
          </div>
        </div> : direction === 'station' || direction === 'remote' ?
        <div className="guide-trial-planner">
          <div className="guide-trial-stations" aria-label="Stations">{guideChannels.map(stationButton)}</div>
          <div className="guide-trial-agenda" aria-label="Selected station schedule">
            <h2>{channel.name}</h2>
            {channel.shows.length ? entries.filter(entry => entry.station === channel).map(entry => programme(entry))
              : <p className="guide-trial-empty">No listings from this station</p>}
          </div>
        </div> :
        <div className="guide-trial-collection">
          {direction === 'replay' && replayEntries.length === 0 && <p className="guide-trial-empty">No catch-up programmes are available on this day.</p>}
          {direction === 'replay' ? channels.map(station => {
            const matches = replayEntries.filter(entry => entry.station === station);
            return <section className="guide-trial-group" key={station.number}>{stationButton(station)}
              {matches.length ? <div>{matches.map(entry => programme(entry, true))}</div> : <p className="guide-trial-empty">No catch-up listings</p>}
            </section>;
          }) : <div className="guide-trial-gallery">{gallery.map(entry => <div key={entry.item.id}>{stationButton(entry.station)}{programme(entry, true)}</div>)}
            <div>{stationButton(guideChannels.at(-1)!)}<p className="guide-trial-empty">No listings from this station</p></div>
          </div>}
        </div>}
    </div>
  </section>;
}
