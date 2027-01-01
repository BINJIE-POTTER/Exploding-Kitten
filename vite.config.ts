import { cp } from 'node:fs/promises'
import { basename } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'runtime-artwork',
      apply: 'build',
      async writeBundle({ dir }) {
        if (!dir) return
        // Keep the engraved source plates and unused fonts in the project.
        // Only the wordmark and the profile icon use SVG at runtime.
        await cp('public', dir, {
          recursive: true,
          filter(file) {
            const name = basename(file)
            if (name.endsWith('.svg')) return name === 'mark.svg' || name === 'title.svg'
            if (name.endsWith('.woff2')) return name.startsWith('night-')
            return !name.startsWith('.')
          },
        })
      },
    },
  ],
  build: {
    copyPublicDir: false,
    outDir: 'dist/public',
    target: ['safari16', 'chrome107', 'firefox106'],
    license: { fileName: 'licenses.txt' },
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          if (id.includes('/node_modules/three/')) return 'three'
        },
      },
    },
  },
})
