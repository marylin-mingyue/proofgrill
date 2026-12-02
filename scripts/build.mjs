import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const app = new URL('app/', root);
const katex = new URL('node_modules/katex/', root);
const mathjax = new URL('node_modules/mathjax/', root);
const topLevel = (await readdir(app, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name);
const music = (await readdir(new URL('music/', app)).catch(error => {
  if (error.code === 'ENOENT') return [];
  throw error;
})).filter(name => name.endsWith('.m4a'));
const assets = Object.fromEntries(await Promise.all([
  ...topLevel.map(async name => {
    const binary = name.endsWith('.png');
    const content = await readFile(new URL(name, app), binary ? 'base64' : 'utf8');
    return ['/' + name, binary ? { base64: content } : content];
  }),
  ...[
    ['katex.mjs', 'dist/katex.mjs'],
    ['contrib/auto-render.mjs', 'dist/contrib/auto-render.mjs'],
    ['LICENSE.txt', 'LICENSE']
  ].map(async ([route, path]) => ['/vendor/katex/' + route, await readFile(new URL(path, katex), 'utf8')]),
  ...[
    ['mml-svg.js', 'es5/mml-svg.js'],
    ['LICENSE.txt', 'LICENSE']
  ].map(async ([route, path]) => ['/vendor/mathjax/' + route, await readFile(new URL(path, mathjax), 'utf8')])
]));
assets['/available-music.js'] = 'export default ' + JSON.stringify(music.map(name => name.slice(0, -4))) + ';';
const worker = await readFile(new URL('scripts/worker.mjs', root), 'utf8');
const server = new URL('dist/server/', root);
await mkdir(new URL('recordings/', server), { recursive: true });
const recordingLoaders = [];
for (const name of music) {
  const encoded = await readFile(new URL('music/' + name, app), 'base64');
  const modulePath = 'recordings/' + name + '.js';
  await writeFile(new URL(modulePath, server), 'export default ' + JSON.stringify(encoded) + ';\n');
  recordingLoaders.push(JSON.stringify('/music/' + name) + ': () => import(' + JSON.stringify('./' + modulePath) + ')');
}
const serializedAssets = 'const assets = ' + JSON.stringify(assets) + ';\n';
const serializedRecordings = 'const recordings = {\n' + recordingLoaders.join(',\n') + '\n};\n';
await writeFile(new URL('index.js', server), serializedAssets + serializedRecordings + worker);
