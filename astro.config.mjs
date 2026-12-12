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
      // libjpeg/charls/openjpeg/openjph 的 wasm glue 是 Emscripten UMD/CJS，
      // loader 以 default import 載入子路徑；dev 不預打包就會被當 ESM 直出而無 default
      // export（實測錯誤:does not provide an export named 'default'）。強制預打包讓
      // esbuild 轉出 default，只影響 dev，production build 不走 optimizeDeps。
      include: [
        'dicom-parser',
        '@cornerstonejs/codec-libjpeg-turbo-8bit/decodewasmjs',
        '@cornerstonejs/codec-charls/decodewasmjs',
        '@cornerstonejs/codec-openjpeg/decodewasmjs',
        '@cornerstonejs/codec-openjph/wasmjs',
      ],
    },
    worker: {
      format: 'es',
    },
  },
});
