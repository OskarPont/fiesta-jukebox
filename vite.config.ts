import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Tres páginas (invitado, TV y panel). base relativa: funciona con cualquier BASE_PATH.
export default defineConfig({
  root: at('./web'),
  base: './',
  publicDir: at('./web/public'),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': at('./web/src') } },
  build: {
    outDir: at('./dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { account: at('./web/cuenta/index.html'), connect: at('./web/conectar/index.html'), home: at('./web/inicio/index.html'), join: at('./web/unirse/index.html'), privacy: at('./web/privacidad/index.html'), stats: at('./web/estadisticas/index.html'), guest: at('./web/index.html'), admin: at('./web/admin/index.html'), tv: at('./web/pantalla/index.html') } },
  },
});
