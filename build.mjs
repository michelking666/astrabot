import { build } from 'esbuild'
await build({
  entryPoints: ['client/app.tsx'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  format: 'esm',
  minify: true,
  legalComments: 'inline',
  outfile: 'dist/app.js',
})
