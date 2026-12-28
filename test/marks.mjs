// La marca que viaja (web/src/components/glide.tsx) tiene que acabar justo encima de lo elegido y su copia del texto, sobre el original.
/** Devuelve lo que está fuera de sitio en la página; vacío si todo encaja. */
export const marks = (page) => page.evaluate(async () => {
  await Promise.allSettled([...document.querySelectorAll('.glide')].flatMap((box) => box.getAnimations().map((a) => a.finished)));
  const near = (a, b) => ['left', 'right', 'top', 'bottom'].every((k) => Math.abs(a[k] - b[k]) <= 1.5);
  const out = [];
  for (const box of document.querySelectorAll('.glide')) {
    if (!box.offsetWidth || !box.offsetHeight) continue;
    const name = box.getAttribute('aria-label') || box.textContent.slice(0, 40);
    const chosen = box.querySelector('[aria-checked=true], [aria-current=page], [aria-pressed=true]');
    if (!chosen) { if (!box.hasAttribute('data-empty')) out.push(`${name}: marca sin nada elegido`); continue; }
    const css = getComputedStyle(box); const at = box.getBoundingClientRect(); const px = (k) => parseFloat(css.getPropertyValue(k));
    const x = at.left + box.clientLeft; const y = at.top + box.clientTop;
    const mark = { left: x + px('--l'), right: x + px('--r'), top: y + px('--tp'), bottom: y + px('--bt') };
    if (!near(mark, (chosen.querySelector('[data-spot]') ?? chosen).getBoundingClientRect())) out.push(`${name}: la marca no está en lo elegido`);
    const copy = [...box.children].find((n) => n.classList.contains('mark'));
    const options = [...box.querySelectorAll('button')];
    // una opción por encima de la marca tapa la copia y deja su texto claro sobre fondo claro
    const layer = (n) => +getComputedStyle(n).zIndex || 0;
    for (const o of options) if (copy && layer(o) >= layer(copy)) out.push(`${name}: «${o.textContent}» queda por encima de la marca`);
    [...copy?.children ?? []].forEach((n, i) => {
      if (!near(n.getBoundingClientRect(), options[i].getBoundingClientRect())) out.push(`${name}: la copia ${i + 1} no cae sobre su opción`);
      const text = n.dataset.label ?? n.textContent;
      if (text && text !== options[i].textContent) out.push(`${name}: «${text}» en vez de «${options[i].textContent}»`);
    });
    const tick = copy?.querySelector('[data-state=checked] .draw');
    if (tick && getComputedStyle(tick).opacity !== '1') out.push(`${name}: falta el tick`);
  }
  return out;
});

/** Pulsa una opción y sigue a la marca: por cuántos sitios pasa y lo más ancha que llega a ser, comparada con la opción. */
export const travel = (option) => option.evaluate(async (el) => {
  const box = el.closest('.glide'); const seen = []; const end = performance.now() + 900;
  el.click();
  while (performance.now() < end) { await new Promise(requestAnimationFrame); const css = getComputedStyle(box); seen.push(['--l', '--r'].map((k) => parseFloat(css.getPropertyValue(k)))); }
  return { steps: new Set(seen.map(([, r]) => Math.round(r))).size, widest: Math.max(...seen.map(([l, r]) => r - l)) / el.offsetWidth };
});

/** Lo que deja de moverse mientras el ratón gira el tono de fondo (web/src/lib/song-color.ts). Ahí solo pueden ir al momento los colores. */
export const frozen = (page) => page.evaluate(() => {
  const root = document.documentElement; const all = [...document.querySelectorAll('body *')];
  const moving = (n) => ['', '::before', '::after'].map((part) => {
    const css = getComputedStyle(n, part || null); const time = css.transitionDuration.split(', ');
    return css.transitionProperty.split(', ').filter((k, i) => /^(all|translate|scale|rotate|transform|opacity|clip-path|left|right|--(l|r|tp|bt))$/.test(k) && parseFloat(time[i % time.length]) > 0).join();
  });
  delete root.dataset.turning; const calm = all.map(moving);
  root.dataset.turning = ''; const turning = all.map(moving);
  delete root.dataset.turning;
  return [...new Set(all.filter((_, i) => calm[i].join('|') !== turning[i].join('|')).map((n) => n.dataset.slot || n.tagName.toLowerCase()))];
});
