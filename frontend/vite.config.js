import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In development, API calls go to the back end on port 3000, so the back end needs no changes.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
  },
  // The built site (npm run build), served by scripts/share.sh behind a Cloudflare Tunnel. Reachable only from this
  // machine; the tunnel brings the public in. xfwd passes on the visitor's address, so the back end's per-address
  // sign-in limits still work (run the back end with TRUST_PROXY=loopback). The page gets the same security policy as
  // the API, plus Google Fonts.
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
    allowedHosts: ['.trycloudflare.com'],
    proxy: { '/api': { target: 'http://localhost:3000', xfwd: true } },
    headers: {
      'Content-Security-Policy': ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data:", "object-src 'none'", "base-uri 'self'",
        "form-action 'self'", "frame-ancestors 'none'"].join('; '),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000',
    },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.js'] },
});
