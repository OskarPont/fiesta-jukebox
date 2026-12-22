// El color de la canción: tono e intensidad dominantes de la carátula, en OKLCH, a --h y --k.
import { useEffect } from 'react';

const cache = new Map<string, [number, number]>();
const root = document.documentElement;

// Sin música el tono sale al azar y gira al mover el ratón: tantos grados por píxel, así que más deprisa cuanto más rápido se mueve.
const SPIN = 0.05; // cruzar una pantalla de 1440 px son unos 70 grados
const SAVED = 'fiesta.hue';
let hue = firstHue(); // el que se ve, sin recortar a 360 para girar siempre por el camino corto
let rest = hue; // al que se vuelve cuando deja de sonar música
let idle = true;

/** Al azar en cada visita o recarga; al pasar de una página a otra sigue el mismo. */
function firstHue() {
  try {
    const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const saved = sessionStorage.getItem(SAVED);
    if (saved && nav?.type !== 'reload') return Number(saved);
  } catch { /* sin almacenamiento */ }
  return Math.random() * 360;
}

function paint(k: number, transition = '') {
  root.style.transition = transition;
  root.style.setProperty('--h', hue.toFixed(1)); root.style.setProperty('--k', k.toFixed(2));
}

paint(1, 'none');
getComputedStyle(root).getPropertyValue('--h'); // el primer tono entra de golpe, sin venir del de la hoja de estilos
root.style.transition = '';

let at: [number, number] | null = null;
let frame = 0, settle = 0;
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const from = at; at = [e.clientX, e.clientY];
  if (!idle || !from) return;
  rest = hue += Math.hypot(at[0] - from[0], at[1] - from[1]) * SPIN;
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    if (!idle) return;
    root.dataset.turning = ''; clearTimeout(settle); settle = window.setTimeout(() => { delete root.dataset.turning; }, 300);
    paint(1, '--h .25s linear');
  });
}, { passive: true, capture: true });
root.addEventListener('pointerleave', () => { at = null; });
window.addEventListener('pagehide', () => { try { sessionStorage.setItem(SAVED, (rest % 360).toFixed(1)); } catch { /* sin almacenamiento */ } });

function dominant(img: HTMLImageElement): [number, number] {
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  let r = 0, gr = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]); const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    const sat = mx ? (mx - mn) / mx : 0; const wt = 0.05 + sat * sat * (mx / 255);
    r += d[i] * wt; gr += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
  }
  const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const R = lin(r / w), G = lin(gr / w), B = lin(b / w);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const BB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const chroma = Math.hypot(A, BB);
  return [((Math.atan2(BB, A) * 180) / Math.PI + 360) % 360, chroma < 0.025 ? 0.15 : Math.min(1, 0.45 + chroma * 4)];
}

export function useSongColor(url?: string | null) {
  useEffect(() => {
    let alive = true;
    const set = (cover?: [number, number]) => {
      if (!alive) return;
      idle = !cover;
      const [h, k] = cover ?? [rest, 1];
      // por el camino corto del círculo, para no pasar por todo el arcoíris
      hue += ((((h - hue) % 360) + 540) % 360) - 180;
      paint(k);
    };
    const hit = url ? cache.get(url) : undefined;
    if (hit || !url) set(hit);
    else {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { try { const v = dominant(img); cache.set(url, v); set(v); } catch { set(); /* sin CORS */ } };
      img.onerror = () => set();
      img.src = url;
    }
    return () => { alive = false; };
  }, [url]);
}
