import { Schema } from 'effect';
import { Head } from 'effect/ui';
import { Html, HtmlHead } from 'effect/ui/html';

const appName = 'Immerse';

export const ImmerseShell = Html.component({
  name: appName,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ({ model }) => model,
  head: () => [Head.title(appName), HtmlHead.lang('en')],
  view: (h) => h.main(h.h1(appName)),
});
