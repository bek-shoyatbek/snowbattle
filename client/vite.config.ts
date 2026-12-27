import react from '@vitejs/plugin-react';
import { ADMIN_PATH, DEFAULT_SERVER_PORT, WS_PATH } from '@snowbattle/shared';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The admin panel is a page of its own, so players never load it.
  build: { rolldownOptions: { input: ['index.html', 'admin.html'] } },
  server: {
    // PHONE=1 lets phones on the same Wi-Fi open the game.
    host: Boolean(process.env.PHONE),
    // The browser talks to one address in development. Vite passes WebSocket
    // traffic and the admin panel's requests on to the game server.
    proxy: {
      [WS_PATH]: { target: `ws://localhost:${DEFAULT_SERVER_PORT}`, ws: true },
      [ADMIN_PATH]: `http://localhost:${DEFAULT_SERVER_PORT}`,
    },
  },
});
