import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    alias: {
      // The project only renders AAC-LC; keep the optional HE-AAC WASM out.
      '@audio/encode-aac-fdk': fileURLToPath(
        new URL('./src/video/heAacUnavailable.ts', import.meta.url)
      ),
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
  },
});
