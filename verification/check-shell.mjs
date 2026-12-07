import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { Effect } from 'effect';
import { HtmlServer } from 'effect/ui/html';
import { ImmerseShell } from '../src/immerse-shell.mjs';

const rendered = await Effect.runPromise(HtmlServer.renderToHtml(ImmerseShell, {}));
assert.deepEqual(rendered.failures, []);
assert.match(rendered.head, /<title\b[^>]*>Immerse<\/title>/);
assert.match(rendered.html, /<main\b[^>]*>.*<h1\b[^>]*>Immerse<\/h1>.*<\/main>/s);

mkdirSync('evidence', { recursive: true });
writeFileSync('evidence/shell.html', `<!doctype html>
<html ${rendered.htmlAttributes}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${rendered.head}</head>
<body ${rendered.bodyAttributes}>${rendered.html}</body>
</html>
`);
const summary = '\n## Effect UI shell\n\nEffect UI rendered the Immerse page title and main heading. See `shell.html`.\n';
appendFileSync('evidence/summary.md', summary);
console.log(summary);
