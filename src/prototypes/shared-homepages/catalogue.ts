export const labels = { home: 'Discover', live: 'Live TV', replay: 'Catch-up', movies: 'Movies', series: 'Series' } as const;
export type Mode = keyof typeof labels;
export type Media = Exclude<Mode, 'home'>;
export const languages = ['All', 'English', 'Hindi', 'Welsh'] as const;
export const categories = ['All', 'News', 'Sport', 'Culture', 'Documentary'] as const;
export type Language = typeof languages[number];
export type Category = typeof categories[number];
export type Filter = { language: Language; category: Category };
export type Programme = {
  id: string; kind: Media; title: string; artwork: string; summary: string; detail: string;
  channel?: string; channelLogo?: string; channelLogoFallback?: string; language: Exclude<Language, 'All'>; category?: Exclude<Category, 'All'>;
  original?: string; lang?: string; eligible?: boolean; imageUrl?: string;
  stationNumber?: string; channelUnavailable?: boolean;
  mediaFlags?: { code: string; name: string; label?: string; languages?: string[] }[];
  guideNext?: { title: string; starts: string };
};

export const catalogue: Programme[] = [
  { id: 'coast', kind: 'live', title: 'Where the Tide Turns', artwork: 'tide', summary: 'Follow the sea as it redraws the edge of a wild northern coast.', detail: '19:30–20:20', channel: 'Coastline One', language: 'English', category: 'Documentary', eligible: true },
  { id: 'bulletin', kind: 'live', title: 'Evening Bulletin', original: 'शाम का समाचार', lang: 'hi', artwork: 'bulletin', summary: 'A roundup of regional stories and the weather ahead.', detail: '19:40–20:10', channel: 'Janvaani News', language: 'Hindi', category: 'News', eligible: true },
  { id: 'derby', kind: 'live', title: 'The Harbour Derby', artwork: 'derby', summary: 'Two coastal sides meet under the floodlights.', detail: '19:00–21:05', channel: 'Fieldside', language: 'English', category: 'Sport', eligible: false },
  { id: 'street', kind: 'live', title: 'Market After Dark', original: 'रात का बाज़ार', lang: 'hi', artwork: 'market', summary: 'Street cooks take over the waterfront as the sun goes down.', detail: '19:30–20:00', channel: 'Raasta', language: 'Hindi', category: 'Culture', eligible: false },
  { id: 'cliff', kind: 'live', title: 'Signal at First Light', original: 'Arwydd ar Doriad Gwawr', lang: 'cy', artwork: 'signal', summary: 'A Welsh crew listens to the changing coast before sunrise.', detail: '19:15–20:00', channel: 'Sianel Traeth', language: 'Welsh', category: 'Documentary', eligible: true },
  { id: 'earlier-news', kind: 'replay', title: 'Midday Bulletin', artwork: 'bulletin', summary: 'Catch up on the midday stories from the coast and beyond.', detail: 'Available until tomorrow', channel: 'Janvaani News', language: 'Hindi', category: 'News', eligible: true },
  { id: 'jazz', kind: 'replay', title: 'Midnight Session', artwork: 'jazz', summary: 'A late set from a small room on the harbour.', detail: 'Available for 2 days', channel: 'Room Tone', language: 'English', category: 'Culture', eligible: true },
  { id: 'crossing', kind: 'replay', title: 'The First Crossing', artwork: 'tide', summary: 'The overnight ferry brings the first travellers ashore.', detail: 'Catch-up window ended', channel: 'Coastline One', language: 'English', category: 'Documentary', eligible: false },
  { id: 'market-replay', kind: 'replay', title: 'At the Spice Jetty', artwork: 'market', summary: 'Two market traders prepare for the summer crowds.', detail: 'Available until tomorrow', channel: 'Raasta', language: 'Hindi', category: 'Culture', eligible: true },
  { id: 'local', kind: 'movies', title: 'The Last Local', artwork: 'train', summary: 'Three strangers share the final train out of town.', detail: '1 h 38 min', language: 'English' },
  { id: 'harbour', kind: 'movies', title: 'The Quiet Harbour', artwork: 'signal', summary: 'An engineer returns to the station where she grew up.', detail: '1 h 24 min', language: 'Welsh' },
  { id: 'summit', kind: 'series', title: 'Above the Treeline', artwork: 'summit', summary: 'An observatory crew spends a winter above the tree line.', detail: 'Season 1 · 4 episodes', language: 'English' },
  { id: 'vendors', kind: 'series', title: 'Night Market Stories', artwork: 'market', summary: 'The people behind six family stalls on the waterfront.', detail: 'Season 1 · 6 episodes', language: 'Hindi' }
];

export const directions = {
  relay: { title: 'Relay', first: 'Today on each channel', line: 'Pair live programmes with the latest eligible replay from the same station.' },
  atlas: { title: 'Atlas', first: 'A language you want to watch in', line: 'Start in a language, scan the category choices, and explore matching channels.' },
  guided: { title: 'Guide Me', first: 'A short guided choice', line: 'Choose what to watch, then narrow live TV one question at a time.' },
  sampler: { title: 'Sampler', first: 'One standout programme and a mixed selection', line: 'Follow an editorial lead or jump straight to an interest or media type.' },
  switchboard: { title: 'Switchboard', first: 'Four viewing modes', line: 'Keep the active viewing mode and its controls in a dedicated workspace.' },
  stream: { title: 'Stream', first: 'A sequence of programmes', line: 'Scan one continuous feed and narrow it to what you want to watch.' }
} as const;
export type Direction = keyof typeof directions;
export const byId = (id: string) => catalogue.find((item) => item.id === id)!;
export const art = (asset: string) => ['tide', 'jazz', 'train', 'summit'].includes(asset) ? '../assets/' + asset + '.jpg' : '../stage-two/art/' + asset + '.jpg';
export const matches = (item: Programme, { language, category }: Filter) =>
  (language === 'All' || item.language === language) && (category === 'All' || item.category === category);
