// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://dicom-playground.chin0.com',
  integrations: [react(), mdx(), sitemap()],
  i18n: {
    defaultLocale: 'zh-Hant',
    locales: ['zh-Hant', 'en'],
  },
  server: { port: 4322 },
  vite: {
    plugins: [tailwindcss()],
  },
});
