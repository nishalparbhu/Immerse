import { createRequire } from 'node:module';
import { extname, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const previewPath = '/search-workflow-experiment/interaction-refinement/';
const origin = 'http://127.0.0.1:4175';
const mime = {
  '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};
const assets = [previewPath, '/search-workflow-experiment/revised/', '/brand-first-trial/'];

export const previewUrl = origin + previewPath + 'index.html';

export async function previewFixture({ entryPoint = '.' + previewPath + 'entry.tsx' } = {}) {
  const { build } = require(process.env.IMMERSE_ESBUILD || 'esbuild');
  const result = await build({
    entryPoints: [resolve(root, entryPoint)],
    bundle: true, format: 'iife', jsx: 'automatic', target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false, logOverride: { 'ignored-bare-import': 'silent' },
  });
  const bundle = Buffer.from(result.outputFiles[0].contents);
  const worker = await build({entryPoints:[resolve(root,'.'+previewPath+'search-results.worker.ts')],bundle:true,write:false});
  return async page => {
    await page.route('**/*', route => route.abort());
    await page.route(origin + '/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === previewPath + 'search-results.worker.js') {
        return route.fulfill({body:Buffer.from(worker.outputFiles[0].contents), contentType:mime['.js']});
      }
      if (path === previewPath + 'premiere.js') {
        return route.fulfill({ body: bundle, contentType: mime['.js'] });
      }
      const file = resolve(root, '.' + decodeURIComponent(path));
      const candidate = '/' + relative(root, file).replaceAll('\\', '/');
      const contentType = mime[extname(candidate)];
      if (!contentType || !assets.some(prefix => candidate.startsWith(prefix))) {
        return route.fulfill({ status: 404 });
      }
      return route.fulfill({ path: file, contentType }).catch(() => route.fulfill({ status: 404 }));
    });
  };
}
