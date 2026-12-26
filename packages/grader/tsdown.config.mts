import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  fixedExtension: false,
  clean: ['dist'],
  dts: true,
  minify: true,
  deps: {
    alwaysBundle: [/^@gt-grader\/en(?:\/|$)/],
    onlyBundle: [],
    onlyImport: [],
  },
  report: false,
});
