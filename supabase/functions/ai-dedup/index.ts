// Fonction serveur Supabase (Deno) : déduplication d'un signalement par IA.
// Appelée par l'appli juste après l'envoi d'un signalement : { report_id }.
// Compare le signalement (texte + photo) aux tickets ouverts du même trou et décide
// s'il s'agit du même problème qu'un ticket existant, ou d'un problème distinct.
//
// Secrets (Supabase → Edge Functions → Secrets) : ANTHROPIC_API_KEY (obligatoire),
// AI_MODEL (facultatif, par défaut claude-haiku-5-5 ; ex. claude-opus-5-5 pour un tri plus fin).
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.

import Anthropic from 'npm:@anthropic-ai/sdk@1'
import { createClient } from 'npm:@supabase/supabase-js@2'

const MODEL = Deno.env.get('AI_MODEL') || 'claude-haiku-5-5'
// Le repli automatique en cas de refus n'existe que sur certains modèles (pas sur Haiku).
const SERVER_FALLBACK = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2'].includes(MODEL)
// Probabilité (donnée par l'IA) que le signalement décrive le même problème que le ticket le plus proche.
const SAME_MIN = 0.7 // au-dessus : regroupé dans ce ticket
const DISTINCT_MAX = 0.35 // en dessous : problème distinct (ticket séparé)
// Entre les deux : doute, on garde l'affectation actuelle.

