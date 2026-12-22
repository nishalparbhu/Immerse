import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { attest, portableReview } from './handoff.mjs';

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--portable','--ci'].includes(arg))) throw Error('Unknown verification argument');
  const phase = args.includes('--ci') ? 'ci' : 'handoff';
  await attest(phase, () => portableReview(phase));
}
