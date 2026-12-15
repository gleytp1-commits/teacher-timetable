import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const outDir = path.join(process.cwd(), 'dist-electron');
fs.mkdirSync(outDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: ['electron/main.ts'],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    outfile: 'dist-electron/main.js',
    sourcemap: false,
    logLevel: 'info',
  }),
  build({
    entryPoints: ['electron/preload.ts'],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    outfile: 'dist-electron/preload.js',
    sourcemap: false,
    logLevel: 'info',
  }),
]);
