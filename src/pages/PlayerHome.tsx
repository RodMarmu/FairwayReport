import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useInstallPrompt } from '../pwa/useInstallPrompt'
import { afterPhotoUrl, markResolvedSeen, syncStatuses, useReports, type Report } from '../lib/reports'
import { categoryOf } from '../data/demo'
import { fmtDate, KIND, usePosts } from '../lib/posts'
import { levelOf, POINTS, useProfile } from '../lib/player'
import { useTenant } from '../lib/useTenant'
import { NearbyGolfBanner } from './NearbyGolfBanner'
import { InactiveGolf } from './InactiveGolf'
import { CourseBoard } from './CourseBoard'
import { HoursCard } from './HoursCard'
import { ResolvedPush } from './ResolvedPush'
import { CONDITIONS, isGood } from '../data/conditions'
import { hasFeature } from '../lib/features'

const COURSE = {
  ouvert: { cls: 'pill-open', label: '● Ouvert' },
  partiel: { cls: 'pill-warn', label: '● Partiellement ouvert' },
  ferme: { cls: 'pill-crit', label: '● Fermé' },
} as const

function statusPill(r: Report) {
  if (r.status === 'en_attente') return { cls: 'pill-warn', label: 'En attente d\'envoi' }
  switch (r.ticketStatus) {
    case 'resolu': return { cls: 'pill-open', label: 'Résolu ✓' }
    case 'en_cours': return { cls: 'pill-info', label: 'En cours' }
    case 'pris_en_compte': return { cls: 'pill-info', label: 'Pris en compte' }
    default: return { cls: 'pill-muted', label: 'Envoyé' }
  }
}

