import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { daysLeft, euros, FEATURES, fmtDay, FOUNDER_SEATS, PLANS, STATUS, type Plan } from '../../lib/features'
import { ACTION, fmtDelay, fetchGolfs, fetchJournal, fetchOverview, trialAlert, validateGolf, type AdminGolf, type JournalRow, type Overview } from './adminApi'

type Filter = 'tous' | 'en_attente' | 'essai' | 'fin_essai' | 'actif' | 'suspendu' | 'fondateurs'
const FILTERS: { id: Filter; label: string; test: (g: AdminGolf) => boolean }[] = [
  { id: 'tous', label: 'Tous', test: () => true },
  { id: 'en_attente', label: 'À valider', test: (g) => g.status === 'en_attente' },
  { id: 'essai', label: 'Essai', test: (g) => g.status === 'essai' },
  { id: 'fin_essai', label: 'Fin d\'essai', test: (g) => trialAlert(g) !== null },
  { id: 'actif', label: 'Actifs', test: (g) => g.status === 'actif' },
  { id: 'suspendu', label: 'Suspendus', test: (g) => g.status === 'suspendu' || g.status === 'resilie' || !g.status },
  { id: 'fondateurs', label: 'Fondateurs', test: (g) => g.founder },
]

const ago = (iso: string | null) => {
  if (!iso) return 'aucun signalement'
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5)
  return d === 0 ? 'signalé aujourd\'hui' : `dernier signalement il y a ${d} j`
}

export function StatusPill({ g }: { g: AdminGolf }) {
  if (!g.status) return <span className="pill pill-muted">Sans offre</span>
  const t = trialAlert(g)
  if (t === 'termine') return <span className="pill pill-crit">Essai terminé</span>
  return <span className={`pill ${STATUS[g.status].cls}`}>{STATUS[g.status].label}</span>
}

type SortKey = 'name' | 'reports_30d' | 'resolved_30d' | 'median_days_90d' | 'active_players_30d' | 'open_tickets' | 'last_team_action_at'
const COLS: { id: SortKey; label: string }[] = [
  { id: 'name', label: 'Golf' }, { id: 'reports_30d', label: 'Signal. 30 j' }, { id: 'resolved_30d', label: 'Résolus 30 j' },
  { id: 'median_days_90d', label: 'Délai médian' }, { id: 'active_players_30d', label: 'Joueurs 30 j' },
  { id: 'open_tickets', label: 'Ouverts' }, { id: 'last_team_action_at', label: 'Équipe vue' },
]
const sinceDays = (iso: string | null | undefined) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 864e5) : null)

