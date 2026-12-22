import fc from 'fast-check';
import { differs, oracleProperty, pass } from '@tanstack/oracles';
import { channelForNumber } from '../../search-workflow-experiment/interaction-refinement/guide-channel-number.ts';

const catalogue = fc.uniqueArray(fc.integer({ min: 1, max: 9999 }), { minLength: 2, maxLength: 24 });
const history = fc.record({
  numbers: catalogue,
  entries: fc.array(fc.stringMatching(/^[0-9]{0,8}$/), { minLength: 1, maxLength: 16 }),
});

oracleProperty({
  id: 'guide.channel-number',
  law: {
    statement: 'Each channel-number lookup returns the exact numeric channel or no match. Leading zeros preserve the number.',
    authority: 'Immerse TV Guide brief and existing channel jump behavior',
    limits: 'ASCII digit input. This checks channel resolution, with browser focus and scrolling covered separately.',
  },
  owns: ['search-workflow-experiment/interaction-refinement/guide-channel-number.ts#channelForNumber'],
  histories: {
    arbitrary: history,
    runs: 60,
    fixedSeeds: [112, 20261212],
    states: ['exact match', 'padded match', 'empty', 'prefix only'],
    constructed: [{
      name: 'match, padded match, empty and misleading prefix',
      enters: ['exact match', 'padded match', 'empty', 'prefix only'],
      build: () => ({ numbers: [112, 1120], entries: ['1120', '000112', '', '11'] }),
    }],
  },
  model({ numbers, entries }) {
    const allowed = new Set(numbers);
    return entries.map(input => {
      const number = Number(input);
      return input !== '' && allowed.has(number) ? number : null;
    });
  },
  reached({ numbers, entries }) {
    const labels = numbers.map(String);
    const reached = [];
    if (entries.some(input => labels.includes(input))) reached.push('exact match');
    if (entries.some(input => input.startsWith('0') && numbers.includes(Number(input)))) reached.push('padded match');
    if (entries.includes('')) reached.push('empty');
    if (entries.some(input => input && !labels.includes(input) && labels.some(label => label.startsWith(input)))) reached.push('prefix only');
    return reached;
  },
  driver({ numbers, entries }, observe) {
    const channels = numbers.map(number => ({ number }));
    observe('channel results', entries.map(input => channelForNumber(channels, input)?.number ?? null));
  },
  check(_, observations, expected) {
    return differs('channel results', 'exact channel number', observations[0]?.value, expected) ?? pass;
  },
  calibrations: [{
    name: 'reject a result from a prefix match',
    law: 'exact channel number',
    history: { constructed: 'match, padded match, empty and misleading prefix' },
    corrupt: observations => observations.map(row => row.checkpoint === 'channel results'
      ? { ...row, value: [...row.value.slice(0, -1), 112] }
      : row),
  }],
});
