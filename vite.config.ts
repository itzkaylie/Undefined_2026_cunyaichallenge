import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.json'

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Vite's preload links use page-relative URLs (e.g. github.com/assets/...),
    // which don't exist on websites and trigger CSP errors. Not needed here.
    modulePreload: false,
    rollupOptions: {
      // Pages not listed in manifest.json must be added here to be built
      input: {
        camera: 'src/camera/index.html',
        preview: 'src/camera/preview.html',
      },
    },
  },
})
