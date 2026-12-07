import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { decodeFile, downloadCsv, parseCsv, preview, toMembers, type PreviewRow, type PreviewStatus } from '../../lib/csv'
import { fmtDay } from '../../lib/features'
import type { DirectionContext } from './DirectionLayout'

type Adherent = {
  id: string; email: string; first_name: string; last_name: string; code: string
  joined_at: string | null; invited_at: string | null; invite_count: number; created_at: string
}

const STATUS: Record<PreviewStatus, { label: string; cls: string; hint: string }> = {
  new: { label: 'Nouveau', cls: 'pill-open', hint: 'sera ajouté' },
  update: { label: 'Nom modifié', cls: 'pill-info', hint: 'déjà inscrit, nom mis à jour' },
  same: { label: 'Déjà inscrit', cls: 'pill-muted', hint: 'ignoré' },
  dup: { label: 'Doublon', cls: 'pill-warn', hint: 'adresse déjà plus haut dans le fichier, ignorée' },
  invalid: { label: 'E-mail invalide', cls: 'pill-crit', hint: 'ignoré' },
}
const ORDER: PreviewStatus[] = ['new', 'update', 'invalid', 'dup', 'same']

const defaultMessage = (golf: string) =>
  `Le ${golf} lance GolfPulse, un nouveau service pour ses adhérents : un bunker abîmé, une fuite d'arrosage, une branche tombée ? ` +
  `Prenez une photo depuis le parcours, c'est transmis à l'équipe en dix secondes, et vous êtes prévenu dès que c'est réparé.`

const fullName = (a: { first_name: string; last_name: string }) => `${a.first_name} ${a.last_name}`.trim()
const personalLink = (code: string) => `${location.origin}/bienvenue/${code}`

