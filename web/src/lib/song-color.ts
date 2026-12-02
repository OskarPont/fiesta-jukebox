// El color de la canción: tono e intensidad dominantes de la carátula, en OKLCH, a --h y --k.
import { useEffect } from 'react';

const REST: [number, number] = [35, 1];
const cache = new Map<string, [number, number]>();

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
    const root = document.documentElement;
    const set = ([h, k]: [number, number]) => {
      if (!alive) return;
      // por el camino corto del círculo, para no pasar por todo el arcoíris
      const cur = parseFloat(root.style.getPropertyValue('--h')) || REST[0];
      const delta = ((((h - cur) % 360) + 540) % 360) - 180;
      root.style.setProperty('--h', (cur + delta).toFixed(1)); root.style.setProperty('--k', k.toFixed(2));
    };
    const hit = url ? cache.get(url) : REST;
    if (hit) set(hit);
    else {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { let v = REST; try { v = dominant(img); } catch { /* sin CORS */ } cache.set(url!, v); set(v); };
      img.onerror = () => set(REST);
      img.src = url!;
    }
    return () => { alive = false; };
  }, [url]);
}
