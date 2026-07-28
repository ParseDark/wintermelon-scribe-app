import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          recorder: resolve(__dirname, 'src/preload/recorder.ts'),
        },
      },
    },
  },
  renderer: {
    root: 'src/renderer',
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          recorder: resolve(__dirname, 'src/renderer/recorder.html'),
          caption: resolve(__dirname, 'src/renderer/caption.html'),
          'pcm-worklet': resolve(__dirname, 'src/renderer/src/pcm-worklet.ts'),
        },
        output: {
          // AudioWorkletNode.addModule() needs a stable, predictable filename to load at runtime.
          entryFileNames: (chunk) => (chunk.name === 'pcm-worklet' ? 'pcm-worklet.js' : 'assets/[name]-[hash].js'),
        },
      },
    },
    plugins: [react()],
  },
})
