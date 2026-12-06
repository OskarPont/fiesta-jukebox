<div align="center">

# fiesta<span>.</span>

**Un jukebox para tus fiestas con Spotify, en tu propio servidor.**<br>
Tus invitados escanean un QR y ponen canciones en *tu* Spotify desde su móvil: sin app, sin cuenta y sin pasarse tu móvil.

[![CI](https://github.com/OskarPont/fiesta-jukebox/actions/workflows/ci.yml/badge.svg)](https://github.com/OskarPont/fiesta-jukebox/actions/workflows/ci.yml)
![Node 26](https://img.shields.io/badge/node-26-3c873a)
![Self-hosted](https://img.shields.io/badge/self--hosted-Docker-2496ed)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue)](LICENSE)

[English](README.md) · **Español**

<br>

<img src="docs/screenshots/es/hero.png" alt="fiesta en la tele, con lo que suena, la cola y un QR para entrar, junto al móvil de un invitado con la cola y los votos" width="100%">

</div>

---

## ¿Para qué, si Spotify ya tiene Jam?

[Spotify Jam](https://support.spotify.com/es/article/jam/) funciona muy bien cuando todos usan Spotify y se fían unos de otros con el mando. Una fiesta de verdad es más caótica:
- hay quien usa otra app;
- hay quien no quiere iniciar sesión en nada;
- y siempre hay alguien que salta todas las canciones que no le gustan.

fiesta está pensada para esa fiesta:

| | Spotify Jam | fiesta |
|---|---|---|
| **Para entrar, los invitados necesitan** | la app de Spotify y una cuenta de Spotify (en persona basta una gratuita) | el navegador del móvil: escanear el QR y escribir el PIN de 4 cifras y su nombre |
| **Qué suena después** | el orden en que se añadieron, que el anfitrión puede cambiar | **votan los invitados**, y suena antes lo que más gente quiere. También puedes poner la cola por orden de llegada |
| **Saltar canciones** | cualquiera o solo el anfitrión | cualquiera, **por votación** (un porcentaje o un número de invitados) o solo el anfitrión |
| **Que sea justo** | — | **límite por invitado**, espera entre peticiones, sin repetir durante N minutos, duración máxima y canciones explícitas sí o no |
| **La sala ve** | lo que suena en el altavoz | una **pantalla en la tele** con lo que suena, lo que viene y el QR para entrar |
| **El anfitrión puede** | sacar a gente y dejar o no que controlen la música | todo lo de Jam, y además fijar la siguiente, reordenar, quitar, banear, cambiar el PIN, cerrar la cola y guardar presets de reglas |
| **Después de la fiesta** | — | un **resumen de la noche** (canción y DJ de la noche, las más votadas) y una **playlist** de Spotify con lo que funcionó |
| **Funciona en** | los servidores de Spotify | **tu servidor**, con tus datos en una carpeta |

Lo que no cambia: la cuenta del anfitrión sigue necesitando **Spotify Premium**, porque Spotify solo deja controlar la reproducción a las cuentas Premium.

<sub>Los datos de Jam salen de la [página de ayuda](https://support.spotify.com/es/article/jam/) y del [anuncio de lanzamiento](https://newsroom.spotify.com/2023-09-26/spotify-jam-personalized-collaborative-listening-session-free-premium-users/) de Spotify, revisados en diciembre de 2026. Si algo ha cambiado, se agradece una PR.</sub>

## Cómo funciona

1. **Tú** abres el panel, conectas tu Spotify Premium y empiezas la fiesta.
2. **La tele** muestra lo que suena, la cola y un QR con un PIN de 4 cifras.
3. **Tus invitados** lo escanean, escriben su nombre y ya pueden buscar canciones, votar lo que quieren que suene antes y dar like a lo que suena.

Todo se actualiza al instante en todos los móviles, en la tele y en tu panel.

## Capturas

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/es/guest-party.png" alt="Vista del invitado en el móvil: lo que suena, los likes y la cola con votos"><br><sub><b>La fiesta</b><br>Lo que suena, la cola y tus votos</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/es/guest-your-song.png" alt="Suena la canción del invitado, con los likes en vivo"><br><sub><b>¡Suena tu canción!</b><br>Tu momento, con los likes en vivo</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/es/guest-search.png" alt="Buscando una canción en el móvil"><br><sub><b>Busca y añade</b><br>Con una mano y el teclado abierto</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/es/tv.jpg" alt="La pantalla de la tele: lo que suena, lo que viene, el QR y el PIN" width="100%"><br><sub><b>En la tele</b>: se lee desde el otro lado del salón y toma los colores de la carátula.</sub></p>

<p align="center"><img src="docs/screenshots/es/host-live.png" alt="El panel del anfitrión en un portátil: reproducción, cola, PIN e invitados" width="100%"><br><sub><b>Tu panel</b>: la reproducción, la cola, los invitados y las reglas de la fiesta.</sub></p>

<details>
<summary><b>Más capturas</b>: el invitado en un portátil, el panel en el móvil y la despedida</summary>
<br>
<p align="center"><img src="docs/screenshots/es/guest-desktop.png" alt="Vista del invitado en un portátil, a dos columnas" width="100%"></p>
<p align="center">
  <img src="docs/screenshots/es/host-mobile.png" alt="El panel del anfitrión en el móvil" width="300">
  &nbsp;
  <img src="docs/screenshots/es/farewell.png" alt="La tarjeta de despedida con el resumen de la noche" width="300">
</p>
</details>

## Qué incluye

**Para los invitados**
- Entrar con un QR y un PIN, sin app ni cuenta.
- Buscar canciones y ponerlas en la cola, hasta el límite que tú decidas.
- **Votar con ↑** para subir una canción y **dar ♥** a la que suena.
- Ver en qué puesto va su canción, y vivir **«¡Suena tu canción!»** cuando le toca.
- Saltar o pausar si tú lo permites: directo, por votos o solo tú.
- Una ayuda «Cómo funciona» con las reglas reales de tu fiesta. Al terminar, una **despedida** con el resumen de la noche.
- En inglés y en español, según el idioma del navegador, con un selector.

**En la tele**
- Lo que suena, lo que viene, el QR y el PIN, legibles a varios metros.
- La pantalla toma los colores de la carátula.
- Opcional: una franja con el **resumen de la noche**, con la canción y el DJ de la noche y el Top 3.

**Para ti, el anfitrión**
- Una vista en directo con la reproducción y la cola arriba, y cada regla a un toque.
- **Presets** para cada tipo de fiesta (en casa, grande, cena tranquila…): edítalos, crea los tuyos o vuelve a los de fábrica.
- Fijar una canción como la siguiente (todos ven la chincheta), reordenar arrastrando o con el teclado, quitar canciones o vaciar la cola.
- Invitados: buscar, expulsar, banear y desbanear. Cambiar el PIN y sacar a todos si hace falta.
- **Fiestas anteriores** con su resumen, y **«Crear playlist»** en Spotify con lo que mejor funcionó.
- Atajos de teclado (pulsa <kbd>?</kbd> en el panel).

## Pruébalo en local (sin Spotify)

Con [Node 26](https://nodejs.org/):

```bash
git clone https://github.com/OskarPont/fiesta-jukebox.git
cd fiesta-jukebox
npm ci
npm run demo -- --lang es
```

Arranca una fiesta de ejemplo con un **Spotify simulado** e invitados de mentira que piden, votan y dan like solos. La terminal muestra los enlaces del invitado, del panel (con su clave) y de la pantalla.

## Instálalo en tu servidor

Necesitas una cuenta de **Spotify Premium**, un servidor con **Docker** y un dominio con **HTTPS** delante (Caddy, Nginx, Traefik…).

1. **Descarga y configura**

   ```bash
   git clone https://github.com/OskarPont/fiesta-jukebox.git
   cd fiesta-jukebox
   cp .env.example .env
   ```

   En `.env`:
   - Pon en `ADMIN_KEY` y `COOKIE_SECRET` dos valores distintos de `openssl rand -base64 32`.
   - Pon tu `PUBLIC_URL`, por ejemplo `https://tu-dominio.com/fiesta`.

   El servidor no arranca si falta algo o si alguna clave es demasiado corta.

2. **Arranca**

   ```bash
   docker compose up -d --build
   ```

   El contenedor solo escucha en `127.0.0.1:3000`, así que no queda expuesto a internet.

3. **Pon HTTPS delante.** Con Caddy, que consigue el certificado solo:

   ```
   tu-dominio.com {
       reverse_proxy /fiesta* 127.0.0.1:3000
   }
   ```

   Con Nginx:
   - desactiva el buffer para que funcione el tiempo real (`proxy_buffering off;`);
   - pasa `X-Forwarded-For`;
   - si tu proxy no está en la misma máquina ni en una red privada, pon su IP en `TRUST_PROXY`.

   Si usas una red de Docker propia, por ejemplo la de Nginx Proxy Manager, crea un `docker-compose.override.yml` (está en `.gitignore`):

   ```yaml
   services:
     fiesta:
       ports: !reset []
       networks: [proxy]
   networks:
     proxy: { external: true, name: nginx-proxy-manager_default }
   ```

4. **Conecta Spotify**
   - En el [panel de desarrolladores de Spotify](https://developer.spotify.com/dashboard), crea una app con tu cuenta Premium.
   - Añade como *Redirect URI* exactamente `<PUBLIC_URL>/api/spotify/callback`.
   - En el panel (`/fiesta/admin/`), pega el *Client ID* y el *Client Secret* y pulsa «Conectar Spotify».

   Las credenciales y los tokens se guardan en el volumen de datos con permisos `600`, nunca en el repositorio.

5. **¡A bailar!**
   - Abre Spotify en el altavoz o el ordenador de la fiesta y elígelo como dispositivo en el panel.
   - Empieza la fiesta.
   - Abre `/fiesta/pantalla/` en la tele para que todos vean el QR.

| Parte | Dirección |
|---|---|
| Invitados | `/fiesta/` |
| Panel del anfitrión | `/fiesta/admin/` |
| Pantalla de la tele | `/fiesta/pantalla/` |

## Seguridad

- **Panel:** se protege con `ADMIN_KEY`, con límite de intentos y una cookie firmada `HttpOnly` de 30 días. Para cerrar todas las sesiones del anfitrión, cambia `COOKIE_SECRET`.
- **Invitados:**
  - Entran con un PIN de 4 cifras que cambia en cada fiesta.
  - Hay límite de intentos por IP y un bloqueo general si se acumulan fallos.
  - Si sospechas algo, genera un PIN nuevo desde el panel.
- **Baneos:** banear a alguien cierra su sesión, pero con el PIN podría volver a entrar con otro nombre. Tras un baneo, cambia el PIN.
- **Peticiones:**
  - Las que cambian algo solo se aceptan en JSON y desde tu propio origen.
  - Hay una CSP estricta y no se genera HTML con datos de los usuarios.
- **Contenedor:** corre sin root, con el sistema de archivos de solo lectura (salvo `data/`) y sin capacidades extra.
- **Copias de seguridad:** todo (fiestas, historial, ajustes y la conexión con Spotify) vive en el volumen `fiesta-data`. Para hacer una copia, ejecuta `docker compose cp fiesta:/app/data ./copia-fiesta` y guárdala en un sitio privado.

Para avisar de un fallo de seguridad, mira [SECURITY.md](SECURITY.md).

## Por dentro

- **Servidor:** Node 26 y Fastify.
- **Tiempo real:** Server-Sent Events, así que los móviles, la tele y el panel se enteran de cada cambio al momento.
- **Datos:** el estado se guarda en JSON dentro de `data/`. No hay base de datos que mantener.
- **Web:** React, Vite, Tailwind y Radix, usable con teclado y lector de pantalla. Cada vista se comprueba con axe en los tests de extremo a extremo.
- **Documentación:** el sistema de diseño está en [DESIGN.md](DESIGN.md) y las notas de producto en [PRODUCT.md](PRODUCT.md).

## Desarrollo

```bash
npm test                      # unitarios (sin red)
npm run typecheck && npm run build
npx playwright install chromium
npm run e2e                   # navegador, accesibilidad y Spotify simulado
npm run screenshots           # regenera las capturas de docs/screenshots
```

Los issues y las pull requests son bienvenidos.

## Licencia

[MIT](LICENSE)
