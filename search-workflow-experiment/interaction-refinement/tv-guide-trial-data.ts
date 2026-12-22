import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';

export const guideDirections = {
  timeline: { title: 'Timeline', description: 'Compare channels and start times in a single schedule.' },
  onair: { title: 'On Air', description: 'Scan what is live across channels and see what comes next.' },
  station: { title: 'Station Planner', description: 'Pick one station and follow its schedule through the evening.' },
  browse: { title: 'Programme Gallery', description: 'Browse by artwork with a time filter and quick details.' },
  replay: { title: 'Replay Room', description: 'Start with shows you can still catch up on, grouped by station.' },
  remote: { title: 'Remote Deck', description: 'Keep the schedule and actions big enough to read from the sofa.' },
} as const;

export type GuideDirection = keyof typeof guideDirections;
const requested = new URLSearchParams(location.search);
const direction = requested.get('guideTrial') ?? '';
export const guideTrial = requested.get('geeta') !== '1' && Object.hasOwn(guideDirections, direction)
  ? direction as GuideDirection : undefined;

const stations = [
  { number: 101, name: 'Coastline One', category: 'Documentary', language: 'English', art: 'tide', shows: ['Coastal Makers', 'The Ferry Route', 'Where the Tide Turns', 'The Lighthouse Keepers', 'Coastline at Night'] },
  { number: 104, name: 'Janvaani News', category: 'News', language: 'Hindi', art: 'bulletin', shows: ['India Today', 'City Report', 'Evening Bulletin', 'The Night Briefing', 'World Desk'] },
  { number: 108, name: 'Fieldside', category: 'Sport', language: 'English', art: 'derby', shows: ['Warm Up', 'Inside the Club', 'The Harbour Derby', 'Post-match Report', 'Classic Fixtures'] },
  { number: 112, name: 'Raasta', category: 'Culture', language: 'Hindi', art: 'market', shows: ['At the Spice Jetty', 'The Makers Market', 'Market After Dark', 'The Long Table', 'Midnight Kitchen'] },
  { number: 117, name: 'Sianel Traeth', category: 'Documentary', language: 'Welsh', art: 'signal', shows: ['Along the Bay', 'The Mountain Line', 'Signal at First Light', 'Under a Welsh Sky', 'The Quiet Harbour'] },
  { number: 125, name: 'Room Tone', category: 'Culture', language: 'English', art: 'jazz', shows: ['The Sound Check', 'Blue Note Stories', 'Harbour Jazz Live', 'Midnight Session', 'After Hours'] },
  { number: 134, name: 'Alpine World', category: 'Documentary', language: 'English', art: 'summit', shows: ['First Ascent', 'Winter Routes', 'Secrets of the Snowline', 'Above the Treeline', 'The Long Descent'] },
  { number: 190, name: 'Metro International', category: 'News', language: 'English', art: '', shows: [] },
] as const;

export type GuideChannel = typeof stations[number];
export type GuideDay = -1 | 0 | 1;
export type GuideState = 'live' | 'next' | 'replay' | 'expired';
export type GuideEntry = { item: Programme; station: GuideChannel; date: GuideDay; slot: number; length: number; state: GuideState };
export const guideChannels: readonly GuideChannel[] = stations;
const marks = [1095, 1140, 1185, 1230, 1275, 1320];
const schedules = [marks, [1095, 1130, 1170, 1235, 1285, 1320], [1095, 1125, 1175, 1245, 1280, 1320],
  [1095, 1150, 1180, 1225, 1270, 1320]];
const time = (minutes: number) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
export const guideTimes = marks.map(time);
export const guideDays = [-1, 0, 1] as const;
export const guideDayLabels = { '-1': 'Yesterday', '0': 'Today', '1': 'Tomorrow' };
export const guideUsesRecipe = requested.get('guideRecipe') === 'patterns';
export const guideEntries: GuideEntry[] = guideDays.flatMap(date =>
  stations.flatMap((station, stationIndex) => station.shows.map((title, slot) => {
    const replay = (date === -1 || slot < 2) && (stationIndex + slot) % 3 !== 2;
    const state: GuideState = date === 1 || date === 0 && slot > 2 ? 'next' :
      date === 0 && slot === 2 ? 'live' : replay ? 'replay' : 'expired';
    const schedule = schedules[stationIndex % schedules.length];
    const start = schedule[slot];
    const end = schedule[slot + 1];
    return { station, date, slot, length: end - start, state, item: {
      id: 'guide-trial-' + station.number + '-' + (date + 1) + '-' + slot,
      title, kind: state === 'live' ? 'live' : 'replay', artwork: station.art,
      channel: station.name, language: station.language, category: station.category,
      eligible: state === 'replay', detail: time(start) + '–' + time(end),
      summary: [
        'A closer look at the people and places behind the stories making headlines this week.',
        'A field report follows the people putting their plans into action.',
        'Tonight’s feature brings together interviews, dispatches and a story from the archive.',
        'An evening edition with a new guest and an update from the scene.',
        'The late programme revisits the highlights and looks ahead to tomorrow.',
      ][slot],
    } };
  })));
export const guideTrialItems = guideEntries.map(({ item }) => item);
