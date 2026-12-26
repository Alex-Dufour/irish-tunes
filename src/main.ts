import './style.css'
import { prompt } from './analyze.ts'
import { applyAnswer, BATCH_SIZE, prepareBatch } from './batch.ts'
import * as db from './db.ts'
import { importFiles } from './library.ts'
import { keyName, MODES, TONICS, tonicName, TYPES, type Mode, type Tonic, type TuneType } from './music.ts'
import { isPlayed, isUsable, proposeSets, replacements, type SetTune } from './sets.ts'
import { localDay, pickDaily, practice, stillToPractice } from './srs.ts'
import type { Status, Tune } from './types.ts'
import { renderScore } from './viewer.ts'

type Tab = 'practice' | 'sets' | 'library' | 'settings'
let tab: Tab = 'practice'
let notice = ''
let importing = ''
let preparing = ''
/** PDF du lot en cours. En mémoire seulement : on peut toujours le refaire. */
let batchPdf: File | null = null

const screen = document.querySelector<HTMLElement>('#screen')!
const sheet = document.querySelector<HTMLDialogElement>('#sheet')!

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`
const frenchDate = (day: string) =>
  new Date(`${day}T12:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const byTitle = (a: Tune, b: Tune) => a.title.localeCompare(b.title, 'fr', { numeric: true })
const STATUS: Record<Status, string> = { regular: 'à répéter régulièrement', ready: 'prêt' }

function keyLabel(t: Tune): string {
  if (t.analysis === 'pending') return '<span class="key warn">à trier</span>'
  if (t.toVerify.length || !t.tonic || !t.mode) return '<span class="key warn">à vérifier</span>'
  return `<span class="key">${keyName({ tonic: t.tonic, mode: t.mode })}</span>`
}
const tuneRow = (t: Tune, action = 'open', data = '') =>
  `<button class="tune" data-action="${action}" data-id="${t.id}" ${data}><b>${esc(t.title)}<small>${t.type ?? 'type inconnu'}${t.status ? `, ${STATUS[t.status]}` : ''}</small></b>${keyLabel(t)}</button>`

const practiceButtons = (t: Tune) => `<p class="soft">Répété ! Ce morceau est :</p><div class="row">
  <button data-action="practice" data-id="${t.id}" data-status="regular">À répéter régulièrement</button>
  <button data-action="practice" data-id="${t.id}" data-status="ready">Prêt</button></div>`

async function practiceScreen(tunes: Tune[]) {
  const today = localDay()
  const daily = pickDaily(tunes, today, await db.getDaily())
  await db.setDaily(daily)
  const todo = stillToPractice(daily, tunes, today)
  const done = tunes.filter((t) => t.lastPracticed === today).sort(byTitle)
  const empty = !tunes.length
    ? '<p>Ta bibliothèque est vide. Importe tes partitions pour commencer.</p><button class="primary" data-tab="library">Aller à la bibliothèque</button>'
    : '<p>Rien à répéter pour le moment. À demain !</p>'
  return `<h1>À répéter</h1><p class="soft">${frenchDate(today)}</p>
    ${todo.map((t) => `<section class="card">${tuneRow(t)}${practiceButtons(t)}</section>`).join('') || empty}
    ${done.length ? `<h2>Répétés aujourd'hui</h2>${done.map((t) => `<p class="soft"><b>${esc(t.title)}</b> revient ${frenchDate(t.due!)}</p>`).join('')}` : ''}`
}

/** Session enregistrée, avec ses morceaux relus en base. */
async function loadSession(tunes: Tune[]) {
  const session = await db.getSession()
  const find = (id: string) => tunes.find((t) => t.id === id)
  const played = session.played.map(find).filter((t): t is Tune => !!t)
  const sets = session.sets.map((ids) => ids.map(find).filter((t): t is SetTune => !!t && isUsable(t)))
    .filter((s) => s.length === 3)
  return { session, played, sets }
}
const saveSets = (session: db.Session, sets: Tune[][]) =>
  db.setSession({ ...session, sets: sets.map((s) => s.map((t) => t.id)) })

async function newSets(filter?: TuneType | null) {
  const tunes = await db.allTunes()
  const { session, played } = await loadSession(tunes)
  if (filter !== undefined) session.filter = filter
  await saveSets(session, proposeSets(tunes, played, session.filter))
}

