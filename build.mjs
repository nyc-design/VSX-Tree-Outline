// Builds dist/extension.js (extension host), dist/preview.js (the tree preview's page) and
// dist/board-page.js (the board preview's page).
import * as esbuild from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
await esbuild.build({ entryPoints: ['src/extension.js'], outfile: 'dist/extension.js', bundle: true, platform: 'node', format: 'cjs', external: ['vscode'], target: 'node20' });
await esbuild.build({ entryPoints: ['src/board-page.js'], outfile: 'dist/board-page.js', bundle: true, platform: 'browser', format: 'iife', target: 'safari17', minify: true });
await esbuild.build({ entryPoints: ['src/preview.js'], outfile: 'dist/preview.js', bundle: true, platform: 'browser', format: 'iife', target: 'safari17', minify: true });
