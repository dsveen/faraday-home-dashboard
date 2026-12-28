import { build } from 'esbuild'; import fs from 'fs'; const F='../custom_components/faraday/frontend/';
await build({ entryPoints:['src/index.js'], bundle:true, minify:true, format:'esm', target:['es2022','safari16.4','chrome111'], outfile:F+'faraday-panel.js', legalComments:'none', banner:{js:'/*! Faraday Home dashboard. Includes Lit (BSD-3-Clause), Phosphor Icons (MIT). Fonts: Inter, Newsreader (OFL). */'} });
fs.copyFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2',F+'inter.woff2'); fs.copyFileSync('node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2',F+'newsreader.woff2'); fs.copyFileSync('img/house.jpg',F+'house.jpg'); fs.copyFileSync('src/looks.json',F+'looks.json');
for (const f of fs.readdirSync(F)) console.log(f, (fs.statSync(F+f).size/1024|0)+'KB');

await build({ entryPoints:['preview/demo.js'], bundle:true, format:'iife', target:['es2022'], outfile:'preview/out/preview.js' });
fs.copyFileSync('preview/page.html','preview/out/index.html'); fs.copyFileSync('preview/chrome.js','preview/out/controls.js'); for (const f of ['house.jpg','inter.woff2','newsreader.woff2']) fs.copyFileSync(F+f,'preview/out/'+f);
