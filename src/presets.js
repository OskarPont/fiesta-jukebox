export const DEFAULT_SETTINGS = Object.freeze({
  pauseMode: 'direct',
  skipMode: 'vote',
  skipVoteMode: 'pct',
  skipVotePct: 50,
  skipVoteFixed: 3,
  maxQueuedPerGuest: 3,
  addCooldownSec: 15,
  controlCooldownSec: 20,
  globalControlCooldownSec: 8,
  ordering: 'votes',
  allowExplicit: true,
  maxDurationMin: 10,
  noRepeatMin: 60,
  allowAdd: true,
});

export const DEFAULT_PRESETS = [
  { id: 'libre', name: 'Libre', desc: 'Dale los mandos a todo el mundo.', settings: { ...DEFAULT_SETTINGS, maxQueuedPerGuest: 10, addCooldownSec: 0, skipMode: 'direct', noRepeatMin: 0, maxDurationMin: 15, controlCooldownSec: 10, globalControlCooldownSec: 5 } },
  { id: 'casa', name: 'Fiesta en casa', desc: 'Comparte la cola con tus amigos.', settings: { ...DEFAULT_SETTINGS } },
  { id: 'grande', name: 'Fiesta grande', desc: 'Deja sitio para más gente.', settings: { ...DEFAULT_SETTINGS, maxQueuedPerGuest: 2, addCooldownSec: 60, skipVotePct: 30, pauseMode: 'admin', noRepeatMin: 120, maxDurationMin: 7 } },
  { id: 'cena', name: 'Cena tranquila', desc: 'Lleva tú el ritmo de la cena.', settings: { ...DEFAULT_SETTINGS, ordering: 'fifo', maxQueuedPerGuest: 2, addCooldownSec: 30, skipMode: 'admin', pauseMode: 'admin', noRepeatMin: 120, allowExplicit: false } },
];

export function defaultPresets() { return structuredClone(DEFAULT_PRESETS); }
