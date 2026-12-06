// Fonction serveur Supabase (Deno) : alerte « danger immédiat » envoyée sur les téléphones de la direction.
//
// GET  → { public_key } : clé publique VAPID dont l'appli a besoin pour s'abonner aux notifications.
//        Les clés sont créées automatiquement au premier appel et gardées dans la table push_vapid.
// POST { report_id } ou { ticket_id } → si le ticket est urgent et pas encore signalé, envoie une
//        notification push à tous les membres du golf abonnés. Un ticket n'est alerté qu'une fois.
// POST { resolved_ticket_id } → si le ticket est résolu, prévient une fois les joueurs qui l'avaient signalé
//        et ont activé les notifications (« C'est réparé ! »), avec la photo « après » s'il y en a une.
// POST { broadcast_id } → envoie (une seule fois) le message de la direction à tous les joueurs abonnés du golf.
//
// Aucun secret à configurer : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2'
import * as webpush from 'jsr:@negrel/webpush@0.5.0'

const APP_URL = Deno.env.get('APP_URL') || 'https://fairwayreport.netlify.app'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CATEGORY_LABEL: Record<string, string> = {
  bunker: 'Bunker', green: 'Green abîmé', arrosage: 'Arrosage', arbre: 'Arbre / branche',
  signaletique: 'Signalétique', danger: 'Danger immédiat',
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

type Vapid = { keys: CryptoKeyPair; publicKey: string }
let vapid: Promise<Vapid> | null = null

// Clés VAPID : lues en base, ou créées une fois pour toutes.
function getVapid(): Promise<Vapid> {
  vapid ??= (async () => {
    const read = () => db.from('push_vapid').select('public_jwk, private_jwk, public_key').eq('id', 1).maybeSingle()
    let { data, error } = await read()
    if (error) throw error
    if (!data) {
      const fresh = await webpush.generateVapidKeys({ extractable: true })
      const jwk = await webpush.exportVapidKeys(fresh)
      const publicKey = await webpush.exportApplicationServerKey(fresh)
      // Si deux appels créent les clés en même temps, la première écriture gagne.
      await db.from('push_vapid').upsert(
        { id: 1, public_jwk: jwk.publicKey, private_jwk: jwk.privateKey, public_key: publicKey },
        { onConflict: 'id', ignoreDuplicates: true },
      )
      ;({ data, error } = await read())
      if (error || !data) throw error ?? new Error('Clés VAPID introuvables')
    }
    const keys = await webpush.importVapidKeys({ publicKey: data.public_jwk, privateKey: data.private_jwk }, { extractable: false })
    return { keys, publicKey: data.public_key as string }
  })().catch((e) => { vapid = null; throw e })
  return vapid
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  if (req.method === 'GET') {
    try {
      return json({ public_key: (await getVapid()).publicKey })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 500)
    }
  }
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  let body: { report_id?: string; ticket_id?: string; resolved_ticket_id?: string; broadcast_id?: string }
  try { body = await req.json() } catch { return json({ error: 'JSON invalide' }, 400) }
  if (body.resolved_ticket_id) return notifyResolved(body.resolved_ticket_id)
  if (body.broadcast_id) return sendBroadcast(body.broadcast_id)

  let ticketId = body.ticket_id
  if (!ticketId && body.report_id && UUID.test(body.report_id)) {
    // Signalement récent uniquement : on ne relance pas d'alerte sur un vieux signalement.
    const { data } = await db.from('reports').select('ticket_id, created_at').eq('id', body.report_id).maybeSingle()
    if (data && Date.now() - new Date(data.created_at).getTime() < 3600_000) ticketId = data.ticket_id
  }
  if (!ticketId || !UUID.test(ticketId)) return json({ status: 'ignore', reason: 'Ticket introuvable' })

  const { data: claimed, error } = await db.rpc('claim_alert', { p_ticket: ticketId })
  if (error) return json({ error: error.message }, 500)
  const t = (claimed as { ticket_id: string; tenant_id: string; hole: number; category: string; summary: string | null; description: string | null; golf: string }[])[0]
  if (!t) return json({ status: 'ignore', reason: 'Pas urgent, résolu ou déjà alerté' })

  const { data: golf } = await db.from('tenants').select('categories').eq('id', t.tenant_id).maybeSingle()
  const own = (golf?.categories as { id: string; label: string }[] | null)?.find((c) => c.id === t.category)
  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('tenant_id', t.tenant_id)
  if (!subs?.length) return json({ status: 'ok', sent: 0, reason: 'Aucun téléphone abonné' })

  const { keys } = await getVapid()
  const app = await webpush.ApplicationServer.new({ contactInformation: APP_URL, vapidKeys: keys })
  const detail = (t.summary || t.description || own?.label || CATEGORY_LABEL[t.category] || t.category).slice(0, 140)
  const message = JSON.stringify({
    title: `🚨 ${t.category === 'danger' ? 'Danger' : own?.label ?? 'Urgent'} trou ${t.hole} – ${t.golf}`,
    body: detail,
    url: `/direction/tickets/${t.ticket_id}`,
    tag: `danger-${t.ticket_id}`,
  })

  let sent = 0
  const gone: string[] = []
  await Promise.all(subs.map(async (s) => {
    try {
      await app.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(message, { urgency: webpush.Urgency.High, ttl: 6 * 3600, topic: t.ticket_id.replaceAll('-', '') })
      sent++
    } catch (e) {
      // Téléphone désabonné ou application désinstallée : on nettoie.
      if (e instanceof webpush.PushMessageError && e.isGone()) gone.push(s.id)
      else console.error('push', s.endpoint.slice(0, 40), e)
    }
  }))
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone)
  return json({ status: 'ok', sent, removed: gone.length })
})

