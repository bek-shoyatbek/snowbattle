import react from '@vitejs/plugin-react';
import { DEFAULT_SERVER_PORT, WS_PATH } from '@snowbattle/shared';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // PHONE=1 lets phones on the same Wi-Fi open the game.
    host: Boolean(process.env.PHONE),
    // The browser talks to one address in development. Vite passes WebSocket
    // traffic on to the game server.
    proxy: {
      [WS_PATH]: { target: `ws://localhost:${DEFAULT_SERVER_PORT}`, ws: true },
    },
  },
});
