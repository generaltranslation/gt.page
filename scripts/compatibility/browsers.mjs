import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';
import { chromium, firefox, webkit } from 'playwright';

const entry = 'consumer.mts';
const { outputFiles } = await esbuild({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  globalName: 'Consumer',
  target: 'es2022',
});
const [bundle] = await vite({
  build: {
    lib: { entry, formats: ['iife'], name: 'Consumer' },
    target: 'es2022',
    write: false,
  },
});

for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage();
    for (const [name, source] of [
      ['esbuild', outputFiles[0].text],
      ['Vite', bundle.output[0].code],
    ]) {
      process.stdout.write(`${engine.name()} ${browser.version()} ${name}\n`);
      await page.evaluate(source + '\nConsumer.checkSession()');
    }
  } finally {
    await browser.close();
  }
}
