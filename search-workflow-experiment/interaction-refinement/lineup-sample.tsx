import { useId } from 'react';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';

const stories = {
  Coast: [
    ['The Last Lighthouse', 'A keeper returns to the island for one final night before the lamp goes automatic.'],
    ['Wild Atlantic', 'Beneath the cliffs, a colony of grey seals welcomes its first pups.'],
    ['The Crossing', 'Take the overnight ferry through the narrow straits of the Inner Sound.'],
    ['Salt & Stone', 'A stonemason races the incoming tide to restore a harbour wall.'],
    ['Deep Blue', 'A dive team follows the kelp forest to a wreck on the continental shelf.'],
    ['Island Kitchen', 'Two sisters cook scallops over driftwood on the shore where they grew up.'],
  ],
  City: [
    ['City Report', 'Inside the new night bus network with its first passengers and drivers.'],
    ['The Briefing', 'Regional headlines, a live sports round-up and the local weather outlook.'],
    ['Across Town', 'The residents turning an abandoned train yard into a neighbourhood garden.'],
    ['On the Record', 'The transport commissioner takes questions from commuters across the region.'],
    ['Street Level', 'A portrait of the bakers and market traders who wake up the city.'],
    ['In Focus', 'Reporters trace the river from its source to the new flood defences downtown.'],
  ],
  Field: [
    ['Under the Lights', 'The Rovers face their oldest rivals in a sold-out cup semi-final.'],
    ['Extra Time', 'The panel breaks down the substitutions that decided the derby.'],
    ['The Long Run', 'An amateur runner takes on the steepest trail race in the country.'],
    ['Match Centre', 'Scores, key moments and reactions from the league’s biggest fixtures.'],
    ['Off the Bench', 'Three academy players compete for a place in the starting eleven.'],
    ['Home Advantage', 'The grounds team prepares for the first game after a winter of storms.'],
  ],
  Peak: [
    ['Above the Clouds', 'Two climbers attempt the east ridge before the weather turns.'],
    ['Thin Air', 'Life at a remote observatory on the edge of the snow line.'],
    ['Snow Country', 'A tracker searches for elusive lynx in a silent mountain valley.'],
    ['Northbound', 'A family crosses the high pass on the last train of the season.'],
    ['The Alpine Way', 'Follow a mountain guide on a hike between hidden glacial lakes.'],
    ['Ice Age', 'Scientists read thousands of winters in a single core of glacial ice.'],
  ],
  Sound: [
    ['Blue Hour', 'A trumpet trio plays an intimate set in a converted railway arch.'],
    ['Side B', 'An independent label opens its vault of unreleased soul recordings.'],
    ['After Hours', 'A late set of improvised piano and strings from the riverside stage.'],
    ['In Session', 'A new voice in folk brings a seven-piece band to Studio Two.'],
    ['The Collector', 'A record shop owner tracks down a rare first pressing for a regular.'],
    ['Soundcheck', 'Behind the mixing desk at the summer’s largest outdoor concert.'],
  ],
};

type Scene = keyof typeof stories;
export type Station = { number: number; name: string; region: string; scene: Scene; genre: string; color: string };
function network(name: string, scene: Scene, genre: string, color: string, numbers: number[], regions: string[] = ['']) {
  return numbers.map((number, index) => ({ number, name, region: regions[index], scene, genre, color }));
}

export const stations = [
  ...network('Coast One', 'Coast', 'Factual', '#89e6df', [101, 801, 802], ['London', 'Wales', 'Scotland']),
  ...network('Metro', 'City', 'News', '#ffad83', [102, 812], ['North', 'South']),
  ...network('Arena', 'Field', 'Sport', '#c1e780', [105]),
  ...network('Summit', 'Peak', 'Factual', '#a7c7ff', [114]),
  ...network('Room Tone', 'Sound', 'Music', '#ff9dcb', [121]),
  ...network('Strata', 'Peak', 'Factual', '#b7b1ff', [202]),
  ...network('Fieldside', 'Field', 'Sport', '#acf5bb', [301, 831], ['East', 'West']),
  ...network('Pulse', 'Sound', 'Music', '#efb6f6', [401]),
];

