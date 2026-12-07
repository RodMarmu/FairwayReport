// Fonction serveur Supabase (Deno) : e-mail d'annonce de GolfPulse aux adhérents d'un golf.
//
// POST { tenant_id, ids?: string[], message?: string, test?: true }
//   - réservé à la direction du golf (jeton de connexion vérifié ici) ;
//   - sans ids : adhérents qui n'ont encore reçu aucun e-mail ; avec ids : ces adhérents
//     (un renvoi n'est possible que 3 jours après le précédent, 3 envois au plus par adhérent) ;
//   - test : envoie un exemple à la personne connectée seulement, sans rien marquer.
//   Renvoie { sent, remaining } : au plus 300 e-mails par appel (quota gratuit journalier de Brevo).
//
// Secrets à configurer (Supabase → Edge Functions → Secrets) :
//   BREVO_API_KEY : clé API Brevo (brevo.com → SMTP & API → Clés API)
//   MAIL_FROM     : adresse d'expédition validée dans Brevo (ex. bonjour@golfpulse.fr)
//   APP_URL       : facultatif, adresse de l'appli (https://golfpulse.netlify.app par défaut)
// Sans BREVO_API_KEY / MAIL_FROM, la fonction répond { error: 'not_configured' } et l'appli propose
// d'envoyer l'annonce depuis la messagerie du golf (liens personnels en CSV).

import { createClient } from 'npm:@supabase/supabase-js@2'

const APP_URL = (Deno.env.get('APP_URL') || 'https://golfpulse.netlify.app').replace(/\/$/, '')
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY') ?? ''
const MAIL_FROM = Deno.env.get('MAIL_FROM') ?? ''
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PER_CALL = 300
const BATCH = 50

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const URL_ = Deno.env.get('SUPABASE_URL')!
const db = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

