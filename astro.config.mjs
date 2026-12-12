// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export default defineConfig({
  site: 'https://dicom-playground.chin0.com',
  integrations: [react(), mdx(), sitemap()],
  i18n: {
    defaultLocale: 'zh-Hant',
    locales: ['zh-Hant', 'en'],
  },
  server: { port: 4322 },
  vite: {
    plugins: [
      tailwindcss(),
      // Cornerstone decode WASM 以固定路徑供 worker locateFile 載入（wasmBasePath: cs-wasm/）
      viteStaticCopy({
        targets: [
          { src: 'node_modules/@cornerstonejs/codec-charls/dist/charlswasm_decode.wasm', dest: 'cs-wasm', rename: { stripBase: true } },
          { src: 'node_modules/@cornerstonejs/codec-libjpeg-turbo-8bit/dist/libjpegturbowasm_decode.wasm', dest: 'cs-wasm', rename: { stripBase: true } },
          { src: 'node_modules/@cornerstonejs/codec-openjpeg/dist/openjpegwasm_decode.wasm', dest: 'cs-wasm', rename: { stripBase: true } },
          { src: 'node_modules/@cornerstonejs/codec-openjph/dist/openjphjs.wasm', dest: 'cs-wasm', rename: { stripBase: true } },
        ],
      }),
    ],
    resolve: {
      // vtk.js 傳遞依賴 xmlbuilder2 在瀏覽器需要 Node 'events' shim
      alias: { events: require.resolve('events/events.js') },
    },
    optimizeDeps: {
      exclude: ['@cornerstonejs/dicom-image-loader'],
      include: ['dicom-parser'],
    },
    worker: {
      format: 'es',
    },
  },
});
