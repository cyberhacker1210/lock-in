/** File d'attente locale : actions faites sans réseau, envoyées au retour de la connexion. */
const KEY = 'lockin_pending_v1';

export type PendingKind =
  | 'checkin'
  | 'goal'
  | 'goals'
  | 'contribution'
  | 'deleteGoal'
  | 'toggleCommitment'
  | 'meetup'
  | 'completeMeetup'
  | 'vote';

export type PendingAction = {
  id: string;
  kind: PendingKind;
  payload: unknown;
  /** Texte court montré au membre (« Étude · 35 min »). */
  label: string;
  createdAt: number;
};

const KINDS: PendingKind[] = [
  'checkin',
  'goal',
  'goals',
  'contribution',
  'deleteGoal',
  'toggleCommitment',
  'meetup',
  'completeMeetup',
  'vote',
];

function isPendingKind(value: unknown): value is PendingKind {
  return typeof value === 'string' && (KINDS as string[]).includes(value);
}

function cleanList(value: unknown): PendingAction[] {
  if (!Array.isArray(value)) return [];
  const list: PendingAction[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<PendingAction>;
    if (typeof row.id !== 'string' || !row.id) continue;
    if (!isPendingKind(row.kind)) continue;
    if (typeof row.label !== 'string') continue;
    if (typeof row.createdAt !== 'number' || !Number.isFinite(row.createdAt)) continue;
    list.push({ id: row.id, kind: row.kind, payload: row.payload, label: row.label, createdAt: row.createdAt });
  }
  return list;
}

/** Lecture brute du stockage : ne lève jamais et n'écrit jamais. */
function readStorage(): PendingAction[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    return cleanList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeStorage(list: PendingAction[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (list.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // stockage indisponible ou plein : la file reste en mémoire pour la session
  }
}

let counter = 0;

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // crypto indisponible : on passe au repli ci-dessous
  }
  counter += 1;
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// Instantané stable (useSyncExternalStore exige le même objet tant que la file n'a pas changé).
let snapshot: PendingAction[] = readStorage();
const listeners = new Set<() => void>();

function publish(next: PendingAction[]): void {
  snapshot = next;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // un abonné en erreur ne doit pas bloquer les autres
    }
  }
}

function sameList(a: PendingAction[], b: PendingAction[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id) return false;
  }
  return true;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  // Un autre onglet a modifié la file : on se recale sur le stockage.
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    const next = readStorage();
    if (!sameList(snapshot, next)) publish(next);
  });
}

/** File en attente, relue depuis le stockage (liste vide si le stockage est vide ou illisible). */
export function loadPending(): PendingAction[] {
  return readStorage();
}

/** Ajoute une action à la file et renvoie l'action créée. */
export function enqueuePending(kind: PendingKind, payload: unknown, label: string): PendingAction {
  const action: PendingAction = {
    id: newId(),
    kind,
    payload,
    label,
    createdAt: Date.now(),
  };
  const next = [...loadPending(), action];
  writeStorage(next);
  publish(next);
  return action;
}

/** Retire une action de la file (après son envoi ou si elle est abandonnée). */
export function removePending(id: string): void {
  const current = loadPending();
  const next = current.filter((item) => item.id !== id);
  if (next.length === current.length) return;
  writeStorage(next);
  publish(next);
}

/** Vide la file (déconnexion, départ du groupe, fin d'envoi). */
export function clearPending(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
  } catch {
    // rien à faire
  }
  if (snapshot.length > 0 || readStorage().length > 0) publish([]);
}

/**
 * Vrai si l'action a échoué faute de réseau (hors ligne ou requête injoignable).
 * Faux pour une erreur applicative (message métier, contrainte Postgres…).
 */
export function isNetworkError(error: unknown): boolean {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  } catch {
    // navigator indisponible : on regarde l'erreur seule
  }
  if (error === null || error === undefined) return false;

  const parts: string[] = [];
  const collect = (value: unknown, depth: number) => {
    if (depth > 3 || value === null || value === undefined) return;
    if (typeof value === 'string') {
      parts.push(value);
      return;
    }
    if (typeof value !== 'object') return;
    const row = value as { message?: unknown; name?: unknown; code?: unknown; cause?: unknown };
    if (typeof row.message === 'string') parts.push(row.message);
    if (typeof row.name === 'string') parts.push(row.name);
    if (typeof row.code === 'string') parts.push(row.code);
    if (row.cause !== undefined) collect(row.cause, depth + 1);
  };
  collect(error, 0);

  const text = parts.join(' ').toLowerCase();
  if (!text) return false;

  const patterns = [
    'failed to fetch',
    'fetch failed',
    'networkerror',
    'network error',
    'network request failed',
    'load failed',
    'econnrefused',
    'econnreset',
    'etimedout',
    'enotfound',
    'eai_again',
    'timed out',
    'timeout',
    'socket hang up',
    'err_internet_disconnected',
    'err_network',
    'network connection was lost',
    'internet connection appears to be offline',
  ];
  return patterns.some((pattern) => text.includes(pattern));
}

/** Abonnement aux changements de la file (pour useSyncExternalStore). */
export function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Instantané stable de la file en attente. */
export function getPendingSnapshot(): PendingAction[] {
  return snapshot;
}
