// node build.mjs → index.html, one file with everything inside it
import { build } from 'esbuild'; import fs from 'fs';
const worker = { name: 'worker', setup(b) {
  b.onResolve({ filter: /^worker-text$/ }, () => ({ path: 'worker', namespace: 'w' }));
  b.onLoad({ filter: /.*/, namespace: 'w' }, () => ({ contents: fs.readFileSync('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'utf8'), loader: 'text' })); } };
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'safari16', write: false, plugins: [worker], define: { 'import.meta.url': '"file:///"' }, external: ['fs', 'path', 'module', 'url', 'crypto'], logLevel: 'warning' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
fs.writeFileSync('index.html', fs.readFileSync('src/page.html', 'utf8').replace('/*APP*/', () => js));
console.log('index.html', Math.round(fs.statSync('index.html').size / 1024) + ' KB');
