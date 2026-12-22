import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.IMMERSE_PLAYWRIGHT || 'playwright');

export function browser({ softwareWebGL = false } = {}) {
  return chromium.launch({
    ...(process.env.IMMERSE_CHROMIUM ? { executablePath: process.env.IMMERSE_CHROMIUM }
      : process.env.CI ? {} : { channel: 'chrome' }),
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: softwareWebGL ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--disable-gpu'],
  });
}
