import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import parseVoiceHandler from './api/parse-voice.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) {
    process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-api-parse-voice',
        configureServer(server) {
          server.middlewares.use('/api/parse-voice', (req, res) => {
            void parseVoiceHandler(req, res);
          });
        },
      },
    ],
    server: {
      host: true,
      port: 5173,
    },
  };
})


