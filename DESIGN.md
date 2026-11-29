# Diseño: fiesta. (rediseño)

**Idea:** el cartel de la canción. La carátula que suena pone un solo tono y toda la interfaz sale de él.

- **Color:** dos variables, `--h` (tono) y `--k` (intensidad), calculadas de la carátula en OKLCH (`web/src/lib/song-color.ts`). La luminosidad es fija, así que el contraste se mantiene con cualquier carátula. Rojo, verde y ámbar solo para estados.
- **Tipografía:** Bricolage Grotesque (incluida en la app). Estrecha y pesada (`poster`) para títulos y cifras; normal para leer.
- **Formas:** cápsula para lo que se pulsa; 24 px en paneles; carátulas de 8 a 16 px. Sin sombras decorativas ni degradados.
- **Invitado:** «Pon una canción» fijo bajo el pulgar; la búsqueda ocupa toda la pantalla. Objetivos de 44 px o más.
- **TV:** todo en `--u`, que vale en horizontal y en vertical.
- **Panel:** En directo, La noche y Ajustes; Ctrl K para cualquier acción. Lo que se puede deshacer, se deshace en un aviso; lo que no, se confirma.
- **Movimiento:** solo para entradas, cambios de puesto y tu canción. Respeta «reducir movimiento».

Reglas de UI UX Pro Max aplicadas: contraste 4,5:1, foco visible, 44 px, alternativa al arrastre, sin emojis como iconos. Su paleta (índigo y verde) y sus fuentes se descartaron por genéricas.
