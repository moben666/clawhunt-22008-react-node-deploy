import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev only: `npm run dev` serves the UI on Vite's port and proxies API calls
// to the Node server on port 3000. Production is same-origin (see server/).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