type Member = { id: string; email: string; first_name: string; last_name: string; code: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const DEFAULT_MESSAGE = (golf: string) =>
  `Le ${golf} lance GolfPulse, un nouveau service pour ses adhérents : un bunker abîmé, une fuite d'arrosage, une branche tombée ? ` +
  `Prenez une photo depuis le parcours, c'est transmis à l'équipe en dix secondes, et vous êtes prévenu dès que c'est réparé.`

function email(golf: string, m: Pick<Member, 'first_name' | 'code'>, message: string) {
  const link = `${APP_URL}/bienvenue/${m.code}`
  const hello = m.first_name ? `Bonjour ${m.first_name},` : 'Bonjour,'
  const points = [
    ['📸', 'Signalez un problème sur le parcours en dix secondes, photo à l\'appui'],
    ['✅', 'Suivez la réparation et recevez « C\'est réparé ! »'],
    ['⛳', 'Consultez l\'état du parcours, les horaires et les actus du club en direct'],
  ]
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f3ee;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1d1d1b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3ee;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#12432c;color:#fff;padding:18px 24px;font-size:18px;font-weight:700"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#c8f25a;margin-right:8px"></span>GolfPulse · ${esc(golf)}</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 14px;font-size:16px">${esc(hello)}</p>
<p style="margin:0 0 18px;font-size:15px;line-height:1.5">${esc(message).replace(/\n/g, '<br>')}</p>
${points.map(([i, t]) => `<p style="margin:0 0 8px;font-size:15px">${i}&nbsp; ${esc(t)}</p>`).join('')}
<p style="margin:24px 0 8px;text-align:center"><a href="${link}" style="display:inline-block;background:#c8f25a;color:#12432c;font-weight:700;font-size:16px;text-decoration:none;padding:14px 26px;border-radius:999px">Activer mon accès</a></p>
<p style="margin:0 0 4px;font-size:13px;color:#6b6a64;text-align:center">Aucun mot de passe : ouvrez ce lien sur votre téléphone, puis ajoutez GolfPulse à votre écran d'accueil.</p>
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eceae2;font-size:12px;color:#6b6a64">Vous recevez ce message car vous êtes adhérent du ${esc(golf)}. Une question ? Répondez simplement à cet e-mail.</td></tr>
</table></td></tr></table></body></html>`
  const text = `${hello}\n\n${message}\n\n- Signalez un problème sur le parcours en dix secondes, photo à l'appui\n- Suivez la réparation et recevez « C'est réparé ! »\n- Consultez l'état du parcours, les horaires et les actus du club en direct\n\nActiver mon accès : ${link}\n(Aucun mot de passe : ouvrez ce lien sur votre téléphone.)\n\nVous recevez ce message car vous êtes adhérent du ${golf}. Une question ? Répondez simplement à cet e-mail.`
  return { html, text }
}

async function brevo(golf: string, replyTo: string, subject: string, versions: { to: Member | { email: string; first_name: string; last_name: string }; html: string; text: string }[]) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: `${golf} via GolfPulse`.slice(0, 70), email: MAIL_FROM },
      replyTo: { email: replyTo },
      subject,
      htmlContent: versions[0].html,
      textContent: versions[0].text,
      tags: ['annonce-adherents'],
      messageVersions: versions.map((v) => ({
        to: [{ email: v.to.email, name: `${v.to.first_name} ${v.to.last_name}`.trim() || undefined }],
        htmlContent: v.html,
        textContent: v.text,
      })),
    }),
  })
  if (!r.ok) throw new Error(`Brevo ${r.status} : ${(await r.text()).slice(0, 300)}`)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  // Personne connectée et direction du golf.
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = await db.auth.getUser(token)
  const user = auth?.user
  if (!user?.email) return json({ error: 'Connexion requise' }, 401)

  let body: { tenant_id?: string; ids?: string[]; message?: string; test?: boolean }
  try { body = await req.json() } catch { return json({ error: 'JSON invalide' }, 400) }
  const tenantId = body.tenant_id ?? ''
  if (!UUID.test(tenantId)) return json({ error: 'Golf inconnu' }, 400)

  const { data: ok } = await db.rpc('can_invite_members', { p_tenant: tenantId, p_user: user.id })
  if (ok !== true) return json({ error: 'Réservé à la direction du golf' }, 403)

  if (!BREVO_API_KEY || !MAIL_FROM) return json({ error: 'not_configured' }, 503)

  const { data: golfRow } = await db.from('tenants').select('name').eq('id', tenantId).single()
  const golf = (golfRow?.name as string) ?? 'golf'
  const message = (body.message ?? '').trim().slice(0, 1200) || DEFAULT_MESSAGE(golf)
  const subject = `Nouveau au ${golf} : GolfPulse, le parcours en direct`.slice(0, 150)

  try {
    if (body.test) {
      const { data: one } = await db.from('club_members').select('code, first_name').eq('tenant_id', tenantId).limit(1).maybeSingle()
      const sample = { first_name: (one?.first_name as string) || 'Prénom', code: (one?.code as string) ?? '00000000-0000-0000-0000-000000000000' }
      const e = email(golf, sample, message)
      await brevo(golf, user.email, `[Essai] ${subject}`, [{ to: { email: user.email, first_name: '', last_name: '' }, ...e }])
      return json({ sent: 1, remaining: 0, test: true })
    }

    let q = db.from('club_members').select('id, email, first_name, last_name, code', { count: 'exact' }).eq('tenant_id', tenantId)
    if (Array.isArray(body.ids) && body.ids.length) {
      const ids = body.ids.filter((x) => UUID.test(x)).slice(0, 5000)
      q = q.in('id', ids).lt('invite_count', 3)
        .or(`invited_at.is.null,invited_at.lt.${new Date(Date.now() - 3 * 864e5).toISOString()}`)
    } else {
      q = q.is('invited_at', null)
    }
    const { data, count, error } = await q.order('created_at').limit(PER_CALL)
    if (error) throw error
    const members = (data ?? []) as Member[]

    let sent = 0
    for (let i = 0; i < members.length; i += BATCH) {
      const chunk = members.slice(i, i + BATCH)
      await brevo(golf, user.email, subject, chunk.map((m) => ({ to: m, ...email(golf, m, message) })))
      const ids = chunk.map((m) => m.id)
      await db.rpc('mark_members_invited', { p_ids: ids })
      sent += chunk.length
    }
    return json({ sent, remaining: Math.max(0, (count ?? 0) - sent) })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502)
  }
})