export const fullName = (c: Station) => [c.name, c.region].filter(Boolean).join(' ');
export const halfHour = 1800000;
export const slotAt = (now: number) => Math.floor(now / halfHour);
export const clock = (slot: number) => new Date(slot * halfHour).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export function day(slot: number, now: number) {
  const date = new Date(slot * halfHour);
  return date.toDateString() === new Date(now).toDateString() ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function airing(c: Station, slot: number, now: number) {
  const pool = stories[c.scene];
  const index = (slot + stations.indexOf(c)) % pool.length;
  const [title, summary] = pool[index];
  const live = slot === slotAt(now);
  const past = slot < slotAt(now);
  const replay = past && slot >= slotAt(now) - 48 && c.scene !== 'Field' && c.number !== 802;
  const status = live ? 'Live' : replay ? 'Catch-up' : !past ? 'Upcoming' : 'Unavailable';
  const action = live ? 'Watch live' : replay ? 'Play catch-up' : past ? 'No catch-up' : 'Not yet airing';
  const item: Programme = {
    id: c.number + '-' + slot, stationNumber: String(c.number), title, channel: fullName(c),
    summary, kind: live ? 'live' : 'replay', eligible: replay, language: 'English',
    artwork: c.scene, detail: clock(slot) + ' – ' + clock(slot + 1),
  };
  return { c, item, slot, live, status, action, playable: live || replay, index };
}

export type Airing = ReturnType<typeof airing>;

const palettes = {
  Coast: ['#135580', '#fda680', '#296582', '#072742'],
  City: ['#552466', '#ff9060', '#983c58', '#301d45'],
  Field: ['#10353c', '#68dcb1', '#127665', '#09262e'],
  Peak: ['#193875', '#93cfff', '#416a9c', '#0d2149'],
  Sound: ['#4e1b67', '#ff80a0', '#cb3370', '#280c3a'],
};

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
export function SceneArt({ scene, variant }: { scene: Scene; variant: number }) {
  const id = useId();
  const [top, light, middle, ink] = palettes[scene];
  const x = 300 + (variant * 43) % 210;
  return <svg className="air-art" style={{filter:'hue-rotate('+[0,24,-18,42,-38,12][variant]+'deg)'}} viewBox="0 0 600 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor={top}/><stop offset=".59" stopColor={light}/><stop offset="1" stopColor={ink}/>
      </linearGradient>
      <radialGradient id={id+'glow'}><stop stopColor="#fff5cc"/><stop offset="1" stopColor={light} stopOpacity="0"/></radialGradient>
    </defs>
    <rect width="600" height="300" fill={'url(#'+id+')'}/>
    <circle cx={x} cy="129" r="145" fill={'url(#'+id+'glow)'}/>
    <circle cx={x} cy="129" r="44" fill="#fff2cb"/>
    {range(50).map(i => <circle key={i} cx={i * 137 % 600} cy={i * i % 106} r={i%3 ? .7 : 1.5} fill="white" opacity=".62"/>)}
    {scene === 'Coast' && <>
      <path fill={middle} d="M0 164Q87 152 142 164T328 164L600 160V300H0Z"/>
      {range(33).map(i => <rect key={i} x={x-35+(i*39)%75-i} y={165+3*i} width={25+i%9*6} height="1.8" rx="1" fill="#ffc799" opacity={1-i/35}/>)}
      <path fill={ink} d="M600 134L564 148L511 150L476 170L438 175L421 192L390 195L380 204H600ZM0 120L134 164L164 203L242 225L314 300H0Z"/>
      <path d="M489 161L495 93H510L517 161Z" fill="#ffdfba"/><path d="M504 94H510L517 161H505ZM489 93H516V97H489ZM492 89V78H513V89ZM488 78L502 66L517 78Z" fill={ink}/>
      <path d="M495 81H509V87H495Z" fill="#ffe39d"/><path d="M495 81L240 67V115L495 87Z" fill="#fffac5" opacity=".28"/>
      <path d="M215 94q9 -2 13 6q4 -9 14 -9m-41 20q6 -1 9 5q4 -7 10 -7" stroke={ink} strokeWidth="3" fill="none"/>
    </>}
    {scene === 'Peak' && <>
      <path fill={middle} d="M0 194L130 99L240 151L390 50L508 157L600 102V300H0Z"/>
      <path fill="#e2efff" d="M247 146L390 50L508 157L424 107L411 126L383 83L333 141L346 110Z"/>
      <path fill={ink} d="M0 116L170 216L270 168L332 210L465 137L548 181L600 165V300H0Z"/>
      {range(48).map(i => <path key={i} fill="#07142c" transform={'translate('+i*13+' '+(212+i*17%64)+')'} d="M0 -33L-15 14H-9L-21 43H-13L-27 93H27L13 43H21L9 14H15Z"/>)}
    </>}
    {scene === 'City' && [middle, ink].map((color, layer) => <g key={color} fill={color}>
      {range(21).map(i => <g key={i} transform={'translate('+(i*31-layer*10)+' '+(180-(i*i*71+variant*35)%112+layer*62)+')'}>
        <rect width="34" height="240"/><rect x="5" y="-6" width="11" height="7"/><rect x="14" width="2" y="-28" height="28"/>
        {range(14).map(j => <rect key={j} x={j%3*9+3} y={Math.floor(j/3)*15+8} width="5" height="7" fill="#ffd092" opacity={(i*j+1)%5/6}/>)}
      </g>)}
    </g>)}
    {scene === 'Sound' && <g transform={'translate('+x+' 157)'}>
      <circle r="143" fill={ink}/>{range(27).map(i => <circle key={i} r={55+i*3.2} stroke={light} strokeOpacity=".32" fill="none"/>)}
      <path d="M0 0L-114 -86A143 143 0 0 1 -49 -134ZM0 0L114 86A143 143 0 0 1 49 134Z" fill="white" opacity=".1"/>
      <circle r="52" fill={middle}/><circle r="8" fill={ink}/><path d="M142 -140L115 -11L72 36" stroke="#ffd5bd" strokeWidth="8" fill="none"/>
    </g>}
    {scene === 'Field' && <>
      <path fill={ink} d="M0 60Q300 228 600 60V300H0Z"/>
      {range(120).map(i => <circle key={i} r="2" fill="white" opacity=".55" cx={i*137%600} cy={160+i*19%35}/>)}
      <path fill={middle} d="M0 204H600V300H0Z"/><path d="M300 204V300M0 209H600M0 283H600" stroke="white" opacity=".65"/>
      <ellipse cx="300" cy="239" rx="91" ry="17" stroke="white" fill="none"/>
      {[112,486].map(v => <g key={v}><path d={'M'+v+' 35v111'} stroke={ink} strokeWidth="5"/><circle cx={v} cy="51" r="82" fill={'url(#'+id+'glow)'}/><rect x={v-37} y="40" width="74" height="21" fill="white"/></g>)}
    </>}
  </svg>;
}
