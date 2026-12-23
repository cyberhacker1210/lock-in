// Lock In — notifications push (app fermée).
// Déployée en Edge Function Supabase, appelée toutes les 10 minutes par pg_cron
// (voir supabase/upgrade_v12_push.sql). Le chargement des données passe par l'API REST
// avec la clé service role (injectée par la plateforme).
//
// Envoie :
//   1. le rappel quotidien à l'heure choisie par le membre, s'il n'a rien fait ce jour-là ;
//   2. le récap du dimanche à 18 h (heure locale du membre).
// Les heures sont celles de l'appareil : chaque membre enregistre son décalage UTC (tz_offset_min).
import webpush from 'npm:web-push@3.6.7';

type MemberRow = {
  id: string;
  group_id: string;
  name: string;
  notify_enabled: boolean;
  reminder_hour: number;
  tz_offset_min: number;
  last_reminder_on: string | null;
  last_recap_on: string | null;
};

type SubRow = {
  id: string;
  member_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type PushPayload = { title: string; body: string; url: string };

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function restConfig() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Variables Supabase absentes.');
  return { url: url.replace(/\/+$/, ''), key };
}

async function rest<T>(url: string, key: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`REST ${response.status} ${path.split('?')[0]} : ${text.slice(0, 160)}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

/** Heure locale du membre : date, jour de la semaine, heure, bornes de la journée en UTC, lundi de la semaine. */
function localParts(utcMs: number, tzOffsetMin: number) {
  const local = new Date(utcMs + tzOffsetMin * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  const dow = local.getUTCDay();
  const hour = local.getUTCHours();
  const midnightUtc = Date.UTC(y, m, d) - tzOffsetMin * 60000;
  const monday = new Date(Date.UTC(y, m, d - ((dow + 6) % 7)));
  return {
    dateKey: `${y}-${pad(m + 1)}-${pad(d)}`,
    dow,
    hour,
    startIso: new Date(midnightUtc).toISOString(),
    endIso: new Date(midnightUtc + 86400000).toISOString(),
    weekKey: `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`,
  };
}

async function hasActivityToday(url: string, key: string, memberId: string, startIso: string, endIso: string) {
  const range = `member_id=eq.${memberId}&created_at=gte.${encodeURIComponent(startIso)}&created_at=lt.${encodeURIComponent(endIso)}&select=id&limit=1`;
  const [checkins, contributions] = await Promise.all([
    rest<{ id: string }[]>(url, key, `checkins?${range}`),
    rest<{ id: string }[]>(url, key, `goal_contributions?${range}`),
  ]);
  return (checkins?.length ?? 0) + (contributions?.length ?? 0) > 0;
}

/**
 * Réserve la journée (ou la semaine) pour ce membre avant l'envoi : deux appels simultanés
 * ne peuvent pas envoyer deux fois le même rappel.
 */
async function claim(
  url: string,
  key: string,
  memberId: string,
  column: 'last_reminder_on' | 'last_recap_on',
  value: string,
  previous: string | null,
): Promise<boolean> {
  const filter = previous === null ? `${column}.is.null` : `${column}.neq.${value}`;
  const rows = await rest<MemberRow[]>(url, key, `members?id=eq.${memberId}&${filter}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ [column]: value }),
  });
  return Array.isArray(rows) && rows.length > 0;
}

async function release(
  url: string,
  key: string,
  memberId: string,
  column: 'last_reminder_on' | 'last_recap_on',
  previous: string | null,
): Promise<void> {
  await rest(url, key, `members?id=eq.${memberId}`, {
    method: 'PATCH',
    body: JSON.stringify({ [column]: previous }),
  });
}

type SendResult = { sent: number; removed: number; errors: string[] };

