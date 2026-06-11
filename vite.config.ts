import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    define: {
      'process.env.API_KEY': JSON.stringify(''),
      'process.env.GEMINI_API_KEY': JSON.stringify('')
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true
        }
      }
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          'position-editor': path.resolve(__dirname, 'position-editor.html'),
        },
        treeshake: {
          moduleSideEffects: (id, external) => {
            if (id.includes('lucide-react')) return true;
            return undefined;
          },
        },
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom'],
            'icons-vendor': ['lucide-react'],
            'three-vendor': ['three', '@react-three/fiber', '@react-three/drei'],
          }
        }
      }
    }
  };
});
