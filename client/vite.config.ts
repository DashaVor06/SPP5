import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const SERVER = process.env.SERVER_URL ?? 'http://localhost:4000';

// Клиент общается с бэкендом только по GraphQL и всё время с одним сервером:
//   /graphql        → запросы и мутации (HTTP)
//   /subscriptions  → подписки по WebSocket (graphql-ws)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/graphql': { target: SERVER, changeOrigin: true },
      '/subscriptions': {
        target: SERVER,
        ws: true,
      },
    },
  },
});
