// Alertes danger sur le téléphone de la direction (notifications push Web).
// Sur iPhone, il faut d'abord installer l'appli sur l'écran d'accueil (iOS 16.4+).
import { supabase } from './supabase'
import { playerToken } from './player'

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true

function b64ToBytes(b64url: string) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export async function pushState(tenantId: string): Promise<PushState> {
  if (!('PushManager' in window) || !('Notification' in window)) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return 'off'
  const { data } = await supabase.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).eq('tenant_id', tenantId).maybeSingle()
  return data ? 'on' : 'off'
}

export async function enablePush(tenantId: string): Promise<PushState> {
  if (await Notification.requestPermission() !== 'granted') return 'denied'
  const reg = (await registration()) ?? (await navigator.serviceWorker.ready)
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { data, error } = await supabase.functions.invoke('danger-alert', { method: 'GET' })
    if (error || !data?.public_key) throw new Error('Service d\'alerte indisponible')
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(data.public_key) })
  }
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  // Le même téléphone peut avoir été abonné pour un autre golf ou un autre compte : on remplace.
  await supabase.from('push_subscriptions').delete().eq('endpoint', j.endpoint).eq('tenant_id', tenantId)
  const { error } = await supabase.from('push_subscriptions').insert({
    tenant_id: tenantId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
    user_agent: navigator.userAgent.slice(0, 300),
  })
  if (error) throw error
  return 'on'
}

export async function disablePush(tenantId: string): Promise<PushState> {
  const sub = await (await registration())?.pushManager.getSubscription()
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint).eq('tenant_id', tenantId)
    const { count } = await supabase.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('endpoint', sub.endpoint)
    if (!count) await sub.unsubscribe()
  }
  return 'off'
}

// ---------- Joueurs : notification « C'est réparé ! » ----------
// Pas de compte joueur : l'abonnement est rattaché au jeton du téléphone, via des fonctions SQL dédiées.

async function subscription(create: boolean) {
  const reg = (await registration()) ?? (create ? await navigator.serviceWorker.ready : null)
  if (!reg) return null
  let sub = await reg.pushManager.getSubscription()
  if (!sub && create) {
    const { data, error } = await supabase.functions.invoke('danger-alert', { method: 'GET' })
    if (error || !data?.public_key) throw new Error('Service de notification indisponible')
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(data.public_key) })
  }
  return sub
}

export async function playerPushState(slug: string): Promise<PushState> {
  if (!('PushManager' in window) || !('Notification' in window)) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const sub = await subscription(false)
  if (!sub) return 'off'
  const { data } = await supabase.rpc('player_push_get', { p_tenant_slug: slug, p_player_token: playerToken, p_endpoint: sub.endpoint })
  return data ? 'on' : 'off'
}

export async function setPlayerPush(slug: string, on: boolean): Promise<PushState> {
  if (on && await Notification.requestPermission() !== 'granted') return 'denied'
  const sub = await subscription(on)
  if (!sub) return 'off'
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const { error } = await supabase.rpc('player_push_set', {
    p_tenant_slug: slug, p_player_token: playerToken, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_on: on,
  })
  if (error) throw error
  return on ? 'on' : 'off'
}

/** Côté direction : prévient les joueurs quand un ticket passe en Résolu (une seule fois par ticket). */
export function notifyResolved(ticketId: string) {
  void supabase.functions.invoke('danger-alert', { body: { resolved_ticket_id: ticketId } }).catch(() => {})
}