export function PlayerHome() {
  const { canInstall, install, showIosHint } = useInstallPrompt()
  const tenant = useTenant()
  const reports = useReports().filter((r) => r.tenantId === tenant?.slug)
  const { posts } = usePosts(tenant?.id)
  const { profile } = useProfile()
  const [params, setParams] = useSearchParams()
  const thanks = params.get('merci')

  useEffect(() => { void syncStatuses() }, [])

  const now = new Date()
  const closures = (posts ?? []).filter((p) => p.kind === 'fermeture' && p.published
    && (!p.ends_at || new Date(p.ends_at) > now) && (!p.event_at || new Date(p.event_at) <= now))
  const course = COURSE[tenant?.course_status ?? 'ouvert']
  const newlyResolved = reports.filter((r) => r.ticketStatus === 'resolu' && !r.resolvedSeen)
  const pending = reports.filter((r) => r.status === 'en_attente').length
  const level = levelOf(profile?.points ?? 0)
  const conditions = CONDITIONS.filter((c) => typeof tenant?.course_conditions?.[c.id] === 'boolean')
    .map((c) => ({ ...c, v: tenant!.course_conditions[c.id] }))

  if (tenant && !tenant.active) return <><NearbyGolfBanner /><InactiveGolf tenant={tenant} /></>
  const canReport = hasFeature(tenant, 'signalements')
  const game = hasFeature(tenant, 'classement')

  return (
    <>
      <NearbyGolfBanner />
      {thanks && (
        <div className="card celebrate">
          <span className="ic">🎉</span>
          <div className="grow">
            <strong>{thanks === 'deja' ? 'Déjà compté !' : game ? `Merci ! +${POINTS.report} points` : 'Merci !'}</strong>
            <div className="small">{thanks === 'hors-ligne'
              ? 'Ton signalement partira dès que tu retrouveras du réseau.'
              : thanks === 'deja' ? 'Tu avais déjà signalé ce problème : la direction l\'a bien noté.'
              : thanks === 'moi-aussi' ? 'Ta confirmation est ajoutée : la direction voit que le problème gêne plusieurs joueurs.'
              : 'La direction est prévenue. Tu seras informé quand ce sera réglé.'}</div>
            {tenant && <ResolvedPush slug={tenant.slug} inline />}
          </div>
          <button className="link small" onClick={() => setParams({})}>OK</button>
        </div>
      )}

      {newlyResolved.map((r) => (
        <div key={r.id} className="card celebrate resolved">
          <span className="ic">✅</span>
          <div className="grow">
            <strong>Problème résolu au trou {r.hole}</strong>
            <div className="small">{categoryOf(r.category)?.label} : la direction l'a traité grâce à ton signalement.{game && ` +${POINTS.resolved} points !`}</div>
            {r.afterPhoto && <img className="resolved-photo" src={afterPhotoUrl(r.afterPhoto)} alt="Après intervention" loading="lazy" />}
          </div>
          <button className="link small" onClick={() => markResolvedSeen([r.id])}>OK</button>
        </div>
      ))}

      {canInstall && (
        <div className="card install">
          <div>
            <strong>Installez l'appli</strong>
            <p>Accès direct depuis l'écran d'accueil, même sans réseau sur le parcours.</p>
          </div>
          <button className="btn" onClick={() => void install()}>Installer</button>
        </div>
      )}
      {showIosHint && (
        <div className="card install">
          <p>Pour installer : touchez <strong>Partager</strong> puis <strong>Sur l'écran d'accueil</strong>.</p>
        </div>
      )}

      <div className="card status">
        <div>
          <div className="muted">Parcours aujourd'hui</div>
          <span className={`pill ${course.cls}`}>{course.label}</span>
          {tenant?.course_message && <p className="small">{tenant.course_message}</p>}
        </div>
        {canReport ? <Link to="/signaler" className="btn pulse">Signaler une anomalie</Link>
          : <p className="small paused">Les signalements sont momentanément fermés sur ce golf. Tu peux toujours consulter l'état du parcours.</p>}
        {conditions.length > 0 && (
          <div className="conditions">
            {conditions.map((c) => (
              <span key={c.id} className={`cond ${isGood(c.id, c.v) ? 'good' : 'bad'}`}>{c.icon} {c.v ? c.yes : c.no}</span>
            ))}
          </div>
        )}
      </div>

      {tenant?.opening_hours && <HoursCard hours={tenant.opening_hours} exceptions={tenant.hours_exceptions ?? []} />}

      {closures.map((c) => (
        <div key={c.id} className="card row closure">
          <span className="ic">{KIND.fermeture.icon}</span>
          <div className="grow"><strong>{c.title}</strong>{c.body && <div className="small">{c.body}</div>}</div>
        </div>
      ))}

      {game && <Link to="/jeu" className="card row plain game-teaser">
        <span className="ic">{level.icon}</span>
        <div className="grow">
          <strong>{profile?.points ?? 0} points · {level.name}</strong>
          <div className="muted small">
            {profile?.rank ? `${profile.rank}ᵉ du club sur ${profile.players}` : 'Signale un problème pour entrer au classement'}
          </div>
        </div>
        <span className="muted">›</span>
      </Link>}

      {tenant && <CourseBoard key={tenant.slug} slug={tenant.slug} />}

      <h2>Mes signalements</h2>
      {pending > 0 && <p className="muted small">{pending} en attente d'envoi</p>}
      {tenant && !thanks && <ResolvedPush slug={tenant.slug} />}
      {reports.length === 0 ? (
        <p className="muted">Aucun signalement pour l'instant.</p>
      ) : (
        <ul className="list">
          {reports.map((r) => {
            const cat = categoryOf(r.category)
            const pill = statusPill(r)
            return (
              <li key={r.id} className="card row">
                <span className="ic">{cat?.icon}</span>
                <div className="grow">
                  <strong>Trou {r.hole} · {cat?.label}</strong>
                  <div className="muted small">{fmtDate(r.createdAt)}{r.description ? ` · ${r.description}` : ''}</div>
                  {r.ticketStatus === 'resolu' && r.resolvedAt && <div className="small seen">Résolu le {fmtDate(r.resolvedAt)}</div>}
                  {r.publicNote && <div className="small public-msg">💬 La direction : {r.publicNote}</div>}
                  {r.ticketStatus !== 'resolu' && r.reportCount && r.reportCount > 1 && (
                    <div className="small seen">Signalé par {r.reportCount} joueurs</div>
                  )}
                </div>
                <span className={`pill ${pill.cls}`}>{pill.label}</span>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
