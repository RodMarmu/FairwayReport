import { useEffect, useState } from 'react'
import { categoryOf } from '../../lib/categories'
import { fmtDay } from '../../lib/features'
import { HBars, Months } from '../direction/Stats'
import { fetchGolfStats, fmtDelay, type GolfStats } from './adminApi'

const MONTH = (k: string) => new Date(`${k}-15`).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })
type Serie = 'signalements' | 'problemes' | 'resolus'
const SERIES: { id: Serie; label: string }[] = [
  { id: 'signalements', label: 'Signalements' }, { id: 'problemes', label: 'Nouveaux problèmes' }, { id: 'resolus', label: 'Résolus' },
]

// Statistiques détaillées d'un golf, vues par l'administration de la plateforme.
export function GolfStatsPanel({ id }: { id: string }) {
  const [s, setS] = useState<GolfStats>()
  const [error, setError] = useState<string>()
  const [serie, setSerie] = useState<Serie>('signalements')
  useEffect(() => { fetchGolfStats(id).then(setS).catch((e) => setError(e instanceof Error ? e.message : String(e))) }, [id])

  if (error) return <p className="error">{error}</p>
  if (!s) return <section className="panel"><p className="muted small">Chargement des statistiques…</p></section>
  const rate = s.nouveaux_90j ? Math.round((s.resolus_90j / s.nouveaux_90j) * 100) : null
  const silent = s.derniere_action_equipe ? Math.floor((Date.now() - new Date(s.derniere_action_equipe).getTime()) / 864e5) : null

  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>📊 Statistiques du golf</h2><span className="muted small">90 derniers jours</span></div>
        <div className="tiles-kpi">
          <div className="kpi-tile"><span>Signalements</span><strong>{s.signalements_30j}</strong><em>30 jours · {s.signalements} au total</em></div>
          <div className="kpi-tile"><span>Taux de résolution</span><strong>{rate === null ? '—' : `${rate} %`}</strong><em>{s.resolus_90j} résolus / {s.nouveaux_90j} nouveaux</em></div>
          <div className="kpi-tile"><span>Délai médian</span><strong>{fmtDelay(s.delai_median_j)}</strong><em>du 1er signalement à la résolution</em></div>
          <div className="kpi-tile"><span>Prise en charge</span><strong>{s.prise_en_compte_mediane_h === null ? '—' : fmtDelay(s.prise_en_compte_mediane_h / 24)}</strong><em>délai médian avant la 1re action de l'équipe</em></div>
          <div className="kpi-tile"><span>Ouverts</span><strong>{s.ouverts}</strong><em>{s.urgents_ouverts} urgent{s.urgents_ouverts > 1 ? 's' : ''} · {s.ouverts_30j_plus} depuis plus de 30 j</em></div>
          <div className="kpi-tile"><span>Joueurs</span><strong>{s.joueurs_actifs_30j}</strong><em>actifs sur 30 j · {s.joueurs} au total · {s.joueurs_notifs} avec notifications</em></div>
          <div className="kpi-tile"><span>Équipe</span><strong>{s.direction + s.terrain}</strong><em>{s.direction} direction · {s.terrain} terrain{s.invitations ? ` · ${s.invitations} invitation${s.invitations > 1 ? 's' : ''}` : ''}</em></div>
          <div className="kpi-tile"><span>Activité de l'équipe</span><strong>{s.actions_equipe_30j}</strong><em>actions sur 30 j · {silent === null ? 'aucune action' : silent === 0 ? 'dernière aujourd\'hui' : `dernière le ${fmtDay(s.derniere_action_equipe)}`}</em></div>
        </div>
        {silent !== null && silent > 14 && s.ouverts > 0 && <p className="small error">⚠️ Aucune action de l'équipe depuis {silent} jours alors que {s.ouverts} problème{s.ouverts > 1 ? 's sont ouverts' : ' est ouvert'} : golf à relancer.</p>}
      </section>

      <section className="panel">
        <h2>Évolution sur 12 mois</h2>
        <div className="quick">
          {SERIES.map((x) => <button key={x.id} type="button" className={serie === x.id ? 'on' : ''} onClick={() => setSerie(x.id)}>{x.label}</button>)}
        </div>
        <Months data={s.mois.map((m) => ({ key: m.mois, label: MONTH(m.mois), value: m[serie] }))} />
      </section>

      <div className="two-cols stack-mobile">
        <section className="panel"><h2>Catégories</h2>
          <HBars rows={s.categories.map((c) => ({ key: c.category, label: `${categoryOf(c.category)?.icon ?? ''} ${categoryOf(c.category)?.label ?? c.category}`, value: c.n }))} />
        </section>
        <section className="panel"><h2>Trous les plus signalés</h2>
          <HBars rows={s.trous.map((t) => ({ key: String(t.hole), label: `Trou ${t.hole}`, value: t.n }))} />
        </section>
      </div>

      <section className="panel">
        <h2>Usage des options</h2>
        <ul className="usage">
          <li><span>📸 Signalements avec photo</span><strong>{s.avec_photo_pct === null ? '—' : `${s.avec_photo_pct} %`}</strong></li>
          <li><span>👍 « Moi aussi »</span><strong>{s.moi_aussi_90j}</strong></li>
          <li><span>🤖 Regroupements par l'IA</span><strong>{s.regroupements_ia_90j}</strong></li>
          <li><span>🚨 Alertes danger envoyées</span><strong>{s.alertes_danger_90j}</strong></li>
          <li><span>🔔 Appareils de la direction abonnés aux alertes</span><strong>{s.appareils_alerte}</strong></li>
          <li><span>📢 Messages à tous envoyés</span><strong>{s.messages_90j}</strong></li>
          <li><span>📣 Publications en ligne</span><strong>{s.publications}</strong></li>
        </ul>
      </section>
    </>
  )
}