// Adhérents du golf : import d'un fichier CSV (nom, prénom, e-mail), aperçu avant validation,
// gestion des doublons, puis e-mail d'annonce avec un lien personnel pour chaque adhérent.
export function Adherents() {
  const { tenant, role } = useOutletContext<DirectionContext>()
  const [list, setList] = useState<Adherent[] | null>(null)
  const [error, setError] = useState<string>()

  const reload = useCallback(async () => {
    const all: Adherent[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('club_members')
        .select('id, email, first_name, last_name, code, joined_at, invited_at, invite_count, created_at')
        .eq('tenant_id', tenant.id).order('last_name').order('first_name').range(from, from + 999)
      if (error) {
        setError(error.code === '42P01' || error.message.includes('club_members')
          ? 'La base n\'est pas encore à jour : appliquez le script SQL n° 20 (adhérents) dans Supabase.' : error.message)
        setList([])
        return
      }
      all.push(...(data as Adherent[]))
      if (!data || data.length < 1000) break
    }
    setList(all)
  }, [tenant.id])
  useEffect(() => { void reload() }, [reload])

  if (role !== 'direction') return <Navigate to="/direction" replace />

  const joined = list?.filter((a) => a.joined_at).length ?? 0
  const invited = list?.filter((a) => a.invited_at).length ?? 0
  return (
    <div className="dir-page">
      <section className="panel">
        <h2>Adhérents</h2>
        <p className="hint" style={{ margin: 0 }}>
          Importez la liste de vos adhérents, puis envoyez-leur l'annonce de GolfPulse : chacun reçoit un lien personnel
          qui ouvre l'appli sur votre golf, sans mot de passe.
        </p>
      </section>
      {list && list.length > 0 && (
        <div className="tiles-kpi kpis">
          <div className="kpi-tile"><span>Adhérents</span><strong>{list.length}</strong></div>
          <div className="kpi-tile"><span>Annonce reçue</span><strong>{invited}</strong><em>{list.length - invited} à prévenir</em></div>
          <div className="kpi-tile"><span>Accès activé</span><strong>{joined}</strong><em>{list.length ? Math.round((joined / list.length) * 100) : 0} %</em></div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {list && <Importer tenantId={tenant.id} existing={list} onDone={reload} />}
      {list && list.length > 0 && <Announce golf={tenant.name} tenantId={tenant.id} list={list} onSent={reload} />}
      {list && list.length > 0 && <MemberList list={list} golf={tenant.name} onChange={reload} />}
    </div>
  )
}

// ---------- 1. Import du fichier ----------
function Importer({ tenantId, existing, onDone }: { tenantId: string; existing: Adherent[]; onDone: () => Promise<void> }) {
  const [rows, setRows] = useState<PreviewRow[] | null>(null)
  const [file, setFile] = useState('')
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [updateNames, setUpdateNames] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [result, setResult] = useState<string>()
  const [show, setShow] = useState<PreviewStatus | 'all'>('all')

  const read = (content: string, name: string) => {
    setError(undefined); setResult(undefined)
    const { members, error } = toMembers(parseCsv(content))
    if (error) { setError(error); setRows(null); return }
    if (members.length > 5000) { setError('5 000 adhérents au plus par import : coupez le fichier en plusieurs parties.'); return }
    setRows(preview(members, existing))
    setFile(name)
    setShow('all')
  }
  const onFile = async (f: File | undefined) => {
    if (!f) return
    if (f.size > 5 * 1024 * 1024) { setError('Fichier trop lourd (5 Mo au plus).'); return }
    if (/\.xlsx?$/i.test(f.name)) { setError('Ce fichier est au format Excel. Dans Excel : Fichier → Enregistrer sous → « CSV (séparateur : point-virgule) », puis choisissez ce fichier CSV.'); return }
    read(decodeFile(await f.arrayBuffer()), f.name)
  }

  const counts = useMemo(() => {
    const c = { new: 0, update: 0, same: 0, dup: 0, invalid: 0 } as Record<PreviewStatus, number>
    rows?.forEach((r) => c[r.status]++)
    return c
  }, [rows])
  const toSend = rows?.filter((r) => r.status === 'new' || (updateNames && r.status === 'update')) ?? []

  const submit = async () => {
    setBusy(true); setError(undefined)
    let ins = 0, upd = 0
    // Par paquets de 1 000 lignes (fichiers de plusieurs milliers d'adhérents).
    for (let i = 0; i < toSend.length; i += 1000) {
      const chunk = toSend.slice(i, i + 1000).map(({ email, first_name, last_name }) => ({ email, first_name, last_name }))
      const { data, error } = await supabase.rpc('import_club_members', { p_tenant: tenantId, p_rows: chunk, p_update_names: updateNames })
      if (error) { setError(error.message); break }
      const r = (data as { inserted: number; updated: number }[])[0]
      ins += r?.inserted ?? 0; upd += r?.updated ?? 0
    }
    setBusy(false)
    setResult(`${ins} adhérent${ins > 1 ? 's' : ''} ajouté${ins > 1 ? 's' : ''}${upd ? `, ${upd} nom${upd > 1 ? 's' : ''} mis à jour` : ''}.`)
    setRows(null); setFile(''); setText(''); setPaste(false)
    await onDone()
  }

  const shown = (rows ?? []).filter((r) => show === 'all' || r.status === show)
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.line - b.line)

  return (
    <section className="panel">
      <div className="panel-head"><h2>Importer une liste</h2></div>
      {!rows && (
        <>
          <p className="hint">
            Un fichier CSV avec trois colonnes : <strong>nom</strong>, <strong>prénom</strong> et <strong>e-mail</strong> (dans n'importe quel ordre
            si la première ligne porte ces titres). L'export de votre logiciel de gestion ou un tableau Excel enregistré en CSV conviennent.
          </p>
          <div className="row-gap" style={{ margin: '10px 0' }}>
            <label className="btn">
              📄 Choisir un fichier CSV
              <input type="file" accept=".csv,.txt,.tsv,.xls,.xlsx,text/csv,text/plain" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <button type="button" className="link small" onClick={() => setPaste(!paste)}>{paste ? 'Fermer' : 'ou coller depuis un tableur'}</button>
            <button type="button" className="link small" onClick={() => downloadCsv('modele-adherents.csv', [['Nom', 'Prénom', 'E-mail'], ['Dupont', 'Jean', 'jean.dupont@exemple.fr']])}>Télécharger un modèle</button>
          </div>
          {paste && (
            <div className="field">
              <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Nom\tPrénom\tE-mail\nDupont\tJean\tjean.dupont@exemple.fr'} style={{ width: '100%', fontFamily: 'monospace', fontSize: 13 }} />
              <button type="button" className="btn small" disabled={!text.trim()} onClick={() => read(text, 'liste collée')}>Vérifier la liste</button>
            </div>
          )}
        </>
      )}
      {result && <p className="push-ok">✓ {result}</p>}
      {error && <p className="error">{error}</p>}

      {rows && (
        <>
          <p className="small" style={{ marginTop: 0 }}><strong>{file}</strong> · {rows.length} ligne{rows.length > 1 ? 's' : ''} lue{rows.length > 1 ? 's' : ''}. Vérifiez avant d'importer :</p>
          <div className="quick">
            <button type="button" className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>Tout · {rows.length}</button>
            {ORDER.filter((s) => counts[s]).map((s) => (
              <button type="button" key={s} className={show === s ? 'on' : ''} onClick={() => setShow(s)}>{STATUS[s].label} · {counts[s]}</button>
            ))}
          </div>
          <ul className="team import-preview">
            {shown.slice(0, 200).map((r) => (
              <li key={r.line}>
                <span className="grow">
                  <strong>{fullName(r) || <span className="muted">(sans nom)</span>}</strong>
                  <span className="muted small"> · {r.email || '(e-mail vide)'}</span>
                  {r.was && <span className="muted small"> · avant : {r.was}</span>}
                  <span className="muted tiny"> · ligne {r.line}</span>
                </span>
                <span className={`pill ${STATUS[r.status].cls}`} title={STATUS[r.status].hint}>{STATUS[r.status].label}</span>
              </li>
            ))}
          </ul>
          {shown.length > 200 && <p className="hint">… et {shown.length - 200} autres lignes.</p>}
          {(counts.dup > 0 || counts.invalid > 0 || counts.same > 0) && (
            <p className="hint">
              Les doublons, les adresses invalides et les adhérents déjà inscrits ne sont pas importés : personne n'est créé deux fois.
            </p>
          )}
          {counts.update > 0 && (
            <label className="toggle-row small">
              <input type="checkbox" checked={updateNames} onChange={(e) => setUpdateNames(e.target.checked)} />
              {counts.update > 1 ? `Mettre à jour le nom des ${counts.update} adhérents déjà inscrits` : 'Mettre à jour le nom de l\'adhérent déjà inscrit'}
            </label>
          )}
          <div className="row-gap" style={{ marginTop: 10 }}>
            <button className="btn" disabled={busy || !toSend.length} onClick={() => void submit()}>
              {busy ? 'Import…' : counts.new ? `Importer ${counts.new} adhérent${counts.new > 1 ? 's' : ''}` : 'Mettre à jour'}
            </button>
            <button type="button" className="link small" onClick={() => { setRows(null); setFile('') }}>Annuler</button>
          </div>
        </>
      )}
    </section>
  )
}

// ---------- 2. E-mail d'annonce ----------
function Announce({ golf, tenantId, list, onSent }: { golf: string; tenantId: string; list: Adherent[]; onSent: () => Promise<void> }) {
  const [message, setMessage] = useState(() => defaultMessage(golf))
  const [busy, setBusy] = useState<'test' | 'send' | null>(null)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<string>()
  const [notConfigured, setNotConfigured] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const pending = list.filter((a) => !a.invited_at)

  const call = async (test: boolean) => {
    setBusy(test ? 'test' : 'send'); setError(undefined); setDone(undefined); setConfirm(false)
    const custom = message.trim() === defaultMessage(golf) ? '' : message.trim()
    const { data, error } = await supabase.functions.invoke('member-invite', { body: { tenant_id: tenantId, message: custom, test } })
    setBusy(null)
    if (error) {
      let msg = error.message
      try {
        const b = await (error as { context?: Response }).context?.json()
        if (b?.error === 'not_configured') { setNotConfigured(true); return }
        if (b?.error) msg = b.error
      } catch { /* réponse illisible */ }
      setError(/Failed to send|NotFound|404/i.test(msg) ? 'L\'envoi d\'e-mails n\'est pas encore installé sur le serveur (fonction member-invite).' : msg)
      return
    }
    const r = data as { sent: number; remaining: number; test?: boolean }
    if (r.test) { setDone('E-mail d\'essai envoyé sur votre adresse. Vérifiez-le avant l\'envoi à tous.'); return }
    setDone(`${r.sent} e-mail${r.sent > 1 ? 's' : ''} envoyé${r.sent > 1 ? 's' : ''}.` + (r.remaining ? ` Il en reste ${r.remaining} : relancez l'envoi demain (300 e-mails par jour).` : ''))
    await onSent()
  }

  const exportLinks = () => downloadCsv(`adherents-liens-${new Date().toISOString().slice(0, 10)}.csv`,
    [['Nom', 'Prénom', 'E-mail', 'Lien personnel'], ...(pending.length ? pending : list).map((a) => [a.last_name, a.first_name, a.email, personalLink(a.code)])])

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Annoncer GolfPulse</h2>
        <span className={`pill ${pending.length ? 'pill-warn' : 'pill-open'}`}>{pending.length ? `${pending.length} à prévenir` : 'Tous prévenus'}</span>
      </div>
      <p className="hint">Facultatif. Un e-mail au nom du golf, avec un bouton « Activer mon accès » propre à chaque adhérent. Les réponses arrivent sur votre adresse.</p>
      <label className="small" htmlFor="announce-msg"><strong>Votre message</strong> (après « Bonjour Prénom, »)</label>
      <textarea id="announce-msg" rows={5} maxLength={1200} value={message} onChange={(e) => setMessage(e.target.value)} style={{ width: '100%', margin: '6px 0', font: 'inherit', fontSize: 15 }} />
      {message.trim() !== defaultMessage(golf) && <button type="button" className="link small" onClick={() => setMessage(defaultMessage(golf))}>Revenir au texte proposé</button>}
      {notConfigured ? (
        <div className="card plan-banner warn" style={{ marginTop: 10 }}>
          <strong>L'envoi automatique n'est pas encore activé.</strong> Vous pouvez envoyer l'annonce depuis la messagerie du golf :
          téléchargez la liste avec le lien personnel de chaque adhérent et utilisez-la pour un publipostage.
          <div style={{ marginTop: 8 }}><button className="btn small" onClick={exportLinks}>Télécharger les liens personnels</button></div>
        </div>
      ) : (
        <div className="row-gap" style={{ marginTop: 8 }}>
          {confirm ? (
            <span className="confirm">Envoyer à {Math.min(pending.length, 300)} adhérent{pending.length > 1 ? 's' : ''} ?
              <button type="button" className="btn small" onClick={() => void call(false)}>Oui, envoyer</button>
              <button type="button" className="link small" onClick={() => setConfirm(false)}>Non</button>
            </span>
          ) : (
            <button className="btn" disabled={!!busy || !pending.length} onClick={() => setConfirm(true)}>
              {busy === 'send' ? 'Envoi…' : `Envoyer à ${pending.length} adhérent${pending.length > 1 ? 's' : ''}`}
            </button>
          )}
          <button className="btn ghost small" disabled={!!busy} onClick={() => void call(true)}>{busy === 'test' ? 'Envoi…' : 'M\'envoyer un essai'}</button>
          <button type="button" className="link small" onClick={exportLinks}>Exporter les liens</button>
        </div>
      )}
      {done && <p className="push-ok">✓ {done}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  )
}

// ---------- 3. Liste des adhérents ----------
function MemberList({ list, golf, onChange }: { list: Adherent[]; golf: string; onChange: () => Promise<void> }) {
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const [copied, setCopied] = useState<string>()
  const [limit, setLimit] = useState(50)
  const needle = q.trim().toLowerCase()
  const found = needle ? list.filter((a) => `${a.first_name} ${a.last_name} ${a.email}`.toLowerCase().includes(needle)) : list

  const remove = async (id: string) => {
    setConfirm(undefined)
    await supabase.from('club_members').delete().eq('id', id)
    await onChange()
  }
  const copy = async (a: Adherent) => {
    try { await navigator.clipboard.writeText(personalLink(a.code)); setCopied(a.id); setTimeout(() => setCopied(undefined), 1500) } catch { /* rien */ }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Liste · {list.length}</h2>
        <button type="button" className="link small" onClick={() => downloadCsv(`adherents-${golf}.csv`,
          [['Nom', 'Prénom', 'E-mail', 'Annonce envoyée', 'Accès activé'], ...list.map((a) => [a.last_name, a.first_name, a.email, a.invited_at ? fmtDay(a.invited_at) : '', a.joined_at ? fmtDay(a.joined_at) : ''])])}>Exporter</button>
      </div>
      {list.length > 8 && <input className="full" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom ou un e-mail" aria-label="Rechercher un adhérent" style={{ marginBottom: 8 }} />}
      <ul className="team">
        {found.slice(0, limit).map((a) => (
          <li key={a.id}>
            <span className="avatar">{(a.first_name || a.last_name || a.email)[0]?.toUpperCase()}</span>
            <span className="grow">
              <strong>{fullName(a) || a.email}</strong>
              <span className="muted small"> · {a.email}</span>
              <span className="muted tiny" style={{ display: 'block' }}>
                {a.joined_at ? `✓ accès activé le ${fmtDay(a.joined_at)}` : a.invited_at ? `annonce envoyée le ${fmtDay(a.invited_at)}` : 'pas encore prévenu'}
                {' · '}<button type="button" className="link tiny" onClick={() => void copy(a)}>{copied === a.id ? '✓ lien copié' : 'copier son lien'}</button>
              </span>
            </span>
            {a.joined_at ? <span className="pill pill-open">Actif</span> : a.invited_at ? <span className="pill pill-info">Invité</span> : null}
            {confirm === a.id ? (
              <span className="confirm">Retirer ?
                <button type="button" className="link small danger" onClick={() => void remove(a.id)}>Oui</button>
                <button type="button" className="link small" onClick={() => setConfirm(undefined)}>Non</button>
              </span>
            ) : <button type="button" className="icon-x" aria-label={`Retirer ${a.email}`} onClick={() => setConfirm(a.id)}>✕</button>}
          </li>
        ))}
      </ul>
      {found.length > limit && <button type="button" className="link small" onClick={() => setLimit(limit + 200)}>Voir plus ({found.length - limit} autres)</button>}
      {needle && !found.length && <p className="hint">Aucun adhérent ne correspond.</p>}
    </section>
  )
}
