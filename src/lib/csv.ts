// Lecture des listes d'adhérents : fichier CSV (Excel, logiciel du club…) ou copier-coller depuis un tableur.

export type MemberRow = { line: number; email: string; first_name: string; last_name: string }

/** Texte d'un fichier : UTF-8, sinon Windows-1252 (CSV enregistré par Excel en français). */
export function decodeFile(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

/** Séparateur le plus probable de la première ligne : point-virgule, virgule ou tabulation. */
function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? ''
  let best = ';', max = -1
  for (const d of ['\t', ';', ',']) {
    let n = 0, quoted = false
    for (const c of first) {
      if (c === '"') quoted = !quoted
      else if (c === d && !quoted) n++
    }
    if (n > max) { max = n; best = d }
  }
  return best
}

/** Découpe un CSV en lignes et cellules (guillemets, "" et retours à la ligne entre guillemets gérés). */
export function parseCsv(text: string): string[][] {
  const d = detectDelimiter(text)
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell.trim() === '') { cell = ''; quoted = true }
    else if (c === d) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const EMAIL_HEAD = ['email', 'mail', 'courriel', 'adressemail', 'adresseemail', 'adressecourriel', 'emailaddress', 'mel']
const FIRST_HEAD = ['prenom', 'firstname', 'prenoms', 'givenname']
const LAST_HEAD = ['nom', 'nomdefamille', 'lastname', 'name', 'surname', 'familyname', 'nomdusage']
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/**
 * Lignes d'adhérents d'un tableau. Avec une ligne d'en-tête (Nom, Prénom, E-mail… dans n'importe quel ordre),
 * on suit les en-têtes ; sans en-tête, la colonne qui contient des « @ » est l'e-mail, puis nom et prénom dans cet ordre.
 */
export function toMembers(rows: string[][]): { members: MemberRow[]; headers: boolean; error?: string } {
  if (!rows.length) return { members: [], headers: false, error: 'Le fichier est vide.' }
  const head = rows[0].map(norm)
  let email = head.findIndex((h) => EMAIL_HEAD.includes(h))
  let first = head.findIndex((h) => FIRST_HEAD.includes(h))
  let last = head.findIndex((h) => LAST_HEAD.includes(h))
  const headers = email >= 0 || (first >= 0 && last >= 0)
  const body = headers ? rows.slice(1) : rows
  if (email < 0) {
    // Colonne où l'on trouve le plus d'adresses e-mail.
    const width = Math.max(...body.slice(0, 50).map((r) => r.length))
    let max = 0
    for (let c = 0; c < width; c++) {
      const n = body.slice(0, 50).filter((r) => r[c]?.includes('@')).length
      if (n > max) { max = n; email = c }
    }
    if (email < 0) return { members: [], headers, error: 'Aucune colonne d\'adresses e-mail trouvée.' }
  }
  if (!headers || (first < 0 && last < 0)) {
    const others = [...Array(Math.max(...rows.map((r) => r.length))).keys()].filter((c) => c !== email)
    last = others[0] ?? -1
    first = others[1] ?? -1
  }
  const offset = headers ? 2 : 1
  return {
    headers,
    members: body.map((r, i) => ({
      line: i + offset,
      email: (r[email] ?? '').replace(/^mailto:/i, '').trim().toLowerCase(),
      first_name: first >= 0 ? (r[first] ?? '').replace(/\s+/g, ' ').trim() : '',
      last_name: last >= 0 ? (r[last] ?? '').replace(/\s+/g, ' ').trim() : '',
    })),
  }
}

export type Existing = { email: string; first_name: string; last_name: string }
export type PreviewStatus = 'new' | 'update' | 'same' | 'dup' | 'invalid'
export type PreviewRow = MemberRow & { status: PreviewStatus; was?: string }

/** Statut de chaque ligne avant import : nouvel adhérent, déjà présent (nom à mettre à jour ou identique), doublon, invalide. */
export function preview(members: MemberRow[], existing: Existing[]): PreviewRow[] {
  const known = new Map(existing.map((e) => [e.email.toLowerCase(), e]))
  const seen = new Set<string>()
  return members.map((m) => {
    if (!EMAIL_RE.test(m.email) || m.email.length > 200) return { ...m, status: 'invalid' }
    if (seen.has(m.email)) return { ...m, status: 'dup' }
    seen.add(m.email)
    const e = known.get(m.email)
    if (!e) return { ...m, status: 'new' }
    const changed = (m.first_name && m.first_name !== e.first_name) || (m.last_name && m.last_name !== e.last_name)
    return changed ? { ...m, status: 'update', was: `${e.first_name} ${e.last_name}`.trim() || '(sans nom)' } : { ...m, status: 'same' }
  })
}

/** Fichier CSV téléchargé (point-virgule + BOM : s'ouvre correctement dans Excel). */
export function downloadCsv(name: string, rows: string[][]) {
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
