import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offlinePlugin } from './offline/plugin'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), offlinePlugin()],
  base: './',
  resolve: {
    preserveSymlinks: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        // Libraries change rarely. In their own files they stay cached when only the app changes.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom', 'zustand'],
          supabase: ['@supabase/supabase-js'],
          motion: ['framer-motion'],
          dnd: ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
        },
      },
    },
  },
  server: {
    fs: {
      strict: false,
    },
    watch: {
      ignored: ['**/dist/**', '**/.git/**'],
    },
  },
})
