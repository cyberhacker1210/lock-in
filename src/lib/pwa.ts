import { useSyncExternalStore } from 'react';

/** État d'installation de l'app (PWA). */
export type InstallState = {
  /** Le navigateur a proposé l'installation (Chrome, Edge, Android…) et elle n'a pas encore été faite. */
  canInstall: boolean;
  /** L'app tourne déjà en mode installé (écran d'accueil ou fenêtre autonome). */
  standalone: boolean;
  /** Appareil iOS (iPhone / iPad) pas encore installé : l'installation passe par Partager → Sur l'écran d'accueil. */
  ios: boolean;
};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const media = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const nav = navigator as Navigator & { standalone?: boolean };
  return media || nav.standalone === true;
}

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iosDevice = /iPad|iPhone|iPod/.test(ua);
  // iPadOS récent se présente comme un Mac tactile.
  const ipadDesktop = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return (iosDevice || ipadDesktop) && !isStandalone();
}

function computeState(): InstallState {
  const standalone = isStandalone();
  return { canInstall: deferredPrompt !== null && !standalone, standalone, ios: isIos() };
}

// L'instantané est mis en cache : useSyncExternalStore exige un objet stable tant que rien n'a changé.
let snapshot: InstallState = computeState();
const listeners = new Set<() => void>();

function emit(): void {
  const next = computeState();
  if (
    next.canInstall === snapshot.canInstall &&
    next.standalone === snapshot.standalone &&
    next.ios === snapshot.ios
  ) {
    return;
  }
  snapshot = next;
  for (const listener of listeners) listener();
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallSnapshot(): InstallState {
  return snapshot;
}

/** Lance la fenêtre d'installation du navigateur. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  deferredPrompt = null;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  } finally {
    emit();
  }
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribeInstall, getInstallSnapshot, getInstallSnapshot);
}

/** Vrai quand le téléphone est connecté au réseau. */
function getOnlineSnapshot(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, getOnlineSnapshot, () => true);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    emit();
  });

  if (typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(display-mode: standalone)');
    if (typeof media.addEventListener === 'function') media.addEventListener('change', emit);
  }
}
