import type { GeetaProgramme } from './geeta-catalogue';

const layouts = ['timeline', 'now-next', 'compact'] as const;
const params = new URLSearchParams(location.search);
export const guidePrototype = params.get('geeta') !== '1' && layouts.find((layout) => layout === params.get('guideLayout'));
export const guideClock = new Date(2026, 11, 10, 19, 45).getTime();

const times = [6, 8, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
const titles = [
  'Morning on the Coast', 'The Breakfast Hour', 'Harbour Market', 'Midday News', 'Out on the Water', 'Coastal Makers',
  'Homes by the Sea', 'The Ferry Route', 'Evening News', 'Where the Tide Turns', 'The Lighthouse Keepers',
  'Coastline at Night', 'Late News', 'The Harbour Sessions',
];
const descriptions: Record<string, string> = {
  'Where the Tide Turns': 'Follow the sea as it redraws the edge of a wild northern coast.',
  'The Lighthouse Keepers': 'Meet the crews who keep the northern lights shining through the winter.',
  'Coastline at Night': 'A night patrol looks for wildlife beyond the harbour walls.',
};
const broadcastTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const guideSample: GeetaProgramme[] = [-1, 0, 1].flatMap((day) => titles.map((title, index) => {
  const start = +new Date(2026, 11, 10 + day, times[index]);
  const end = +new Date(2026, 11, 10 + day, times[index + 1]);
  const live = start <= guideClock && guideClock < end;
  return {
    id: live ? 'coast' : `sample-guide-${day + 1}-${index}`, title, kind: live ? 'live' : 'replay',
    artwork: 'tide', summary: descriptions[title] ?? '', detail: `${broadcastTime.format(start)}–${broadcastTime.format(end)}`,
    channel: 'Coastline One', language: 'English', eligible: end <= guideClock && index % 2 === 0,
    source: { channelId: 'coast-sample', start, end, runtime: (end - start) / 60_000, position: 0 },
  };
}));
