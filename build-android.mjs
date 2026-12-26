import {build} from 'vite';
import {copyFileSync} from 'node:fs';

const outDir = 'android/build/web';
await build({
  base: './', publicDir: false, envDir: false,
  build: {outDir, emptyOutDir: true},
  plugins: [{
    name: 'android-library', enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/main.tsx')) return;
      if (!code.includes('./App.tsx')) throw new Error('Android entry point not found');
      return code.replace('./App.tsx', './AndroidLibrary.tsx');
    },
    transformIndexHtml: {order: 'pre', handler: html => html.replace('/stars.svg', './stars.svg')},
  }],
});
for (const name of ['stars.svg', 'empty.svg']) copyFileSync('public/' + name, outDir + '/' + name);
