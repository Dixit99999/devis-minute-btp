import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import parseVoiceHandler from './api/parse-voice.ts'
import publicQuoteHandler from './api/public-quote.ts'
import signQuoteHandler from './api/sign-quote.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of [
    'GEMINI_API_KEY',
    'SUPABASE_URL',
    'VITE_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]) {
    if (env[key] && !process.env[key]) {
      process.env[key] = env[key];
    }
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-api-middlewares',
        configureServer(server) {
          server.middlewares.use('/api/parse-voice', (req, res) => {
            void parseVoiceHandler(req, res);
          });
          server.middlewares.use('/api/public-quote', (req, res) => {
            void publicQuoteHandler(req, res);
          });
          server.middlewares.use('/api/sign-quote', (req, res) => {
            void signQuoteHandler(req, res);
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