const CATEGORY_LABEL: Record<string, string> = {
  bunker: 'Bunker', green: 'Green abîmé', arrosage: 'Arrosage', arbre: 'Arbre / branche',
  signaletique: 'Signalétique', danger: 'Danger immédiat',
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Candidate = {
  id: string; category: string; urgent: boolean; report_count: number; summary: string | null
  descriptions: string[]; photo_path: string | null; other_reports: number
}
type Context = {
  report: { id: string; hole: number; category: string; description: string; photo_path: string | null
    ticket_id: string; checked: boolean; age_minutes: number; golf: string; ai_enabled?: boolean } | null
  candidates: Candidate[]
}
type Decision = { best_match: string; same_probability: number; reason: string; summary: string; urgent: boolean }

const SCHEMA = {
  type: 'object',
  properties: {
    best_match: { type: 'string', description: 'Identifiant du ticket le plus proche (T1, T2…), ou "aucun" si aucun ne parle du même genre de problème.' },
    same_probability: { type: 'number', description: 'Probabilité, entre 0 et 1, que le nouveau signalement décrive exactement le même problème physique que best_match (0 si "aucun").' },
    reason: { type: 'string', description: 'Justification courte en français (une phrase).' },
    summary: { type: 'string', description: 'Résumé en une phrase, en français, du problème du ticket final (en combinant les signalements).' },
    urgent: { type: 'boolean', description: 'true seulement si le problème met des personnes en danger immédiat.' },
  },
  required: ['best_match', 'same_probability', 'reason', 'summary', 'urgent'],
  additionalProperties: false,
}

const SYSTEM = `Tu aides la direction d'un golf à trier les signalements d'anomalies du parcours envoyés par les joueurs depuis leur téléphone.
On te donne un nouveau signalement et les tickets encore ouverts sur le même trou. Plusieurs joueurs signalent souvent le même problème avec des mots, des catégories ou des photos différents : la direction veut un seul ticket par problème réel, avec un compteur de signalements.

Décide si le nouveau signalement décrit le MÊME problème physique qu'un des tickets (même objet, même endroit du trou, même nature), ou un problème distinct.
- Deux défauts différents sur le même trou (ex. bunker de gauche et bunker de droite, ou trou de taupe et arroseur cassé) sont des problèmes distincts.
- La catégorie choisie par le joueur peut être fausse : fie-toi surtout à la description et aux photos.
- Un signalement sans description ni photo, de même catégorie qu'un ticket du même trou, est probablement le même problème (confiance moyenne).
- Indique le ticket le plus proche et une probabilité honnête que ce soit le même problème : proche de 1 si c'est clairement le même, proche de 0 si c'est clairement un autre défaut (autre objet ou autre endroit), autour de 0,5 si les informations ne permettent pas de trancher.
- Un faux regroupement masque un problème à la direction : ne donne une probabilité élevée que si les indices concordent.
Le résumé décrit le problème du ticket dans lequel le signalement finira (le ticket le plus proche si c'est le même problème, sinon le nouveau signalement seul). Il doit être factuel et utile au greenkeeper (quoi, où), sans inventer de détail.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405)

  let reportId: string
  try {
    reportId = (await req.json()).report_id
    if (!/^[0-9a-f-]{36}$/i.test(reportId)) throw new Error()
  } catch {
    return json({ error: 'report_id invalide' }, 400)
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: ctx, error: ctxErr } = await db.rpc('ai_context', { p_report: reportId })
  if (ctxErr) return json({ error: ctxErr.message }, 500)
  const { report, candidates } = ctx as Context
  // Garde-fous : signalement inconnu, déjà traité, ou trop ancien (évite les appels répétés).
  if (!report) return json({ status: 'inconnu' }, 404)
  // Noms des catégories propres au golf (sinon les catégories par défaut).
  const { data: own } = await db.from('reports').select('tenants(categories)').eq('id', reportId).maybeSingle()
  const catLabel: Record<string, string> = { ...CATEGORY_LABEL }
  for (const c of ((own?.tenants as unknown as { categories: { id: string; label: string }[] | null } | null)?.categories ?? [])) catLabel[c.id] = c.label
  if (report.checked) return json({ status: 'deja_traite' })
  if (report.age_minutes > 24 * 60) return json({ status: 'trop_ancien' })

  const skip = async (why: string) => {
    await db.rpc('ai_skip', { p_report: reportId, p_reason: why })
    return json({ status: 'ignore', reason: why })
  }
  // Option IA coupée pour ce golf (offre Essentiel ou réglage du super admin).
  if (report.ai_enabled === false) return skip('Option IA non activée pour ce golf')
  if (report.category === 'danger') return skip('Danger immédiat : toujours un ticket séparé')
  // Tickets comparables : ceux qui contiennent d'autres signalements que celui-ci.
  const options = candidates.filter((c) => c.other_reports > 0)
  if (options.length === 0) return skip('Aucun autre ticket ouvert sur ce trou')
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return skip('IA non configurée (clé ANTHROPIC_API_KEY absente)')

  // Liens signés temporaires pour que l'IA puisse voir les photos privées.
  const paths = [report.photo_path, ...options.map((c) => c.photo_path)].filter((p): p is string => !!p)
  const signed: Record<string, string> = {}
  if (paths.length) {
    const { data } = await db.storage.from('report-photos').createSignedUrls(paths, 600)
    for (const s of data ?? []) if (s.signedUrl && s.path) signed[s.path] = s.signedUrl
  }

  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  const text = (t: string) => content.push({ type: 'text', text: t })
  const image = (path: string | null) => {
    if (path && signed[path]) content.push({ type: 'image', source: { type: 'url', url: signed[path] } })
  }
  text(`Golf : ${report.golf}. Trou ${report.hole}.\n\nNOUVEAU SIGNALEMENT\nCatégorie choisie : ${catLabel[report.category] ?? report.category}\nDescription : ${report.description || '(aucune)'}\nPhoto : ${report.photo_path && signed[report.photo_path] ? 'ci-dessous' : 'aucune'}`)
  image(report.photo_path)
  const labels = new Map<string, string>()
  options.forEach((c, i) => {
    const label = `T${i + 1}`
    labels.set(label, c.id)
    text(`\nTICKET ${label} (ouvert, ${c.other_reports} signalement(s))\nCatégorie : ${catLabel[c.category] ?? c.category}\n` +
      (c.summary ? `Résumé : ${c.summary}\n` : '') +
      `Descriptions des joueurs : ${c.descriptions.length ? c.descriptions.map((d) => `« ${d} »`).join(' ; ') : '(aucune)'}\n` +
      `Photo : ${c.photo_path && signed[c.photo_path] ? 'ci-dessous' : 'aucune'}`)
    image(c.photo_path)
  })
  text(`\nIndique le ticket le plus proche (${[...labels.keys()].join(', ')}) ou "aucun", et la probabilité que ce soit le même problème.`)

  const client = new Anthropic({ apiKey })
  let decision: Decision
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      ...(SERVER_FALLBACK ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    })
    if (res.stop_reason === 'refusal') return skip('IA : demande refusée')
    const block = res.content.find((b) => b.type === 'text')
    if (!block || block.type !== 'text') return skip('IA : réponse vide')
    decision = JSON.parse(block.text) as Decision
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ status: 'reessayer_plus_tard' }, 503)
    if (e instanceof Anthropic.APIError) return skip(`IA indisponible (${e.status})`)
    return skip('IA : réponse illisible')
  }

  const best = labels.get(String(decision.best_match ?? '').trim().toUpperCase()) ?? null
  const p = best ? Math.max(0, Math.min(1, Number(decision.same_probability) || 0)) : 0
  const assigned = report.ticket_id
  let target: string | null
  if (best && p >= SAME_MIN) target = best // même problème
  else if (p <= DISTINCT_MAX) target = null // problème distinct
  else target = assigned // doute : on garde l'affectation actuelle
  const confidence = p

  // Le ticket propre au signalement (sans autre signalement) n'est pas une option : "null" = rester seul.
  if (target === assigned && !options.some((c) => c.id === assigned)) target = null

  const { data: finalTicket, error } = await db.rpc('ai_apply', {
    p_report: reportId, p_target: target, p_score: confidence,
    p_reason: String(decision.reason ?? '').slice(0, 500),
    p_summary: String(decision.summary ?? '').slice(0, 300),
    p_urgent: decision.urgent === true,
  })
  if (error) return json({ error: error.message }, 500)
  // L'IA a repéré un danger pour les personnes : alerte immédiate de la direction (une seule fois par ticket).
  if (decision.urgent === true && finalTicket) {
    await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/danger-alert`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket_id: finalTicket }),
    }).catch(() => {})
  }
  return json({ status: 'ok', ticket_id: finalTicket, merged: target !== null && target !== assigned, confidence })
})