type Sub = { id: string; endpoint: string; p256dh: string; auth: string }

async function send(subs: Sub[], message: string, opts: { urgent: boolean; topic: string }, table: string) {
  const { keys } = await getVapid()
  const app = await webpush.ApplicationServer.new({ contactInformation: APP_URL, vapidKeys: keys })
  let sent = 0
  const gone: string[] = []
  await Promise.all(subs.map(async (s) => {
    try {
      await app.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(message, { urgency: opts.urgent ? webpush.Urgency.High : webpush.Urgency.Normal, ttl: 24 * 3600, topic: opts.topic })
      sent++
    } catch (e) {
      if (e instanceof webpush.PushMessageError && e.isGone()) gone.push(s.id)
      else console.error('push', s.endpoint.slice(0, 40), e)
    }
  }))
  if (gone.length) await db.from(table).delete().in('id', gone)
  return { sent, removed: gone.length }
}

// « C'est réparé ! » : prévient les joueurs qui avaient signalé ce problème.
async function notifyResolved(ticketId: string) {
  if (!UUID.test(ticketId)) return json({ status: 'ignore', reason: 'Ticket introuvable' })
  const { data, error } = await db.rpc('claim_resolved', { p_ticket: ticketId })
  if (error) return json({ error: error.message }, 500)
  const rows = (data ?? []) as (Sub & { sub_id: string; hole: number; category: string; golf: string; tenant_id: string; after_photo: string | null })[]
  if (!rows.length) return json({ status: 'ok', sent: 0, reason: 'Pas résolu, déjà prévenu ou aucun joueur abonné' })
  const t = rows[0]
  const { data: golf } = await db.from('tenants').select('categories').eq('id', t.tenant_id).maybeSingle()
  const own = (golf?.categories as { id: string; label: string }[] | null)?.find((c) => c.id === t.category)
  const label = own?.label ?? CATEGORY_LABEL[t.category] ?? t.category
  const message = JSON.stringify({
    title: `✅ C'est réparé ! Trou ${t.hole} – ${t.golf}`,
    body: `${label} : la direction a traité le problème grâce à ton signalement. Merci !`,
    url: '/',
    tag: `resolu-${ticketId}`,
    calm: true,
    image: t.after_photo ? `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/after-photos/${t.after_photo}` : undefined,
  })
  const r = await send(rows.map((x) => ({ ...x, id: x.sub_id })), message, { urgent: false, topic: `r${ticketId.replaceAll('-', '').slice(0, 30)}` }, 'player_push')
  return json({ status: 'ok', ...r })
}

// Message de la direction à tous les joueurs.
async function sendBroadcast(id: string) {
  if (!UUID.test(id)) return json({ status: 'ignore', reason: 'Message introuvable' })
  const { data, error } = await db.rpc('claim_broadcast', { p_id: id })
  if (error) return json({ error: error.message }, 500)
  const rows = (data ?? []) as (Sub & { sub_id: string; title: string; body: string; golf: string })[]
  if (!rows.length) {
    await db.from('broadcasts').update({ sent_count: 0 }).eq('id', id).is('sent_count', null)
    return json({ status: 'ok', sent: 0 })
  }
  const b = rows[0]
  const message = JSON.stringify({ title: `📢 ${b.golf} : ${b.title}`, body: b.body, url: '/club', tag: `info-${id}`, calm: true })
  const r = await send(rows.map((x) => ({ ...x, id: x.sub_id })), message, { urgent: true, topic: `b${id.replaceAll('-', '').slice(0, 30)}` }, 'player_push')
  await db.from('broadcasts').update({ sent_count: r.sent }).eq('id', id)
  return json({ status: 'ok', ...r })
}