async function setsScreen(tunes: Tune[]) {
  const { session, played, sets } = await loadSession(tunes)
  const types = [...new Set(tunes.filter(isUsable).map((t) => t.type))].sort()
  const excluded = tunes.filter((t) => !isUsable(t)).length
  const slot = (set: SetTune[], s: number, i: number) => {
    const t = set[i]
    const gone = isPlayed(t, played)
    const options = gone ? replacements(set, i, tunes, played) : []
    return `<div class="slot ${gone ? 'played' : ''}">${tuneRow(t)}
      <button data-action="played" data-id="${t.id}" aria-pressed="${gone}">${gone ? 'Annuler' : 'Déjà joué'}</button></div>
      ${gone ? `<div class="options"><p class="soft">${options.length ? 'Remplacer par :' : 'Aucun remplaçant compatible dans ta bibliothèque.'}</p>
        ${options.slice(0, 8).map((o) => tuneRow(o, 'replace', `data-set="${s}" data-index="${i}"`)).join('')}</div>` : ''}`
  }
  return `<h1>Sets</h1>
    <p class="soft">${played.length ? `${plural(played.length, 'morceau déjà joué', 'morceaux déjà joués')} dans cette session.` : 'Trois morceaux qui s’enchaînent bien.'}</p>
    <label>Type<select data-action="filter"><option value="">Tous</option>${types.map((t) => `<option ${t === session.filter ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="row"><button class="primary" data-action="propose">Proposer des sets</button>
    <button data-action="new-session" ${played.length ? '' : 'disabled'}>Nouvelle session</button></div>
    ${sets.map((set, s) => `<section class="card" aria-label="Set ${s + 1}"><p class="soft">${set[0].type}</p>${set.map((_, i) => slot(set, s, i)).join('')}</section>`).join('')
      || '<p>Aucun set pour le moment. Il faut au moins 3 morceaux du même type, triés et de tonalités compatibles.</p>'}
    ${excluded ? `<p class="soft">${plural(excluded, 'morceau', 'morceaux')} à trier ou à vérifier, donc hors des sets.</p>` : ''}`
}

function sortCard(pending: number, batch: db.Batch | null) {
  if (preparing) return `<section class="card"><h2>Trier avec Claude</h2><p id="preparing">${esc(preparing)}</p></section>`
  if (!pending) return ''
  const rounds = Math.ceil(pending / BATCH_SIZE)
  const steps = batch && `<ol>
    <li><p>Copie la consigne.</p><button data-action="copy-prompt" data-code="${batch.code}" data-count="${batch.ids.length}">Copier la consigne</button></li>
    <li><p>Envoie le PDF à l'app Claude, colle la consigne dans le message, puis envoie.</p>
      ${batchPdf ? '<button data-action="send-pdf">Envoyer le PDF à Claude</button>' : '<button data-action="prepare">Refaire le PDF</button>'}</li>
    <li><p>Quand Claude a fini, copie son bloc de réponse et reviens ici.</p><button class="primary" data-action="paste">Coller la réponse</button>
      <form data-form="answer"><label>Ou colle-la dans ce champ<textarea name="answer" rows="3" required></textarea></label><button>Enregistrer la réponse</button></form></li></ol>`
  return `<section class="card"><h2>Trier avec Claude</h2>
    <p class="soft">${plural(pending, 'morceau', 'morceaux')} à trier, en ${plural(rounds, 'envoi')}. Tu peux t'arrêter entre deux envois.</p>
    ${steps || `<button class="primary" data-action="prepare">Préparer ${rounds > 1 ? 'le prochain envoi' : "l'envoi"}</button>`}</section>`
}

function libraryScreen(tunes: Tune[], batch: db.Batch | null) {
  const pending = tunes.filter((t) => t.analysis === 'pending').length
  const verify = tunes.filter((t) => t.toVerify.length).sort(byTitle)
  const rest = tunes.filter((t) => !t.toVerify.length).sort(byTitle)
  return `<h1>Bibliothèque</h1><p class="soft">${plural(tunes.length, 'morceau', 'morceaux')}</p>
    <div class="row"><span class="button primary">Importer le dossier<input type="file" data-import webkitdirectory multiple aria-label="Importer le dossier" ${importing ? 'disabled' : ''}></span>
    <span class="button">Choisir des fichiers<input type="file" data-import multiple accept=".pdf,.jpg,.jpeg,.png" aria-label="Choisir des fichiers" ${importing ? 'disabled' : ''}></span></div>
    <p class="soft" role="status">${esc(importing || notice)}</p>
    ${importing ? '' : sortCard(pending, batch)}
    ${verify.length ? `<h2 class="warn">À vérifier</h2><div class="list">${verify.map((t) => tuneRow(t)).join('')}</div>` : ''}
    ${rest.length ? `<h2>Morceaux</h2><div class="list">${rest.map((t) => tuneRow(t)).join('')}</div>` : ''}`
}

function settingsScreen() {
  return `<h1>Réglages</h1>
    <h2>Sauvegarde</h2>
    <p class="soft">Contient tes morceaux, leurs tonalités et ta progression. Les partitions n'y sont pas. Pour tout retrouver : restaure la sauvegarde, puis réimporte ton dossier. Rien ne sera à retrier.</p>
    <div class="row"><button data-action="export">Exporter</button>
    <span class="button">Restaurer<input type="file" data-restore accept=".json,application/json" aria-label="Restaurer"></span></div>
    <p role="status">${esc(notice)}</p>`
}

let renders = 0
async function render() {
  const current = ++renders
  const tunes = await db.allTunes()
  const html = tab === 'practice' ? await practiceScreen(tunes) : tab === 'sets' ? await setsScreen(tunes)
    : tab === 'library' ? libraryScreen(tunes, await db.getBatch()) : settingsScreen()
  if (current !== renders) return // un affichage plus récent est en route
  screen.innerHTML = html
  for (const b of document.querySelectorAll<HTMLElement>('nav button'))
    b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')
}

const options = (values: readonly string[], selected: string | null, label = (v: string) => v) =>
  `<option value="">?</option>${values.map((v) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${label(v)}</option>`).join('')}`

async function openTune(id: string) {
  const t = await db.getTune(id)
  if (!t) return
  const flag = (f: Tune['toVerify'][number]) => (t.toVerify.includes(f) ? ' <span class="warn">à vérifier</span>' : '')
  sheet.innerHTML = `<header><b>${esc(t.title)}</b><button data-action="close">Fermer</button></header>
    <div id="score"><p>Ouverture de la partition…</p></div>
    <div class="pad">${practiceButtons(t)}
      ${t.due ? `<p class="soft">Prochaine répétition : ${frenchDate(t.due)}</p>` : ''}
      <form data-form="tune" data-id="${t.id}">
        <label>Titre${flag('title')}<input name="title" value="${esc(t.title)}" required></label>
        <label>Type${flag('type')}<select name="type">${options(TYPES, t.type)}</select></label>
        <div class="row"><label>Tonique${flag('key')}<select name="tonic">${options(TONICS, t.tonic, (v) => tonicName(v as Tonic))}</select></label>
        <label>Mode${flag('key')}<select name="mode">${options(MODES, t.mode)}</select></label></div>
        <button class="primary">${t.toVerify.length ? 'Confirmer' : 'Enregistrer'}</button>
      </form></div>`
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  const score = sheet.querySelector<HTMLElement>('#score')!
  const data = await db.getFile(id)
  try {
    if (!data) throw new Error('Partition absente : réimporte ton dossier.')
    score.replaceChildren(...await renderScore(t.fileName, data, score.clientWidth))
  } catch (e) {
    score.innerHTML = `<p>${esc(data ? 'Impossible d’afficher ce fichier.' : (e as Error).message)}</p>`
    console.error(e)
  }
}

async function prepare() {
  const show = (text: string) => {
    preparing = text
    document.querySelector('#preparing')?.replaceChildren(text)
  }
  show('Préparation du PDF…')
  await render()
  try {
    const { file, unreadable } = await prepareBatch((n, total) => show(`Préparation du PDF : partition ${n} sur ${total}…`))
    batchPdf = file
    notice = unreadable.length ? `À remplir à la main, car illisibles : ${unreadable.join(', ')}.` : ''
    if (!file && !unreadable.length) notice = 'Partitions absentes : réimporte ton dossier.'
  } catch (e) {
    notice = 'Le PDF n’a pas pu être préparé. Réessaie.'
    console.error(e)
  } finally { preparing = '' }
}

async function saveAnswer(text: string) {
  try {
    const { sorted, left, verify } = await applyAnswer(text)
    batchPdf = null
    notice = [
      plural(sorted, 'morceau trié', 'morceaux triés'),
      verify && `${verify} à vérifier`,
      left && `${left} sans réponse, à renvoyer`,
    ].filter(Boolean).join(', ') + '.'
  } catch (e) { notice = (e as Error).message }
}

/** Ouvre la feuille de partage de l'iPhone ou, à défaut, télécharge le fichier. */
async function share(file: File) {
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') throw e })
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

document.addEventListener('click', async (event) => {
  const el = (event.target as Element).closest<HTMLElement>('[data-action],[data-tab]')
  if (!el || el instanceof HTMLSelectElement) return
  const { action, id = '' } = el.dataset
  if (el.dataset.tab) {
    tab = el.dataset.tab as Tab
    notice = ''
    await render()
    return scrollTo(0, 0)
  }
  if (action === 'open') return openTune(id)
  if (action === 'close') return sheet.close()
  if (action === 'export')
    return share(new File([await db.exportBackup()], `mes-tunes-${localDay()}.json`, { type: 'application/json' }))
  if (action === 'send-pdf') return share(batchPdf!)
  if (action === 'prepare') await prepare()
  if (action === 'copy-prompt') {
    // Sans attente avant la copie : Safari l'exige dans le geste de l'utilisateur.
    await navigator.clipboard.writeText(prompt(el.dataset.code!, Number(el.dataset.count)))
    el.textContent = 'Consigne copiée'
    return
  }
  if (action === 'paste') {
    const text = await navigator.clipboard.readText().catch(() => null)
    if (text === null) notice = 'Collage refusé par l’iPhone. Colle la réponse dans le champ prévu.'
    else await saveAnswer(text)
    await render()
    return scrollTo(0, 0)
  }
  if (action === 'practice') {
    const t = await db.getTune(id)
    if (t) await db.putTune(practice(t, el.dataset.status as Status, localDay()))
    if (sheet.open) sheet.close()
  }
  if (action === 'propose') await newSets()
  if (action === 'new-session') {
    if (!confirm('Commencer une nouvelle session ? Les morceaux déjà joués pourront être proposés à nouveau.')) return
    await db.setSession({ ...(await db.getSession()), played: [] })
    await newSets()
  }
  if (action === 'played') {
    const s = await db.getSession()
    // Annuler retire aussi une autre version du même morceau, signalée ailleurs.
    const tunes = await db.allTunes()
    const target = tunes.find((t) => t.id === id)!
    const wasPlayed = isPlayed(target, tunes.filter((t) => s.played.includes(t.id)))
    const played = wasPlayed
      ? s.played.filter((p) => !tunes.some((t) => t.id === p && isPlayed(t, [target])))
      : [...s.played, id]
    await db.setSession({ ...s, played })
  }
  if (action === 'replace') {
    const s = await db.getSession()
    const { sets } = await loadSession(await db.allTunes())
    const ids = sets.map((set) => set.map((t) => t.id))
    ids[Number(el.dataset.set)][Number(el.dataset.index)] = id
    await db.setSession({ ...s, sets: ids })
  }
  await render()
})

document.addEventListener('change', async (event) => {
  const el = event.target as HTMLInputElement | HTMLSelectElement
  if (el.dataset.action === 'filter') {
    await newSets((el.value || null) as TuneType | null)
    return render()
  }
  if (!(el instanceof HTMLInputElement) || !el.files?.length) return
  const files = [...el.files]
  if ('restore' in el.dataset) {
    try {
      const n = await db.importBackup(await files[0].text())
      notice = `${plural(n, 'morceau restauré', 'morceaux restaurés')}. Réimporte ton dossier pour retrouver les partitions.`
    } catch (e) { notice = e instanceof SyntaxError ? 'Fichier illisible.' : (e as Error).message }
    return render()
  }
  if (!('import' in el.dataset)) return
  // Demande à Safari de ne pas effacer les données quand l'espace manque.
  void navigator.storage?.persist?.()
  importing = `Import de ${plural(files.length, 'fichier')}…`
  await render()
  const status = () => screen.querySelector('[role=status]')
  const r = await importFiles(files, (n) => {
    importing = `Import : ${n + 1} sur ${files.length}…`
    if (tab === 'library') status()?.replaceChildren(importing)
  }).finally(() => { importing = '' })
  notice = [
    plural(r.added, 'nouveau morceau', 'nouveaux morceaux'),
    r.known && `${r.known} déjà dans ta bibliothèque`,
    r.ignored && plural(r.ignored, 'fichier ignoré', 'fichiers ignorés'),
    r.failed.length && `illisibles : ${r.failed.join(', ')}`,
  ].filter(Boolean).join(', ') + '.'
  await render()
})

document.addEventListener('submit', async (event) => {
  event.preventDefault()
  const form = event.target as HTMLFormElement
  const data = new FormData(form)
  const get = (name: string) => String(data.get(name) ?? '').trim()
  if (form.dataset.form === 'answer') {
    await saveAnswer(get('answer'))
    scrollTo(0, 0)
  } else {
    const t = (await db.getTune(form.dataset.id!))!
    const next: Tune = {
      ...t, title: get('title'), type: (get('type') || null) as TuneType | null,
      tonic: (get('tonic') || null) as Tonic | null, mode: (get('mode') || null) as Mode | null,
    }
    const complete = next.type && next.tonic && next.mode
    // Un champ laissé vide reste à vérifier, sauf si Claude ne l'a pas encore trié.
    next.toVerify = complete || t.analysis === 'pending' ? [] : [...(next.type ? [] : ['type' as const]), ...(next.tonic && next.mode ? [] : ['key' as const])]
    if (complete) next.analysis = 'done'
    await db.putTune(next)
    sheet.close()
  }
  await render()
})

// L'application peut rester ouverte d'un jour à l'autre.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && tab === 'practice') void render()
})

void render()
