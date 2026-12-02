const casa = {
  ordering: 'votes', maxQueuedPerGuest: 3, addCooldownSec: 15, skipMode: 'vote', skipVoteMode: 'pct', skipVotePct: 50, pauseMode: 'direct',
  noRepeatMin: 60, maxDurationMin: 10, allowExplicit: true, controlCooldownSec: 20, globalControlCooldownSec: 8, allowAdd: true, skipVoteFixed: 3,
};

export const presets = {
  'Libre': { desc: 'Dale los mandos a todo el mundo.', rules: '10 canciones por persona · Salto directo', settings: { ...casa, maxQueuedPerGuest: 10, addCooldownSec: 0, skipMode: 'direct', noRepeatMin: 0, maxDurationMin: 15, controlCooldownSec: 10, globalControlCooldownSec: 5 } },
  'Fiesta en casa': { desc: 'Comparte la cola con tus amigos.', rules: '3 canciones por persona · Salto con el 50 %', settings: casa },
  'Fiesta grande': { desc: 'Deja sitio para más gente.', rules: '2 canciones por persona · Salto con el 30 %', settings: { ...casa, maxQueuedPerGuest: 2, addCooldownSec: 60, skipVotePct: 30, pauseMode: 'admin', noRepeatMin: 120, maxDurationMin: 7 } },
  'Cena tranquila': { desc: 'Lleva tú el ritmo de la cena.', rules: 'Orden de llegada · Sin canciones explícitas', settings: { ...casa, ordering: 'fifo', maxQueuedPerGuest: 2, addCooldownSec: 30, skipMode: 'admin', pauseMode: 'admin', noRepeatMin: 120, allowExplicit: false } },
};