async function sendToMember(url: string, key: string, subs: SubRow[], payload: PushPayload): Promise<SendResult> {
  const result: SendResult = { sent: 0, removed: 0, errors: [] };
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: 3600, urgency: 'normal' },
      );
      result.sent += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // Appareil désabonné ou abonnement expiré : on le retire.
        try {
          await rest(url, key, `push_subscriptions?id=eq.${sub.id}`, { method: 'DELETE' });
          result.removed += 1;
        } catch (deleteError) {
          result.errors.push(`suppression ${sub.id} : ${String((deleteError as Error)?.message ?? deleteError).slice(0, 120)}`);
        }
      } else {
        const message = String((error as Error)?.message ?? error).slice(0, 120);
        result.errors.push(`envoi ${sub.id} : ${status ?? 'erreur'} ${message}`);
      }
    }
  }
  return result;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ ok: false, error: 'Méthode non autorisée.' }, 405);

  const startedAt = new Date();
  try {
    const { url, key } = restConfig();
    const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
    const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
    const subject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contact@lock-in.app';
    if (!publicKey || !privateKey) return json({ ok: false, error: 'Secrets VAPID absents.' }, 500);
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const [members, subs, groups] = await Promise.all([
      rest<MemberRow[]>(
        url,
        key,
        'members?select=id,group_id,name,notify_enabled,reminder_hour,tz_offset_min,last_reminder_on,last_recap_on&notify_enabled=eq.true',
      ),
      rest<SubRow[]>(url, key, 'push_subscriptions?select=id,member_id,endpoint,p256dh,auth'),
      rest<{ id: string; name: string }[]>(url, key, 'groups?select=id,name'),
    ]);

    const groupName = new Map((groups ?? []).map((g) => [g.id, g.name]));
    const subsByMember = new Map<string, SubRow[]>();
    for (const sub of subs ?? []) {
      const list = subsByMember.get(sub.member_id) ?? [];
      list.push(sub);
      subsByMember.set(sub.member_id, list);
    }

    const summary = { checked: 0, sent: 0, removed: 0, errors: [] as string[] };
    for (const member of members ?? []) {
      const memberSubs = subsByMember.get(member.id) ?? [];
      if (memberSubs.length === 0) continue;
      summary.checked += 1;
      const local = localParts(startedAt.getTime(), Number(member.tz_offset_min) || 0);
      const hour = Number(member.reminder_hour);

      // Récap du dimanche (18 h locale) : envoyé même si le membre a déjà été actif.
      let recapClaimed = false;
      const recapDue = local.dow === 0 && local.hour === 18 && member.last_recap_on !== local.weekKey;
      if (recapDue) {
        try {
          recapClaimed = await claim(url, key, member.id, 'last_recap_on', local.weekKey, member.last_recap_on);
          if (recapClaimed) {
            const res = await sendToMember(url, key, memberSubs, {
              title: 'Lock In',
              body: 'Le récap de la semaine est prêt. Ouvre l’app pour voir tes chiffres.',
              url: '/?recap=1',
            });
            summary.sent += res.sent;
            summary.removed += res.removed;
            summary.errors.push(...res.errors);
            if (res.sent === 0 && res.removed === 0) {
              await release(url, key, member.id, 'last_recap_on', member.last_recap_on);
            }
          }
        } catch (error) {
          summary.errors.push(`récap ${member.id} : ${String((error as Error)?.message ?? error).slice(0, 140)}`);
        }
      }

      // Rappel quotidien (heure locale choisie) : seulement si rien n'a été fait aujourd'hui.
      const reminderDue = hour >= 0 && local.hour === hour && member.last_reminder_on !== local.dateKey;
      if (!reminderDue) continue;
      try {
        if (await hasActivityToday(url, key, member.id, local.startIso, local.endIso)) continue;
        const claimed = await claim(url, key, member.id, 'last_reminder_on', local.dateKey, member.last_reminder_on);
        if (!claimed) continue;
        const name = groupName.get(member.group_id);
        const label = name ? `Un point pour ${name}.` : 'Un point pour ton groupe.';
        const res = await sendToMember(url, key, memberSubs, {
          title: 'Lock In',
          body: `C’est l’heure de ton lock in. ${label}`,
          url: '/',
        });
        summary.sent += res.sent;
        summary.removed += res.removed;
        summary.errors.push(...res.errors);
        if (res.sent === 0 && res.removed === 0) {
          await release(url, key, member.id, 'last_reminder_on', member.last_reminder_on);
        }
      } catch (error) {
        summary.errors.push(`rappel ${member.id} : ${String((error as Error)?.message ?? error).slice(0, 140)}`);
      }
    }

    return json({ ok: true, ...summary });
  } catch (error) {
    return json({ ok: false, error: String((error as Error)?.message ?? error).slice(0, 300) }, 500);
  }
});
