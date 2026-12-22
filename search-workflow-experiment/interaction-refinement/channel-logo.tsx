import channelLogos from './channel-logos.json';

const brandLogos = [
  [/^BBC\b/i, '4/41/BBC_Logo_2021.svg'],
  [/^ITV(?:[1-4]|Be)?\b/i, '8/86/Itv2024.svg'],
  [/^ESPN(?:[2-4]|U)?\b/i, '2/2f/ESPN_wordmark.svg'],
  [/^CNN\b/i, 'b/b1/CNN.svg'],
  [/^(?:WOW:\s*)?Sky\s+(?:Sports?|Cinema|News|Arts|Atlantic|Comedy|Crime|Documentaries|History|Nature|Showcase|Witness)\b/i, 'd/db/Sky_logo_2025.svg'],
  [/^Cartoon Network\b/i, '8/80/Cartoon_Network_2010_logo.svg'],
  [/^Discovery(?:\s+(?:Channel|Science|Turbo|Life|Kids|Family|Historia|Familia)\b|$)/i, '2/27/Discovery_Channel_-_Logo_2019.svg'],
  [/^Telemundo\b/i, '6/68/Telemundo_logo_2018.svg'],
] as const;

export function officialChannelLogo(name: string) {
  if (!Object.hasOwn(channelLogos, name)) return undefined;
  const service = channelLogos[name as keyof typeof channelLogos];
  return `https://img.freeviewplay.tv/s${service}/16x9/colour_dark?w=200`;
}

export function brandChannelLogo(name: string) {
  const match = brandLogos.find(([family]) => family.test(name));
  return match ? `https://upload.wikimedia.org/wikipedia/commons/${match[1]}` : undefined;
}
