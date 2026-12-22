import type { Store } from './store';

/** Clé publique VAPID (fournie au build par VITE_VAPID_PUBLIC_KEY). */
const VAPID_PUBLIC_KEY = ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '').trim();

/** Vrai si ce navigateur peut recevoir des notifications push app fermée. */
export function pushSupported(): boolean {
  return (
    VAPID_PUBLIC_KEY.length > 0 &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export type PushPrefs = {
  memberId: string;
  enabled: boolean;
  /** Heure locale du rappel quotidien (0 à 23). */
  reminderHour: number;
};

/**
 * Aligne les réglages serveur (rappel, fuseau) et l'abonnement push de cet appareil
 * sur les préférences du membre. Silencieux : les notifications app ouverte continuent
 * de fonctionner même si le push échoue ou est refusé.
 */
export async function syncPush(store: Store, prefs: PushPrefs): Promise<void> {
  const tzOffsetMin = -new Date().getTimezoneOffset();
  try {
    await store.updateNotifyState(prefs.memberId, {
      enabled: prefs.enabled,
      reminderHour: prefs.reminderHour,
      tzOffsetMin,
    });
  } catch {
    // réglage serveur facultatif : on continue quand même
  }
  if (!pushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (!prefs.enabled || Notification.permission !== 'granted') {
      if (existing) {
        try {
          await store.deletePushSubscription(existing.endpoint);
        } catch {
          // ligne déjà absente ou serveur indisponible : sans conséquence
        }
        try {
          await existing.unsubscribe();
        } catch {
          // désabonnement local impossible : sans conséquence
        }
      }
      return;
    }
    let subscription = existing;
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as unknown as BufferSource,
      });
    }
    const json = subscription.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!p256dh || !auth) return;
    await store.savePushSubscription({
      memberId: prefs.memberId,
      endpoint: subscription.endpoint,
      p256dh,
      auth,
      tzOffsetMin,
    });
  } catch {
    // push refusé ou indisponible sur cet appareil : on n'insiste pas
  }
}
