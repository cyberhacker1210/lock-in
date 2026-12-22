export type NotifyPrefs = {
  enabled: boolean;
  /** Heure du rappel du soir, format HH:MM. */
  reminderHour: string;
};

const PREFS_KEY = 'lockin_notify_prefs_v1';

export function loadNotifyPrefs(): NotifyPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const value = JSON.parse(raw) as Partial<NotifyPrefs>;
      const hour = typeof value.reminderHour === 'string' && /^\d{2}:\d{2}$/.test(value.reminderHour) ? value.reminderHour : '20:00';
      return { enabled: value.enabled === true, reminderHour: hour };
    }
  } catch {
    // préférences illisibles : valeurs par défaut
  }
  return { enabled: false, reminderHour: '20:00' };
}

export function saveNotifyPrefs(prefs: NotifyPrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function notificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function currentPermission(): NotificationPermission {
  return notificationSupported() ? Notification.permission : 'denied';
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!notificationSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/**
 * Affiche une alerte sur le téléphone ou l'ordinateur.
 * Fonctionne quand l'app est ouverte (ou installée sur l'écran d'accueil).
 * Les alertes app fermée demanderaient un serveur d'envoi.
 */
export async function showNotification(title: string, body: string): Promise<void> {
  if (!notificationSupported() || Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: `${title}|${body}`,
  };
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    // L'alerte reste visible dans l'app (bandeau de série).
  }
}
