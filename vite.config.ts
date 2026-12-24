import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// La página de la tele (web/public/tv) se copia tal cual, sin compilar: solo le falta la letra de las demás.
const tvFont = {
  name: 'fiesta-tv-font',
  generateBundle(this: any) {
    this.emitFile({ type: 'asset', fileName: 'tv/font.woff2', source: readFileSync(at('./node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2')) });
  },
};

// Tres páginas (invitado, TV y panel). base relativa: funciona con cualquier BASE_PATH.
export default defineConfig({
  root: at('./web'),
  base: './',
  publicDir: at('./web/public'),
  plugins: [react(), tailwindcss(), tvFont],
  resolve: { alias: { '@': at('./web/src') } },
  build: {
    outDir: at('./dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { account: at('./web/cuenta/index.html'), connect: at('./web/conectar/index.html'), home: at('./web/inicio/index.html'), join: at('./web/unirse/index.html'), privacy: at('./web/privacidad/index.html'), stats: at('./web/estadisticas/index.html'), guest: at('./web/index.html'), admin: at('./web/admin/index.html'), tv: at('./web/pantalla/index.html') } },
  },
});
