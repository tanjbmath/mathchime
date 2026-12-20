import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const distAssetsDir = path.join(distDir, 'assets');
const publicDir = path.join(root, 'public');

function findCompiledCss() {
  if (!fs.existsSync(distAssetsDir)) {
    throw new Error('dist/assets not found. Run `vite build` before building standalone HTML.');
  }
  const cssFiles = fs
    .readdirSync(distAssetsDir)
    .filter((f) => f.endsWith('.css'))
    .sort();
  if (cssFiles.length === 0) {
    throw new Error('No compiled CSS found in dist/assets.');
  }
  return cssFiles
    .map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8'))
    .join('\n');
}

async function main() {
  const css = findCompiledCss().replace(/<\/style>/gi, '<\\/style>');

  // Bundle React + Beat Hive into a single classic IIFE script that works on file:// offline
  const result = await esbuild.build({
    entryPoints: [path.join(root, 'src', 'main.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    jsx: 'automatic',
    minify: true,
    sourcemap: false,
    loader: {
      '.css': 'empty',
      '.mp3': 'dataurl',
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env.VITE_TIDE_METERED_PUBLIC_KEY': JSON.stringify(process.env.VITE_TIDE_METERED_PUBLIC_KEY || ''),
      'import.meta.env.VITE_TIDE_TURN_URL': JSON.stringify(process.env.VITE_TIDE_TURN_URL || ''),
      'import.meta.env.MODE': '"production"',
      'import.meta.env.PROD': 'true',
      'import.meta.env.DEV': 'false',
    },
  });

  const jsFile = result.outputFiles.find((f) => f.path.endsWith('.js')) ?? result.outputFiles[0];
  if (!jsFile) throw new Error('esbuild produced no JS output.');
  const js = jsFile.text.replace(/<\/script>/gi, '<\\/script>');

  const html = [
    '<!doctype html>',
    '<!-- Bundled PeerJS license\n' + fs.readFileSync(path.join(root, 'src/vendor/peerjs-LICENSE.txt'), 'utf8').trim() + '\n-->',
    '<html lang="en">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">',
    '<meta name="theme-color" content="#051622">',
    '<title>Tide Chime — Reef Rhythm Maths</title>',
    '<meta name="description" content="A bioluminescent reef mental arithmetic rhythm game for children with five-beat phrases, level-matched tracks, and offline play.">',
    '<style>',
    css,
    '</style>',
    '</head>',
    '<body data-state="title">',
    '<div id="root"></div>',
    '<script>window.__TIDE_CHIME_STANDALONE__=true;</script>',
    '<script>',
    js,
    '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');

  fs.mkdirSync(publicDir, { recursive: true });
  // Pages serves this repository directly; do not put a redirect in its index.
  // Keep the named standalone game at its existing URL for bookmarks and embeds.
  const targets = [
    path.join(root, 'index.html'),
    path.join(distDir, 'index.html'),
    path.join(publicDir, 'tide-chime.html'),
    path.join(distDir, 'tide-chime.html'),
    path.join(root, 'tide-chime.html'),
  ];
  for (const t of targets) {
    fs.writeFileSync(t, html, 'utf8');
  }

  // Sanity-check that no external HTTP/HTTPS asset/CDN references slipped into the HTML shell
  const externalTagRefs = html.match(/<(script|link|img|audio|video)\b[^>]*(src|href)\s*=\s*["']https?:/gi);
  if (externalTagRefs && externalTagRefs.length > 0) {
    throw new Error(`Standalone HTML contains external references: ${externalTagRefs.join(', ')}`);
  }

  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`Built standalone offline tide-chime.html (${kb} KB) -> public/, dist/, and root.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
