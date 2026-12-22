export function channelForNumber<T extends { number: number }>(channels: readonly T[], digits: string): T | undefined {
  const number = digits.replace(/^0+(?=\d)/, '');
  return channels.find(channel => String(channel.number) === number);
}