// Tableau comparatif des golfs en service (essai ou actif), triable par colonne.
function Compare({ golfs }: { golfs: AdminGolf[] }) {
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'reports_30d', desc: true })
  const rows = golfs.filter((g) => g.status === 'essai' || g.status === 'actif')
  const val = (g: AdminGolf, k: SortKey): number | string => {
    if (k === 'name') return g.name
    if (k === 'last_team_action_at') return g.last_team_action_at ? new Date(g.last_team_action_at).getTime() : 0
    return Number(g[k] ?? -1)
  }
  rows.sort((a, b) => {
    const x = val(a, sort.k), y = val(b, sort.k)
    const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)
    return sort.desc ? -c : c
  })
  if (rows.length === 0) return null
  return (
    <section className="panel">
      <div className="panel-head"><h2>Comparer les golfs</h2><span className="muted small">touchez un titre pour trier</span></div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr>{COLS.map((c) => (
            <th key={c.id} onClick={() => setSort({ k: c.id, desc: sort.k === c.id ? !sort.desc : c.id !== 'name' })}>
              {c.label}{sort.k === c.id ? (sort.desc ? ' ↓' : ' ↑') : ''}
            </th>
          ))}</tr></thead>
          <tbody>{rows.map((g) => {
            const quiet = sinceDays(g.last_team_action_at)
            return (
              <tr key={g.id}>
                <td><Link to={`/admin/golf/${g.id}`}>{g.name}</Link></td>
                <td>{g.reports_30d}</td>
                <td>{g.resolved_30d ?? '—'}</td>
                <td>{fmtDelay(g.median_days_90d)}</td>
                <td>{g.active_players_30d ?? '—'}</td>
                <td>{g.open_tickets}</td>
                <td className={quiet !== null && quiet > 14 && g.open_tickets > 0 ? 'bad' : ''}>{quiet === null ? 'jamais' : quiet === 0 ? 'aujourd\'hui' : `il y a ${quiet} j`}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      <p className="hint">« Équipe vue » : dernière action de la direction ou du terrain sur un ticket. En rouge : plus de 14 jours avec des problèmes ouverts.</p>
    </section>
  )
}

// Rappel : options actives golf par golf (✓ actif, — coupé ; contour orange = réglage forcé, différent de l'offre).
function OptionsMatrix({ golfs }: { golfs: AdminGolf[] }) {
  const rows = golfs.filter((g) => g.status && g.status !== 'en_attente')
  return (
    <section className="panel">
      <div className="panel-head"><h2>Options actives par golf</h2><span className="muted small">état réel appliqué par le serveur</span></div>
      <div className="admin-table-wrap">
        <table className="admin-table matrix">
          <thead>
            <tr>
              <th>Offre</th>
              {FEATURES.map((f) => <th key={f.id} title={f.label}><span className="mx-ic">{f.icon}</span><span className="mx-lbl">{f.short}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {(Object.keys(PLANS) as Plan[]).map((p) => (
              <tr key={p} className="mx-ref">
                <td>{PLANS[p].label} <span className="muted">({PLANS[p].price} €)</span></td>
                {FEATURES.map((f) => <td key={f.id}>{PLANS[p].features.includes(f.id) ? <span className="mx on">✓</span> : <span className="mx off">—</span>}</td>)}
              </tr>
            ))}
            <tr className="mx-sep"><td colSpan={FEATURES.length + 1}>Golfs</td></tr>
            {rows.map((g) => {
              const closed = g.features.length === 0
              return (
                <tr key={g.id}>
                  <td>
                    <Link to={`/admin/golf/${g.id}`}>{g.name}</Link>
                    <span className="muted small"> · {g.plan ? PLANS[g.plan].label : '—'}{g.status === 'essai' ? ' (essai)' : ''}{closed ? ' · fermé' : ''}</span>
                  </td>
                  {FEATURES.map((f) => {
                    const on = g.features.includes(f.id)
                    const forced = f.id in (g.options ?? {})
                    return (
                      <td key={f.id}>
                        <span className={`mx ${on ? 'on' : 'off'} ${forced ? 'forced-cell' : ''}`} title={`${f.label} : ${on ? 'actif' : 'coupé'}${forced ? ' (forcé)' : ''}`}>{on ? '✓' : '—'}</span>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">Les trois premières lignes rappellent le contenu de chaque offre (pendant l'essai : offre Club). Une case entourée en orange est un réglage forcé pour ce golf. Un golf suspendu, résilié ou en fin d'essai n'a aucune option.</p>
    </section>
  )
}

export function AdminHome() {
  const [golfs, setGolfs] = useState<AdminGolf[]>()
  const [ov, setOv] = useState<Overview>()
  const [journal, setJournal] = useState<JournalRow[]>([])
  const [filter, setFilter] = useState<Filter>('tous')
  const [q, setQ] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState<string>()

  const load = useCallback(async () => {
    try {
      const [g, o, j] = await Promise.all([fetchGolfs(), fetchOverview(), fetchJournal()])
      setGolfs(g); setOv(o); setJournal(j); setError(undefined)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }, [])
  useEffect(() => { void load() }, [load])

  const pending = (golfs ?? []).filter((g) => g.status === 'en_attente')
  const list = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!
    const words = q.trim().toLowerCase()
    return (golfs ?? []).filter(f.test).filter((g) => !words
      || `${g.name} ${g.city} ${g.slug} ${g.directors.join(' ')}`.toLowerCase().includes(words))
  }, [golfs, filter, q])

  const approve = async (g: AdminGolf) => {
    setBusy(g.id)
    try { await validateGolf(g.id, true); await load() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    setBusy(undefined)
  }

  if (error && !golfs) return <p className="error">{error}</p>
  if (!golfs || !ov) return <p className="muted">Chargement…</p>

  return (
    <div className="dir-page">
      <section className="panel">
        <div className="panel-head"><h2>Tableau de bord</h2><span className="muted small">Toute la plateforme</span></div>
        <div className="tiles-kpi">
          <div className="kpi-tile"><span>Revenu mensuel</span><strong>{euros(ov.mrr)}</strong><em>HT, {ov.actif} golf{ov.actif > 1 ? 's' : ''} actif{ov.actif > 1 ? 's' : ''}{ov.mrr_essais ? ` · ${euros(ov.mrr_essais)} en essai` : ''}</em></div>
          <div className="kpi-tile"><span>Golfs</span><strong>{ov.golfs}</strong><em>{ov.essai} en essai · {ov.suspendu} suspendu{ov.suspendu > 1 ? 's' : ''}</em></div>
          <div className="kpi-tile"><span>À valider</span><strong>{ov.en_attente}</strong><em>{ov.essai_fin_14j} essai{ov.essai_fin_14j > 1 ? 's' : ''} finissent sous 14 j{ov.essai_termine ? ` · ${ov.essai_termine} terminé${ov.essai_termine > 1 ? 's' : ''}` : ''}</em></div>
          <div className="kpi-tile"><span>Fondateurs</span><strong>{ov.fondateurs} / {FOUNDER_SEATS}</strong><em>{Math.max(0, FOUNDER_SEATS - ov.fondateurs)} place{FOUNDER_SEATS - ov.fondateurs > 1 ? 's' : ''} restante{FOUNDER_SEATS - ov.fondateurs > 1 ? 's' : ''}</em></div>
          <div className="kpi-tile"><span>Signalements</span><strong>{ov.signalements_30j}</strong><em>30 jours · {ov.signalements_7j} cette semaine</em></div>
          <div className="kpi-tile"><span>Joueurs actifs</span><strong>{ov.joueurs_30j}</strong><em>30 jours · {ov.resolus_30j} problèmes résolus</em></div>
          <div className="kpi-tile"><span>Golfs utilisés</span><strong>{ov.golfs_actifs_30j}</strong><em>{ov.sans_activite_14j} sans signalement depuis 14 j</em></div>
        </div>
      </section>

      {pending.length > 0 && (
        <section className="panel">
          <div className="panel-head"><h2>Inscriptions à valider · {pending.length}</h2></div>
          <ul className="admin-list">
            {pending.map((g) => (
              <li key={g.id} className="admin-golf">
                <Link to={`/admin/golf/${g.id}`} className="grow">
                  <strong>{g.name}</strong>
                  <span className="muted small">{g.city || 'ville inconnue'} · {g.holes} trous · {g.from_directory ? 'annuaire' : 'golf créé à la main'}</span>
                  <span className="small">Par {g.claimed_by_email ?? g.directors.join(', ')} · le {fmtDay(g.claimed_at)}</span>
                </Link>
                <div className="admin-actions">
                  <button className="btn small" disabled={busy === g.id} onClick={() => void approve(g)}>Valider</button>
                  <Link className="link small" to={`/admin/golf/${g.id}`}>Détails</Link>
                </div>
              </li>
            ))}
          </ul>
          <p className="hint">Valider démarre l'essai gratuit de 60 jours. Vérifiez que l'adresse e-mail correspond bien au golf (domaine du club, appel au secrétariat).</p>
        </section>
      )}

      <section className="panel">
        <div className="panel-head"><h2>Golfs</h2></div>
        <input className="full" type="search" placeholder="Nom, ville, e-mail de la direction…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un golf" />
        <div className="quick">
          {FILTERS.map((f) => {
            const n = golfs.filter(f.test).length
            return <button key={f.id} type="button" className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>{f.label} · {n}</button>
          })}
        </div>
        {error && <p className="error">{error}</p>}
        {list.length === 0 ? <p className="muted small">Aucun golf.</p> : (
          <ul className="admin-list">
            {list.map((g) => {
              const left = daysLeft(g.trial_ends_at)
              return (
                <li key={g.id}>
                  <Link to={`/admin/golf/${g.id}`} className="admin-golf">
                    <span className="grow">
                      <strong>{g.name}{g.founder && <span className="founder" title="Golf fondateur"> ★</span>}</strong>
                      <span className="muted small">{g.city ? `${g.city} · ` : ''}{g.directors[0] ?? 'pas encore de direction'}{g.directors.length > 1 ? ` +${g.directors.length - 1}` : ''}</span>
                      <span className="small">
                        {g.plan ? PLANS[g.plan].label : '—'}
                        {g.status === 'essai' && left !== null && (left > 0 ? ` · essai : ${left} j restant${left > 1 ? 's' : ''}` : ' · essai terminé')}
                        {` · ${g.reports_30d} signalement${g.reports_30d > 1 ? 's' : ''} / 30 j · ${ago(g.last_report_at)}`}
                      </span>
                    </span>
                    <StatusPill g={g} />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <OptionsMatrix golfs={golfs} />

      <Compare golfs={golfs} />

      {ov.recommandes.length > 0 && (
        <section className="panel">
          <div className="panel-head"><h2>Golfs les plus demandés</h2><span className="muted small">pas encore inscrits</span></div>
          <p className="hint">Recommandés par leurs joueurs depuis l'appli : de bons prospects à démarcher.</p>
          <ul className="admin-list">
            {ov.recommandes.map((r) => (
              <li key={r.slug} className="admin-golf">
                <span className="grow"><strong>{r.name}</strong><span className="muted small">{r.city}</span></span>
                <span className="pill pill-info">👍 {r.n}</span>
                <Link className="link small" to={`/admin/nouveau?golf=${r.slug}`}>Inscrire</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {journal.length > 0 && (
        <details className="panel fold">
          <summary><div className="grow"><h2>Journal</h2><span className="muted small">Dernières actions du super admin</span></div></summary>
          <ul className="journal">
            {journal.slice(0, 30).map((j, i) => (
              <li key={i} className="small">
                <span className="muted">{new Date(j.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>{' '}
                {ACTION[j.action] ?? j.action} · <strong>{j.golf ?? (j.detail.golf as string | undefined) ?? '—'}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
