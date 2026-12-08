// The editor page. Design draft: ui_html/editor.html (kept for reference).
// Everything the page shows about the binding packages comes from the host, which generated it from
// the WIT files: ../api/docs.json (docs panel) and ../api/bindings.d.ts (completion, hover, checks).
import './style.css'
import { libraryDocs } from './libdocs.js'
import { createInputs } from './inputs.js'
import { createShapes } from './shapes.js'
import { createAgent } from './agent.js'

// The page lives at <app>/ui/, the API beside it at <app>/api/.
const api = (path) => '../api/' + path
// AXIS OS blocks a client that asks for the same URL too often (System.PreventDoSAttack counts the whole
// URL), so calls that repeat (run, stop) carry a changing query.
const fresh = (path) => api(path) + '?n=' + Date.now().toString(36)

let DOCS = [], DTS = '', INFO = null, hostDown = false
try {
  const get = (path) => fetch(fresh(path), { cache: 'no-store' }).then((r) => (r.ok ? r : Promise.reject(new Error(path + ': ' + r.status))))
  const [docs, dts, info] = await Promise.all([get('docs.json').then((r) => r.json()), get('bindings.d.ts').then((r) => r.text()), get('info').then((r) => r.json())])
  DOCS = docs.packages
  DTS = dts
  INFO = info
} catch (e) {
  hostDown = true
}
// Packages whose native library this device does not have.
const MISSING = INFO ? INFO.packages.filter((p) => !p.available) : []
const LIMITS = (INFO && INFO.limits) || { memoryBytes: 32 * 1024 * 1024 }

const $ = (id) => document.getElementById(id)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const rich = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>')
const icon = (d, size) => '<svg aria-hidden="true" width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24"><path fill="currentColor" d="' + d + '"/></svg>'
const I = {
  play: 'M8,5.14V19.14L19,12.14L8,5.14Z', stop: 'M18,18H6V6H18V18Z',
  right: 'M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z', left: 'M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z',
  search: 'M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z',
  open: 'M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z',
  insert: 'M2 12H4V17H20V12H22V17C22 18.11 21.11 19 20 19H4C2.9 19 2 18.11 2 17V12M12 15L17.55 9.54L16.13 8.13L13 11.25V2H11V11.25L7.88 8.13L6.46 9.55L12 15Z',
  spin: 'M12,4V2A10,10 0 0,0 2,12H4A8,8 0 0,1 12,4Z',
  plus: 'M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z',
  upload: 'M9,16V10H5L12,3L19,10H15V16H9M5,20V18H19V20H5Z',
  pencil: 'M14.06,9L15,9.94L5.92,19H5V18.08L14.06,9M17.66,3C17.41,3 17.15,3.1 16.96,3.29L15.13,5.12L18.88,8.87L20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18.17,3.09 17.92,3 17.66,3M14.06,6.19L3,17.25V21H6.75L17.81,9.94L14.06,6.19Z',
  trash: 'M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M7,6H17V19H7V6M9,8V17H11V8H9M13,8V17H15V8H13Z',
  check: 'M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z',
  download: 'M5,20H19V18H5M19,9H15V3H9V9H5L12,16L19,9Z',

  playCircle: 'M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M10,16.5L16,12L10,7.5V16.5Z',
  folder: 'M10,4H4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V8C22,6.89 21.1,6 20,6H12L10,4Z',
}
const store = {
  get(k) { try { return localStorage.getItem(k) } catch (e) { return null } },
  set(k, v) { try { localStorage.setItem(k, v) } catch (e) { /* private window: nothing is kept */ } },
}
// The docs of the shipped libraries, in the shape of a package of docs.json. Filled when they are loaded.
let LIBS = []
const allDocs = () => DOCS.concat(LIBS)
const fnById = (id) => allDocs().flatMap((p) => p.functions).find((f) => f.id === id)
const pkgOf = (f) => allDocs().find((p) => p.functions.includes(f))

// ---- Files: kept on the camera (api/files). The open file is saved a moment after every change. ----
let editor = null
const plain = $('plain')
let FILES = [] // [{ path, size, modified }], sorted by path
let EXAMPLES = [] // [{ package, name, text }]
let STD = [] // the shipped libraries: [{ path: 'std/<name>.js', text }], read-only
const isStd = (path) => !!path && path.startsWith('std/')
let current = null // path of the open file
const texts = new Map() // path -> text as loaded or edited (text files only)
const dirty = new Set() // paths with changes that are not saved yet
let naming = null // the name field that is open: { path } to rename, { path: null } for a new file
const isScript = (path) => /\.m?js$/.test(path)
const isImage = (path) => /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(path)
const isText = (path) => /\.(m?js|json|txt|md|csv|tsv|html?|css|xml|ya?ml|ini|conf|log)$/i.test(path)
const fileUrl = (path) => api('files/' + path.split('/').map(encodeURIComponent).join('/')) + '?n=' + Date.now().toString(36)
const getCode = () => (editor && editor.getModel() ? editor.getValue() : plain.value)
// A sentence at the bottom left of the editor when something with the files went wrong.
function fileProblem(text) {
  $('notice').querySelector('span').textContent = text || ''
  $('notice').hidden = !text
}
async function answerOf(r) {
  if (r.ok) return ''
  const body = await r.json().catch(() => ({}))
  return body.error || 'The camera answered ' + r.status
}
// A request that changes something: '' when it worked, otherwise a sentence saying why not.
async function ask(url, options) {
  try {
    return await answerOf(await fetch(url, options))
  } catch (e) {
    return 'the camera does not answer'
  }
}
async function loadFiles() {
  try {
    const r = await fetch(fresh('files'), { cache: 'no-store' })
    if (!r.ok) throw new Error(await answerOf(r))
    FILES = (await r.json()).files
  } catch (e) {
    fileProblem('The list of files could not be read from the camera. Reload the page.')
  }
}
async function loadText(path) {
  if (!texts.has(path)) {
    const r = await fetch(fileUrl(path), { cache: 'no-store' })
    // An error answer must never become the text of the file: it would be saved over it.
    if (!r.ok) throw new Error(await answerOf(r))
    texts.set(path, await r.text())
  }
  return texts.get(path)
}
function modelOf(path) {
  const monaco = window.monaco
  const uri = monaco.Uri.file('/' + path)
  return monaco.editor.getModel(uri) || monaco.editor.createModel(texts.get(path) || '', isScript(path) ? 'javascript' : 'plaintext', uri)
}
function dropModel(path) {
  const model = window.monaco && window.monaco.editor.getModel(window.monaco.Uri.file('/' + path))
  if (model) model.dispose()
}
let saveTimer = 0
function touched(path, text) {
  if (isStd(path)) return
  texts.set(path, text)
  if (!dirty.has(path)) { dirty.add(path); renderFiles() }
  if (path === current) { clearTimeout(inputsTimer); inputsTimer = setTimeout(syncInputs, 400) }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveAll, 1500)
}
let saving = Promise.resolve(true)
function saveAll() {
  saving = saving.then(saveNow, saveNow)
  return saving
}
async function saveNow() {
  clearTimeout(saveTimer)
  let problem = ''
  // A text that changed while it was on its way is sent again, so what is saved is what is shown.
  for (let round = 0; round < 5 && dirty.size && !problem; round++) {
    for (const path of [...dirty]) {
      const text = texts.get(path)
      problem = await ask(fileUrl(path), { method: 'PUT', body: text })
      if (!problem && texts.get(path) === text) dirty.delete(path)
      if (problem) { problem = 'Could not save ' + path + ': ' + problem; break }
      // A script that is running keeps the text it started with.
      if (run && run.id && !run.stale && isScript(path)) { run.stale = true; showRunBtn() }
    }
  }
  if (!problem && dirty.size) saveTimer = setTimeout(saveAll, 1500)
  fileProblem(problem)
  renderFiles()
  return !problem
}
// Ctrl+S saves at once wherever the focus is, instead of the browser offering to save the page.
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveAll() }
})
// The last changes go out when the page is left. A request that outlives the page may carry 64 KB at most.
window.addEventListener('pagehide', () => { for (const path of dirty) fetch(fileUrl(path), { method: 'PUT', body: texts.get(path), keepalive: (texts.get(path) || '').length < 60000 }) })
async function openFile(path) {
  const before = current
  if (!FILES.some((f) => f.path === path) && !STD.some((f) => f.path === path)) path = (FILES.find((f) => isScript(f.path)) || FILES[0] || {}).path || null
  current = path
  store.set('microservices.file', path || '')
  naming = null
  const shown = path && isText(path)
  if (shown) {
    // A script may have written the file since it was read: without changes of ours, read it again.
    if (!isStd(path) && !dirty.has(path) && texts.has(path) && path !== before) {
      const kept = texts.get(path)
      texts.delete(path)
      try {
        const fresh = await loadText(path)
        const model = window.monaco && window.monaco.editor.getModel(window.monaco.Uri.file('/' + path))
        if (model && fresh !== kept && model.getValue() !== fresh) { model.setValue(fresh); dirty.delete(path) }
      } catch (e) {
        texts.set(path, kept)
      }
      if (current !== path) return
    }
    try {
      await loadText(path)
    } catch (e) {
      if (current === path) {
        const back = before !== path && (FILES.some((f) => f.path === before) || STD.some((f) => f.path === before)) ? before : null
        if (back) await openFile(back)
        else { current = null; if (editor) editor.setModel(null); plain.value = ''; $('noview').hidden = false; $('noview').textContent = 'No file is open'; $('fileName').textContent = ''; renderFiles(); showRunBtn() }
      }
      fileProblem('Could not read ' + path + ': ' + e.message)
      return
    }
    if (current !== path) return
    if (editor) { editor.setModel(modelOf(path)); editor.updateOptions({ readOnly: isStd(path) }) }
    else plain.value = texts.get(path)
  } else if (editor) editor.setModel(null)
  else plain.value = ''
  // Without the code editor the plain text field stands in, and it must not be typable under a picture.
  if (!editor && $('code').hidden) plain.hidden = !shown
  $('noview').hidden = shown
  // A picture is shown as it is; anything else that is not text can only be downloaded.
  if (path && !shown && isImage(path)) {
    $('noview').textContent = 'Loading…'
    const kinds = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' }
    fetch(fileUrl(path), { cache: 'no-store' }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((bytes) => {
      if (current !== path) return
      const img = document.createElement('img')
      img.alt = ''
      img.src = URL.createObjectURL(new Blob([bytes], { type: kinds[path.split('.').pop().toLowerCase()] }))
      img.onload = () => URL.revokeObjectURL(img.src)
      $('noview').replaceChildren(img)
    }).catch(() => { if (current === path) $('noview').textContent = 'The picture could not be read from the camera' })
  }
  else $('noview').textContent = path ? 'This file cannot be shown here. Download it to open it.' : 'No file. Make one with "New file".'
  $('fileName').textContent = path || ''
  renderFiles()
  showRunBtn()
  syncInputs()
  if (editor && shown) editor.focus()
}
// A name as typed: folders with "/", ".js" when no ending was given.
function cleanName(name) {
  name = name.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
  if (name && !/\.[A-Za-z0-9]+$/.test(name)) name += '.js'
  return name
}
async function createFile(name, text) {
  name = cleanName(name)
  if (!name) return
  // A script may have made a file of this name since the list was read.
  await loadFiles()
  if (!FILES.some((f) => f.path === name)) {
    const problem = await ask(fileUrl(name), { method: 'PUT', body: text || '' })
    if (problem) {
      if (text === undefined) { naming = { path: null, typed: name }; renderFiles() }
      return fileProblem(problem)
    }
    texts.set(name, text || '')
    await loadFiles()
    if (window.monaco && isScript(name)) modelOf(name)
  }
  fileProblem('')
  await openFile(name)
}
async function renameFile(from, to) {
  to = cleanName(to)
  if (!to || to === from) { naming = null; return renderFiles() }
  // With unsaved text the camera would keep the old content under the new name.
  if (!(await saveAll())) return
  const problem = await ask(fileUrl(from) + '&to=' + encodeURIComponent(to), { method: 'POST' })
  if (problem) { naming = { path: from, typed: to }; renderFiles(); return fileProblem(problem) }
  if (texts.has(from)) { texts.set(to, texts.get(from)); texts.delete(from) }
  if (dirty.delete(from)) dirty.add(to)
  dropModel(from)
  await loadFiles()
  if (window.monaco && isScript(to) && texts.has(to)) modelOf(to)
  fileProblem('')
  await openFile(current === from ? to : current)
}
async function deleteFile(path) {
  const unsaved = dirty.delete(path)
  await saving.catch(() => {})
  const problem = await ask(fileUrl(path), { method: 'DELETE' })
  if (problem) {
    if (unsaved) { dirty.add(path); renderFiles() }
    return fileProblem(problem)
  }
  texts.delete(path)
  dirty.delete(path)
  dropModel(path)
  await loadFiles()
  fileProblem('')
  await openFile(current === path ? null : current)
}
async function downloadFile(path) {
  await saveAll()
  try {
    const r = await fetch(fileUrl(path), { cache: 'no-store' })
    if (!r.ok) return fileProblem('Could not download ' + path + ': ' + (await answerOf(r)))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await r.blob())
    link.download = path.split('/').pop()
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
  } catch (e) {
    fileProblem('Could not download ' + path + ': the camera does not answer')
  }
}
let uploadFolder = '' // where the next upload goes: '' is the root
async function uploadFiles(picked) {
  let problem = ''
  // The files keep their names and go into the chosen folder.
  const list = picked.map((file) => ({ name: (uploadFolder ? uploadFolder + '/' : '') + file.name, body: file }))
  for (const file of list) {
    if (LIMITS.fileBytes && file.body.size > LIMITS.fileBytes) { problem = 'Could not upload ' + file.name + ': a file may have ' + Math.round(LIMITS.fileBytes / 1048576) + ' MB at most'; break }
    problem = await ask(fileUrl(file.name), { method: 'PUT', body: file.body })
    if (problem) { problem = 'Could not upload ' + file.name + ': ' + problem; break }
    // An upload replaces what the editor knew of a file with this name.
    texts.delete(file.name)
    dirty.delete(file.name)
    if (isText(file.name)) {
      await loadText(file.name).catch(() => {})
      const model = window.monaco && window.monaco.editor.getModel(window.monaco.Uri.file('/' + file.name))
      if (model && texts.has(file.name)) model.setValue(texts.get(file.name))
    }
  }
  await loadFiles()
  fileProblem(problem)
  if (window.monaco) for (const f of FILES) if (isScript(f.path) && texts.has(f.path)) modelOf(f.path)
  if (!problem && list.length) await openFile(list[list.length - 1].name)
  else renderFiles()
}
// An example becomes a file of your own, so it can be changed and run at once.
async function addExample(ex) {
  const same = FILES.find((f) => f.path === ex.name)
  if (same && (await loadText(ex.name).catch(() => null)) === ex.text) return openFile(ex.name)
  let name = ex.name
  for (let n = 2; FILES.some((f) => f.path === name); n++) name = ex.name.replace(/(\.\w+)$/, '-' + n + '$1')
  await createFile(name, ex.text)
}
// ---- Background scripts: files that run on the camera without the editor ----
let BG = { max: 10, scripts: [] } // [{ file, autostart, state: running | waiting | stopped, run, failures, retryIn, note }]
let watching = null // the background run whose output the pane shows: { file, id, source }
async function loadBackground() {
  try {
    const r = await fetch(fresh('background'), { cache: 'no-store' })
    if (!r.ok) return
    const next = await r.json()
    const same = JSON.stringify(next) === JSON.stringify(BG)
    BG = next
    if (same) return
    // A watched script that was started again has a new run: follow it.
    const w = watching && BG.scripts.find((x) => x.file === watching.file)
    if (w && w.run && w.run !== watching.id) watch(w.file, true)
    if (!naming) renderFiles()
    syncInputs()
  } catch (e) { /* the next round tries again */ }
}
setInterval(() => { if (!document.hidden) loadBackground() }, 4000)
async function background(file, action) {
  const url = api('background/' + file.split('/').map(encodeURIComponent).join('/')) + '?action=' + action + '&n=' + Date.now().toString(36)
  if (action === 'start' && !(await saveAll())) return
  fileProblem(await ask(url, { method: 'POST' }))
  // The camera starts it within a second.
  await loadBackground()
  if (action === 'start') setTimeout(loadBackground, 1200)
}
function bgText(x) {
  if (x.state === 'running') return 'Running'
  if (x.state === 'starting') return 'Starting'
  if (x.state === 'waiting') return (x.note || 'It failed') + '. Next start in ' + (x.retryIn || 0) + ' s'
  return x.note || 'Stopped'
}
// Shows the output of a background script in the output pane, live. `keep` leaves the lines that are there.
function watch(file, keep) {
  const x = BG.scripts.find((y) => y.file === file)
  if (!x || !x.run) return
  if (run) return fileProblem('Stop the script that runs in the editor first, then look at a background script.')
  if (watching) watching.source.close()
  if (!keep) lines.textContent = ''
  addLine('end', 'Output of ' + esc(file) + ', which runs in the background' + (keep ? ' (started again)' : ''))
  const source = new EventSource(fresh('runs/' + x.run + '/events'))
  const mine = (watching = { file, id: x.run, source })
  source.onmessage = (e) => {
    if (watching !== mine) return
    const m = JSON.parse(e.data)
    if (m.type === 'log') addLine(m.level, '<span class="t">' + stamp(m.time) + '</span><span class="lv">' + m.level + '</span><span class="tx">' + esc(m.text) + '</span>')
    else if (m.type === 'skipped') addLine('end cut', m.count + ' older lines are no longer kept')
    else if (m.type === 'error') addLine('end bad', esc(m.message) + (m.line ? ' <button data-file="' + esc(m.file || '') + '" data-line="' + m.line + '" data-col="' + (m.column || 1) + '">' + esc(m.file ? m.file + ', ' : '') + 'line ' + m.line + '</button>' : ''))
    else if (m.type === 'end') {
      addLine('end' + (m.result === 'memory-limit' ? ' cut' : ''), m.result === 'stopped' ? 'Stopped' : m.result === 'finished' ? 'The script ended by itself' : m.result === 'memory-limit' ? 'Ended: memory limit reached' : 'Ended with an error')
      source.close()
      filesAfterRun()
    }
  }
  // The stream ends with the run and is closed above. An error before that is a broken connection:
  // the view ends, and says so, instead of looking live while nothing arrives.
  source.onerror = () => {
    source.close()
    if (watching === mine) { addLine('end cut', 'Lost the connection to the camera'); stopWatching() }
  }
  $('outEmpty').hidden = true
  renderFiles()
}
function stopWatching() {
  if (!watching) return
  watching.source.close()
  watching = null
  renderFiles()
}
const filesMain = $('filesMain')
function renderFiles() {
  const open = $('fname')
  if (open && naming && naming.typed === undefined) naming.typed = open.value
  const nameField = (value) => '<input class="fname" id="fname" spellcheck="false" autocomplete="off" aria-label="File name" value="' + esc(value) + '">'
  let html = '<div class="head"><button class="pill small" id="newFile">' + icon(I.plus, 18) + 'New file</button>'
    + '<button class="pill small icon" id="uploadBtn" aria-label="Upload files from this computer">' + icon(I.upload, 18) + '</button></div><div class="group">'
  if (BG.scripts.length) {
    html = html.replace(/<div class="group">$/, '') + '<h2 class="cap">Background</h2><div class="group">'
    for (const x of BG.scripts) {
      const active = x.state !== 'stopped'
      html += '<div class="row file bg' + (watching && watching.file === x.file ? ' on' : '') + '" role="button" tabindex="0" data-bg="' + esc(x.file) + '" data-tip="Shows its output">'
        + '<span class="grow"><span class="title mono">' + esc(x.file) + '</span><span class="sub' + (x.state === 'waiting' ? ' warn' : '') + '">' + esc(bgText(x)) + '</span></span><span class="acts">'
        + '<button class="fbtn" data-bg' + (active ? 'stop' : 'start') + '="' + esc(x.file) + '" aria-label="' + (active ? 'Stop it' : 'Start it again') + '">' + icon(active ? I.stop : I.play, 15) + '</button></span></div>'
    }
    html += '</div><h2 class="cap">Files</h2><div class="group">'
  }
  if (naming && naming.path === null) html += '<div class="row new">' + nameField(naming.typed || '') + '</div>'
  const folders = new Set()
  for (const f of FILES) {
    const parts = f.path.split('/')
    for (let d = 1; d < parts.length; d++) {
      const folder = parts.slice(0, d).join('/')
      if (folders.has(folder)) continue
      folders.add(folder)
      html += '<div class="folder" style="padding-left:' + (10 + (d - 1) * 14) + 'px">' + icon(I.folder, 14) + '<span class="grow">' + esc(parts[d - 1]) + '</span>'
        + '<button class="fbtn" data-upload="' + esc(folder) + '" aria-label="Upload files into this folder">' + icon(I.upload, 15) + '</button></div>'
    }
    const indent = 10 + (parts.length - 1) * 14
    if (naming && naming.path === f.path) { html += '<div class="row new" style="padding-left:' + indent + 'px">' + nameField(naming.typed === undefined ? f.path : naming.typed) + '</div>'; continue }
    html += '<div class="row file' + (f.path === current ? ' on' : '') + '" role="button" tabindex="0" data-file="' + esc(f.path) + '" style="padding-left:' + indent + 'px">'
      + '<span class="grow"><span class="title mono">' + esc(parts[parts.length - 1]) + '</span></span>' + (dirty.has(f.path) ? '<span class="dot" data-tip="Not saved yet"></span>' : '')
      + '<span class="acts">' + (isScript(f.path) && !BG.scripts.some((x) => x.file === f.path && x.state !== 'stopped') ? '<button class="fbtn" data-bgstart="' + esc(f.path) + '" aria-label="Run in the background: it keeps running when this page is closed and starts with the camera, until you stop it">' + icon(I.playCircle, 15) + '</button>' : '')
      + '<button class="fbtn" data-download="' + esc(f.path) + '" aria-label="Download">' + icon(I.download, 15) + '</button><button class="fbtn" data-rename="' + esc(f.path) + '" aria-label="Rename or move">' + icon(I.pencil, 15) + '</button>'
      + '<button class="fbtn" data-delete="' + esc(f.path) + '" aria-label="Delete">' + icon(I.trash, 15) + '</button></span></div>'
  }
  html += '</div>'
  if (!FILES.length && !naming) html += '<p class="hint">No files yet.</p>'
  filesMain.innerHTML = html
  const field = $('fname')
  if (field) {
    field.focus()
    const dot = field.value.lastIndexOf('.')
    // A fresh field selects the name without its ending; one that was redrawn keeps the cursor at the end.
    if (naming.typed === undefined) field.setSelectionRange(field.value.lastIndexOf('/') + 1, dot > 0 ? dot : field.value.length)
    naming.typed = undefined
  }
}
filesMain.addEventListener('click', (e) => {
  const t = e.target
  if (t.closest('#newFile')) { naming = { path: null }; return renderFiles() }
  if (t.closest('#uploadBtn')) { uploadFolder = ''; return $('uploadInput').click() }
  const into = t.closest('[data-upload]')
  if (into) { uploadFolder = into.dataset.upload; return $('uploadInput').click() }
  for (const [key, action] of [['bgstart', 'start'], ['bgstop', 'stop']]) {
    const b = t.closest('[data-' + key + ']')
    if (b) return background(b.dataset[key], action)
  }
  const bg = t.closest('[data-bg]')
  if (bg) return watch(bg.dataset.bg)
  const down = t.closest('[data-download]')
  if (down) return downloadFile(down.dataset.download)
  const rename = t.closest('[data-rename]')
  if (rename) { naming = { path: rename.dataset.rename }; return renderFiles() }
  const del = t.closest('[data-delete]')
  if (del) {
    // Delete asks once: the first press arms the button, the second deletes.
    if (del.classList.contains('armed')) return Date.now() - +del.dataset.armed > 500 ? deleteFile(del.dataset.delete) : undefined
    del.dataset.armed = Date.now()
    del.classList.add('armed')
    del.innerHTML = icon(I.check, 15)
    del.setAttribute('aria-label', 'Press again to delete')
    setTimeout(() => { if (del.isConnected) renderFiles() }, 3000)
    return
  }
  const file = t.closest('[data-file]')
  if (!file) return
  if (file.dataset.file !== current) saveAll().then(() => openFile(file.dataset.file))
  if (window.innerWidth <= 860) showFiles(false, false)
})
filesMain.addEventListener('keydown', (e) => {
  if (e.target.id === 'fname') {
    if (e.key === 'Enter') { const n = naming; if (!n) return; naming = null; if (!e.target.value.trim()) return renderFiles(); if (n.path === null) createFile(e.target.value); else renameFile(n.path, e.target.value) }
    if (e.key === 'Escape') { e.stopPropagation(); naming = null; renderFiles() }
  } else if ((e.key === 'Enter' || e.key === ' ') && (e.target.dataset.file || e.target.dataset.bg)) { e.preventDefault(); e.target.click() }
})
filesMain.addEventListener('focusout', (e) => { if (e.target.id === 'fname' && naming) { naming = null; setTimeout(renderFiles, 0) } })
$('uploadInput').onchange = (e) => { uploadFiles([...e.target.files]); e.target.value = '' }
// Files dropped onto the file panel are uploaded too, into the root.
const filesPane = $('files')
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files')
filesPane.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); filesPane.classList.add('drop') } })
filesPane.addEventListener('dragleave', (e) => { if (!filesPane.contains(e.relatedTarget)) filesPane.classList.remove('drop') })
filesPane.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return
  e.preventDefault()
  filesPane.classList.remove('drop')
  uploadFolder = ''
  uploadFiles([...e.dataTransfer.files])
})
// `keep` false leaves the remembered choice alone (a narrow screen closes the panel on its own).
function showFiles(on, keep) {
  $('files').hidden = !on
  $('filesBtn').classList.toggle('on', on)
  $('filesBtn').setAttribute('aria-pressed', String(on))
  if (keep !== false) store.set('microservices.files', on ? '1' : '0')
}
$('filesBtn').onclick = () => showFiles($('files').hidden)
$('filesClose').onclick = () => showFiles(false)
showFiles(store.get('microservices.files') !== '0' && window.innerWidth > 860, false)

// ---------- Inputs panel: the inputs of the open script as fields (see inputs.js) ----------
const inputsUrl = (path) => api('inputs/' + path.split('/').map(encodeURIComponent).join('/')) + '?n=' + Date.now().toString(36)
const inputsPanel = createInputs({
  root: $('inputsMain'),
  esc,
  load: async (path) => {
    try {
      const r = await fetch(inputsUrl(path), { cache: 'no-store' })
      return r.ok ? (await r.json()).values : {}
    } catch (e) {
      return {}
    }
  },
  save: (path, values) => ask(inputsUrl(path), { method: 'PUT', body: JSON.stringify(values) }),
  restart: async (path) => { await background(path, 'stop'); await background(path, 'start') },
  shapes: (list) => shapesLayer.show(list),
  reveal: () => { if ($('live').hidden) showLive(true) },
})
// The lines and areas of the inputs are drawn over the live view and dragged there.
const shapesLayer = createShapes({ pane: $('live'), video: $('liveVideo'), onChange: (name, points) => inputsPanel.setShape(name, points) })
let inputsTimer = 0
function syncInputs() {
  if ($('inputs').hidden) return
  const script = current && isScript(current) && !isStd(current) && texts.has(current) ? current : null
  inputsPanel.update(script, script ? texts.get(script) : '')
  inputsPanel.running(!!script && BG.scripts.some((x) => x.file === script && (x.state === 'running' || x.state === 'starting')))
}
function showInputs(on, keep) {
  $('inputs').hidden = !on
  $('inputsBtn').classList.toggle('on', on)
  $('inputsBtn').setAttribute('aria-pressed', String(on))
  if (keep !== false) store.set('microservices.inputs', on ? '1' : '0')
  if (!on) inputsPanel.hide()
  syncInputs()
}
$('inputsBtn').onclick = () => showInputs($('inputs').hidden)
$('inputsClose').onclick = () => showInputs(false)
plain.addEventListener('input', () => { if (current) touched(current, plain.value) })

// ---------- Agent panel: a chat with an AI model that writes into the editor (see agent.js) ----------
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Opens a file for the agent, making it first when it is new, and returns what writes into it:
// `update(text)` shows the text so far (while the model is still sending it), `finish(text)` types
// what is missing, makes the whole change one step of Undo and saves.
async function agentWriter(path) {
  if (!FILES.some((f) => f.path === path)) await createFile(path, '')
  else if (current !== path) { await saveAll(); await openFile(path) }
  if (current !== path) throw new Error($('notice').hidden ? 'the file could not be opened (a name needs an ending such as .js)' : $('notice').querySelector('span').textContent)
  if (!editor) return { update(text) { plain.value = text; touched(path, text) }, async finish(text) { plain.value = text; touched(path, text); await saveAll() } }
  const monaco = window.monaco, model = modelOf(path)
  const before = model.getValue()
  const marks = editor.createDecorationsCollection()
  let top = 0
  // Where the text now and the wanted text differ: the same start `p`, the same end `s`.
  const span = (now, text) => {
    const max = Math.min(now.length, text.length)
    let p = 0, s = 0
    while (p < max && now.charCodeAt(p) === text.charCodeAt(p)) p++
    while (s < max - p && now.charCodeAt(now.length - 1 - s) === text.charCodeAt(text.length - 1 - s)) s++
    return [p, s]
  }
  const apply = (text) => {
    const now = model.getValue()
    if (now === text) return
    const [p, s] = span(now, text)
    const from = model.getPositionAt(p)
    model.applyEdits([{ range: monaco.Range.fromPositions(from, model.getPositionAt(now.length - s)), text: text.slice(p, text.length - s) }])
    const at = model.getPositionAt(text.length - s)
    if (!top || from.lineNumber < top) top = from.lineNumber
    // The agent's cursor, and a tint on the lines it has written.
    marks.set([
      { range: new monaco.Range(top, 1, at.lineNumber, 1), options: { isWholeLine: true, className: 'agent-line' } },
      { range: monaco.Range.fromPositions(at, at), options: { beforeContentClassName: 'agent-caret', showIfCollapsed: true } },
    ])
    if (editor.getModel() === model) editor.revealPositionInCenterIfOutsideViewport(at)
  }
  return {
    update: apply,
    async finish(text) {
      const now = model.getValue()
      const [p, s] = span(now, text)
      const middle = text.slice(p, text.length - s), tail = text.slice(text.length - s)
      if (now.length - s > p) apply(text.slice(0, p) + tail)
      const steps = Math.min(45, Math.ceil(middle.length / 6))
      for (let i = 1; i <= steps; i++) { apply(text.slice(0, p + Math.round((middle.length * i) / steps)) + tail); await pause(16) }
      apply(text)
      // One step of Undo for the whole change, however many pieces it was typed in.
      if (before !== text) {
        model.applyEdits([{ range: model.getFullModelRange(), text: before }])
        model.pushStackElement()
        model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null)
        model.pushStackElement()
      }
      setTimeout(() => marks.clear(), 1800)
      touched(path, text)
      await saveAll()
    },
  }
}
// What the type check of the editor says about a script: errors only, as "line N: message".
async function agentProblems(path) {
  const monaco = window.monaco
  if (!monaco || !isScript(path)) return []
  const uri = monaco.Uri.file('/' + path), model = monaco.editor.getModel(uri)
  if (!model) return []
  await pause(300)
  try {
    const worker = await (await monaco.languages.typescript.getJavaScriptWorker())(uri)
    const found = (await worker.getSyntacticDiagnostics(uri.toString())).concat(await worker.getSemanticDiagnostics(uri.toString()))
    const flat = (m) => (typeof m === 'string' ? m : m.messageText)
    return found.filter((d) => d.category === 1).map((d) => 'line ' + model.getPositionAt(d.start || 0).lineNumber + ': ' + flat(d.messageText)).slice(0, 20)
  } catch (e) {
    return monaco.editor.getModelMarkers({ resource: uri }).filter((m) => m.severity >= 8).map((m) => 'line ' + m.startLineNumber + ': ' + m.message.split('\n')[0]).slice(0, 20)
  }
}
// Runs a script for the agent, in the same way as the Run button, and collects what it logs.
async function agentRun(path, seconds) {
  if (run) throw new Error('another script is running in the editor. The user has to stop it first')
  if (current !== path) { await saveAll(); await openFile(path) }
  if (current !== path) throw new Error('the script could not be opened')
  const lines = []
  let ended = null
  const end = new Promise((resolve) => { ended = resolve })
  runTap = {
    event(m) {
      if (m.type === 'log') lines.push(m.level + ' ' + m.text)
      else if (m.type === 'notice') lines.push(m.text)
      else if (m.type === 'error') lines.push('error ' + m.message + (m.line ? ' (' + (m.file || path) + ', line ' + m.line + ')' : ''))
    },
    end(text) { ended(text || 'finished') },
  }
  try {
    startRun()
    let note = await Promise.race([end, pause(seconds * 1000).then(() => null)])
    const stopped = note === null
    if (stopped) { sendStop(); note = await Promise.race([end, pause(6000).then(() => 'it did not stop in time')]) }
    return { lines, note, stopped }
  } finally {
    runTap = null
  }
}
const agentPanel = createAgent({
  root: $('agentMain'),
  esc,
  icon,
  env: {
    fresh,
    context: () => ({ info: INFO, dts: DTS, std: STD, examples: EXAMPLES }),
    files: () => FILES,
    read: async (path) => {
      if (path.startsWith('examples/')) {
        const example = EXAMPLES.find((e) => 'examples/' + e.package + '/' + e.name === path)
        if (!example) throw new Error('there is no such example')
        return example.text
      }
      if (!FILES.concat(STD).some((f) => f.path === path)) throw new Error('the file does not exist')
      if (!isText(path)) throw new Error('it is not a text file')
      const model = window.monaco && window.monaco.editor.getModel(window.monaco.Uri.file('/' + path))
      return model ? model.getValue() : loadText(path)
    },
    writer: agentWriter,
    problems: agentProblems,
    run: agentRun,
    restore: async (path, text) => {
      if (text === null) return deleteFile(path)
      const writer = await agentWriter(path)
      writer.update(text)
      await writer.finish(text)
    },
  },
})
function showAgent(on, keep) {
  $('agent').hidden = !on
  $('agentBtn').classList.toggle('on', on)
  $('agentBtn').setAttribute('aria-pressed', String(on))
  if (keep !== false) store.set('microservices.agent', on ? '1' : '0')
  if (on) agentPanel.show()
}
$('agentBtn').onclick = () => showAgent($('agent').hidden)
$('agentClose').onclick = () => showAgent(false)

function insertAtCursor(text) {
  if (editor) {
    const sel = editor.getSelection()
    editor.executeEdits('docs', [{ range: sel, text: text + '\n', forceMoveMarkers: true }])
    editor.focus()
  } else {
    const a = plain.selectionStart, b = plain.selectionEnd
    plain.setRangeText(text + '\n', a, b, 'end')
    if (current) touched(current, plain.value)
    plain.focus()
  }
}
// The binding function under a position, as a docs id. console.* maps to its log twin.
function fnAt(line, column) {
  // Global functions (sleep, setTimeout, ...) stand without a package name.
  const globals = DOCS.filter((p) => p.global).flatMap((p) => p.functions.map((f) => f.name))
  if (globals.length) {
    const g = new RegExp('\\b(' + globals.join('|') + ')\\b', 'g')
    let hit
    while ((hit = g.exec(line))) if (column - 1 >= hit.index && column - 1 <= hit.index + hit[0].length) return hit[1]
  }
  const re = new RegExp('\\b(' + DOCS.filter((p) => !p.global).map((p) => p.name).concat('console').join('|') + ')\\s*\\.\\s*(\\w+)', 'g')
  let m
  while ((m = re.exec(line))) {
    if (column - 1 >= m.index && column - 1 <= m.index + m[0].length) {
      const pkg = m[1] === 'console' ? 'log' : m[1]
      const name = m[1] === 'console' && m[2] === 'log' ? 'info' : m[2]
      return fnById(pkg + '.' + name) ? pkg + '.' + name : pkg
    }
  }
  return null
}
function plainFallback() {
  $('loading').hidden = true
  $('code').hidden = true
  plain.hidden = false
  openFile(current).then(() => fileProblem('The code editor could not load, so this is a plain text field.'))
}
function themeColors(light) {
  return light
    ? { base: 'vs', bg: '#f4f4f7', line: '#ebebf0', num: '#a0a0a8', widget: '#ffffff', border: '#dedee3', sel: '#ffcc3366', hl: '#f0f0f4', fg: '#000000',
        rules: [['comment', '8e8e93'], ['string', '8a6500'], ['keyword', 'a84e00'], ['number', '0058b8'], ['delimiter', '636368'], ['regexp', '8a6500']] }
    : { base: 'vs-dark', bg: '#09090a', line: '#111113', num: '#4a4a50', widget: '#1c1c1e', border: '#26262a', sel: '#ffcc3340', hl: '#2c2c2e', fg: '#ffffff',
        rules: [['comment', '6e6e76'], ['string', 'ffd75c'], ['keyword', 'ff9f0a'], ['number', '64d2ff'], ['delimiter', 'a1a1a8'], ['regexp', 'ffd75c']] }
}
function defineThemes(monaco) {
  for (const light of [false, true]) {
    const c = themeColors(light)
    monaco.editor.defineTheme(light ? 'nave-light' : 'nave-dark', {
      base: c.base, inherit: true,
      rules: [{ token: '', foreground: c.fg.slice(1) }, { token: 'identifier', foreground: c.fg.slice(1) }, { token: 'type', foreground: c.fg.slice(1) }].concat(c.rules.map((r) => ({ token: r[0], foreground: r[1] }))),
      colors: {
        'editor.background': c.bg, 'editor.foreground': c.fg, 'editor.lineHighlightBackground': c.line, 'editor.lineHighlightBorder': '#00000000',
        'editorLineNumber.foreground': c.num, 'editorLineNumber.activeForeground': light ? '#636368' : '#a1a1a8',
        'editorCursor.foreground': light ? '#8a6500' : '#ffcc33', 'editor.selectionBackground': c.sel, 'editor.inactiveSelectionBackground': c.sel,
        'editorWidget.background': c.widget, 'editorWidget.border': c.border, 'editorWidget.foreground': c.fg,
        'menu.background': c.widget, 'menu.foreground': c.fg, 'menu.selectionBackground': c.hl, 'menu.selectionForeground': c.fg, 'menu.separatorBackground': c.border, 'menu.border': '#00000000',
        'quickInput.background': c.widget, 'quickInput.foreground': c.fg, 'quickInputList.focusBackground': c.hl, 'quickInputList.focusForeground': c.fg,
        'list.hoverBackground': c.hl, 'list.focusBackground': c.hl, 'list.activeSelectionBackground': c.hl, 'list.activeSelectionForeground': c.fg,
        'list.highlightForeground': light ? '#8a6500' : '#ffcc33', 'list.focusHighlightForeground': light ? '#8a6500' : '#ffcc33', 'pickerGroup.border': c.border,
        'input.background': light ? '#f4f4f7' : '#141416', 'input.foreground': c.fg, 'input.border': '#00000000', 'inputOption.activeBorder': '#00000000',
        'inputOption.activeBackground': c.sel, 'editor.findMatchBackground': c.sel, 'editor.findMatchHighlightBackground': light ? '#ffcc3340' : '#ffcc3326', 'widget.shadow': '#00000000',
        'editorSuggestWidget.background': c.widget, 'editorSuggestWidget.border': c.border, 'editorSuggestWidget.selectedBackground': c.hl,
        'editorSuggestWidget.highlightForeground': light ? '#8a6500' : '#ffcc33', 'editorSuggestWidget.focusHighlightForeground': light ? '#8a6500' : '#ffcc33',
        'editorHoverWidget.background': c.widget, 'editorHoverWidget.border': c.border, 'textLink.foreground': light ? '#8a6500' : '#ffcc33',
        'textLink.activeForeground': light ? '#8a6500' : '#ffd75c', 'focusBorder': '#00000000', 'editorIndentGuide.background1': '#00000000',
        'scrollbarSlider.background': light ? '#00000022' : '#ffffff1a', 'scrollbarSlider.hoverBackground': light ? '#00000033' : '#ffffff2a',
        'editorBracketMatch.background': '#00000000', 'editorBracketMatch.border': c.num, 'editorOverviewRuler.border': '#00000000',
      },
    })
  }
}
function startMonaco() {
  import('./monaco.js')
    .then(({ monaco }) => {
      window.monaco = monaco
      defineThemes(monaco)
      // Only what the script engine has: standard JavaScript plus our packages. No DOM, no fetch.
      const js = monaco.languages.typescript.javascriptDefaults
      const ts = monaco.languages.typescript
      // Every file is an ES module (moduleDetection 3 = force), so files do not share names and may import each other.
      js.setCompilerOptions({
        target: ts.ScriptTarget.ESNext, lib: ["es2023"], module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.NodeJs, moduleDetection: 3,
        baseUrl: 'file:///', allowNonTsExtensions: true, allowJs: true, checkJs: true, strict: true, noImplicitAny: false,
      })
      js.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false })
      js.setEagerModelSync(true)
      js.addExtraLib(DTS, 'ts:bindings.d.ts')
      // All scripts are models from the start, so an import of a file that was never opened is still checked.
      for (const f of FILES.concat(STD)) if (isScript(f.path) && texts.has(f.path)) modelOf(f.path)

      $('loading').hidden = true
      editor = monaco.editor.create($('code'), {
        model: null, theme: isLight() ? 'nave-light' : 'nave-dark',
        fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'), fontSize: 14, lineHeight: 22,
        minimap: { enabled: false }, automaticLayout: true, scrollBeyondLastLine: false, padding: { top: 40, bottom: 64 },
        lineNumbersMinChars: 3, glyphMargin: false, folding: true, showFoldingControls: 'mouseover', renderLineHighlight: 'line', overviewRulerLanes: 0, hideCursorInOverviewRuler: true,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false }, fixedOverflowWidgets: true, tabSize: 2,
        guides: { indentation: false }, contextmenu: true, mouseWheelZoom: true, useShadowDOM: false, suggestFontSize: 12, suggestLineHeight: 24, stickyScroll: { enabled: false }, bracketPairColorization: { enabled: false },
      })
      editor.onDidChangeModelContent(() => { const m = editor.getModel(); if (m) touched(decodeURIComponent(m.uri.path).slice(1), m.getValue()) })
      editor.addAction({ id: 'microservices.run', label: 'Run', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter], run: () => toggleRun() })
      editor.addAction({
        id: 'microservices.docs', label: 'Open docs', keybindings: [monaco.KeyCode.F1],
        run: (ed) => { const p = ed.getPosition(); openDocs(fnAt(ed.getModel().getLineContent(p.lineNumber), p.column)) },
      })
      // Monaco is the editor of VS Code, so its keys work as they are. Two additions: F1 is our docs key, so the
      // command palette moves to Ctrl+Shift+P as in VS Code; Ctrl+S does nothing instead of saving the web page.
      monaco.editor.addKeybindingRules([
        { keybinding: monaco.KeyCode.F1, command: '-editor.action.quickCommand' },
        { keybinding: monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP, command: 'editor.action.quickCommand' },
      ])
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => { saveAll() })
      // Ctrl+P is "go to file" in VS Code. There are no files here, so it opens the command list instead of the browser's print dialog.
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () => editor.trigger('keys', 'editor.action.quickCommand', null))
      // Ctrl + mouse wheel changes the font size, as in VS Code. The size is kept between visits.
      const zoom = monaco.editor.EditorZoom
      zoom.setZoomLevel(+store.get('microservices.zoom') || 0)
      zoom.onDidChangeZoomLevel((level) => store.set('microservices.zoom', level))
      monaco.editor.registerCommand('microservices.openDocs', function () { openDocs(arguments[arguments.length - 1]) })
      monaco.languages.registerHoverProvider('javascript', {
        provideHover(model, pos) {
          const id = fnAt(model.getLineContent(pos.lineNumber), pos.column)
          if (!id || !fnById(id)) return null
          return { contents: [{ value: '[Open docs](command:microservices.openDocs?' + encodeURIComponent(JSON.stringify(id)) + ')', isTrusted: true }] }
        },
      })
      openFile(current).then(() => { window.__ready = true })
    })
    .catch((e) => {
      console.error(e)
      plainFallback()
    })
}

// ---- Theme ----
const isLight = () => document.documentElement.dataset.theme === 'light'
function setTheme(light) {
  if (light) document.documentElement.dataset.theme = 'light'
  else delete document.documentElement.dataset.theme
  if (editor) window.monaco.editor.setTheme(light ? 'nave-light' : 'nave-dark')
  store.set('microservices.theme', light ? 'light' : 'dark')
}
if (store.get('microservices.theme') === 'light') document.documentElement.dataset.theme = 'light'
$('themeBtn').onclick = () => setTheme(!isLight())

// ---- Run: the script goes to the host on the camera; its output comes back as a live stream ----
let run = null // { id, source, failure, stopWanted }
let runTap = null // the agent listens to the run it started: { event(m), end(text) }
const MAX_SHOWN = 2000 // lines the pane keeps; older ones are removed
const lines = $('lines')
const runBtn = $('runBtn')

function showRunBtn() {
  const on = !!run
  const stale = on && run.stale && !run.again && !runTap
  runBtn.className = 'pill lead run ' + (on && !stale ? 'danger' : 'primary')
  runBtn.innerHTML = icon(on && !stale ? I.stop : I.play) + (stale ? 'Restart' : on ? 'Stop' : 'Run')
  runBtn.dataset.tip = stale ? 'The script changed since this run started: stops it and runs the new text. Ctrl+Enter' : on ? 'Stop the script' : 'Runs the open file. Ctrl+Enter'
  runBtn.disabled = !on && !(current && isScript(current) && !isStd(current))
}
// The camera's time of a line, shown in this browser's time zone.
function stamp(ms) {
  const d = new Date(ms), p = (n, l) => String(n).padStart(l || 2, '0')
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + p(d.getMilliseconds(), 3)
}
function addLine(cls, html) {
  const stick = lines.scrollTop + lines.clientHeight >= lines.scrollHeight - 24
  const el = document.createElement('div')
  el.className = 'ln ' + cls
  el.innerHTML = html
  const busy = lines.querySelector('.busy')
  if (busy) lines.insertBefore(el, busy); else lines.appendChild(el)
  while (lines.children.length > MAX_SHOWN) lines.firstChild.remove()
  if (stick) lines.scrollTop = lines.scrollHeight
  $('outEmpty').hidden = true
  $('clearBtn').disabled = false
  return el
}
// After a run the list of files is read again: the script may have written some.
function filesAfterRun() {
  loadFiles().then(() => { if (!naming) renderFiles() })
}
function endRun(cls, html) {
  if (!run) return
  if (runTap) runTap.end(html ? html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '')
  if (run.id) filesAfterRun()
  if (run.source) run.source.close()
  const again = run.again
  run = null
  const busy = lines.querySelector('.busy')
  if (busy) busy.remove()
  if (html) addLine('end ' + cls, html)
  showRunBtn()
  // The restart runs the file that was running, also when another one is open by now.
  if (again && cls !== 'bad' && FILES.some((f) => f.path === again)) { startedAt = Date.now(); startRun(again) }
}
function sendStop() {
  if (!run) return
  if (!run.id) { run.stopWanted = true; return } // the camera has not answered the start yet
  fetch(fresh('runs/' + run.id + '/stop'), { method: 'POST' }).catch(() => {})
}
function onEvent(m) {
  if (runTap) runTap.event(m)
  if (m.type === 'log') {
    addLine(m.level, '<span class="t">' + stamp(m.time) + '</span><span class="lv">' + m.level + '</span><span class="tx">' + esc(m.text) + '</span>')
  } else if (m.type === 'notice') {
    addLine('end cut', esc(m.text))
  } else if (m.type === 'skipped') {
    addLine('end cut', m.count + ' older lines are no longer kept')
  } else if (m.type === 'error') {
    run.failure = m
  } else if (m.type === 'end') {
    const f = run.failure
    if (m.result === 'finished') endRun('', '') // a run that simply finished needs no line
    else if (m.result === 'stopped') endRun('', 'Stopped by the user')
    else if (m.result === 'memory-limit') endRun('cut', 'Ended: memory limit reached (' + Math.round(LIMITS.memoryBytes / 1048576) + ' MB for one script' + (LIMITS.memoryPoolBytes ? ', ' + Math.round(LIMITS.memoryPoolBytes / 1048576) + ' MB for all scripts together' : '') + ')')
    else if (f && f.line) endRun('bad', esc(f.message) + ' <button data-file="' + esc(f.file || '') + '" data-line="' + f.line + '" data-col="' + (f.column || 1) + '">' + esc(f.file && f.file !== current ? f.file + ', ' : '') + 'line ' + f.line + (f.column ? ', column ' + f.column : '') + '</button>')
    else endRun('bad', esc(f ? f.message : 'The script failed'))
  }
}
function showBusy() {
  const busy = document.createElement('div')
  busy.className = 'ln busy'
  busy.innerHTML = '<svg class="spin" width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="' + I.spin + '"/></svg>Running…'
  lines.appendChild(busy)
  $('outEmpty').hidden = true
  showRunBtn()
}
// Reads the live stream of a run. Also used for a run that was already going when the page opened.
function attach(mine, id) {
  run.id = id
  if (run.stopWanted) sendStop()
  const source = (run.source = new EventSource(fresh('runs/' + id + '/events')))
  source.onmessage = (e) => { if (run === mine) onEvent(JSON.parse(e.data)) }
  // The stream ends with the run; an error before that means the connection broke.
  source.onerror = () => { if (run === mine) endRun('bad', 'Lost the connection to the camera. The script is stopped when nobody reads its output.') }
}
async function startRun(again) {
  const file = again || current
  if (!file || !isScript(file) || isStd(file)) return
  if (watching) { stopWatching(); lines.textContent = '' }
  if (lines.children.length) addLine('end', '')
  const mine = (run = { id: 0, file, source: null, failure: null, stopWanted: false })
  showBusy()
  // A run starts from the saved files, so everything is saved first.
  if (!(await saveAll())) return endRun('bad', 'The run was not started because a file could not be saved')
  let id = 0
  try {
    const r = await fetch(fresh('run') + '&file=' + encodeURIComponent(file), { method: 'POST' })
    if (run !== mine) return
    if (r.status === 409) {
      // A script is already running (started in another tab, or left from a lost connection): show it, so it can be stopped.
      const info = await fetch(fresh('info'), { cache: 'no-store' }).then((x) => x.json()).catch(() => null)
      if (run !== mine) return
      if (!info || !info.run) return endRun('cut', 'Another script was still running on this camera. Press Run again.')
      addLine('end cut', esc(info.run.file) + ' is already running on this camera. This is its output; Stop ends it.')
      return attach(mine, info.run.id)
    }
    if (r.status === 401 || r.status === 403) return endRun('bad', 'The camera refused the request. Log in as an administrator and reload the page.')
    id = r.ok ? (await r.json()).id : 0
    if (!id) return endRun('bad', (await answerOf(r)) || 'The app on the camera could not start the script')
  } catch (e) {
    if (run === mine) endRun('bad', 'The app on the camera does not answer')
    return
  }
  if (run === mine) attach(mine, id)
}
// A double-click must not start a run and stop it with its second half: a Stop is ignored for a
// moment after the press that started the run. Starting again right after a short run is fine.
let startedAt = 0
function toggleRun() {
  if (run) {
    if (Date.now() - startedAt <= 400) return
    // A run whose script changed since it started is stopped and started again with the new text.
    // A second press takes the restart back: the run is only stopped.
    if (run.again) run.again = ''
    else if (run.stale && !runTap) run.again = run.file
    showRunBtn()
    sendStop()
  } else {
    startedAt = Date.now()
    startRun()
  }
}
runBtn.onclick = toggleRun
lines.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-line]')
  if (!b || !editor) return
  // The error may be in another file than the open one.
  if (b.dataset.file && b.dataset.file !== current) { await saveAll(); await openFile(b.dataset.file) }
  if (!editor.getModel()) return
  editor.setPosition({ lineNumber: +b.dataset.line, column: +b.dataset.col })
  editor.revealLineInCenter(+b.dataset.line)
  editor.focus()
})
$('clearBtn').onclick = () => {
  const busy = lines.querySelector('.busy')
  lines.textContent = ''
  if (busy) lines.appendChild(busy)
  $('outEmpty').hidden = !!busy
  $('clearBtn').disabled = true
}
showRunBtn()

// ---- Docs panel: a list of packages and functions, and one page per function ----
const docs = $('docs'), docsMain = $('docsMain')
let docsQuery = ''
// Colours a signature or an example. In a signature the type words are types; in an example "err" is a variable.
function hl(code, sig) {
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b(const|let|if|else|return|null|new|throw|for|of)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)|([^\w\s"$]+)|([\s\S])/gm
  const types = /^(string|number|boolean|unknown|void|err)$/
  let out = '', m
  while ((m = re.exec(code))) {
    const t = m[0]
    let c = ''
    if (m[1]) c = 'c'
    else if (m[2]) c = 's'
    else if (m[3]) c = 'k'
    else if (m[4]) c = 'n'
    else if (m[5]) c = sig && types.test(t) ? 'ty' : /^\s*\(/.test(code.slice(re.lastIndex)) ? 'fn' : ''
    else if (m[6]) c = 'p'
    out += c ? '<span class="' + c + '">' + esc(t) + '</span>' : esc(t)
  }
  return out
}
function renderList() {
  const q = docsQuery.trim().toLowerCase()
  const hit = (f) => !q || [f.id, f.summary, f.description, f.error, f.returnsDoc].concat(f.params.map((p) => p.name + ' ' + p.doc)).join(' ').toLowerCase().includes(q)
  let html = '<div class="search"><label>' + icon(I.search, 18) + '<input id="docsSearch" type="search" placeholder="Search functions" aria-label="Search functions" value="' + esc(docsQuery) + '"></label></div>'
  let any = false, libs = false
  for (const p of allDocs()) {
    const fns = p.functions.filter(hit)
    if (!fns.length) continue
    if (p.lib && !libs) { libs = true; html += '<h2 class="cap">Libraries, shipped with the app. Import what you need.</h2>' }
    any = true
    html += '<h2 class="pkg"><b>' + esc(p.name) + '</b><span>' + esc(p.lib ? '' : p.summary) + '</span>'
      + (p.lib ? '<button class="fbtn" data-source="' + esc(p.path) + '" aria-label="Open the source of ' + esc(p.name) + ' (read-only)">' + icon(I.open, 15) + '</button>' : '') + '</h2>'
    if (p.lib && p.summary) html += '<p class="body-text">' + rich(p.summary) + '</p>'
    html += '<div class="group">'
    for (const f of fns) {
      html += '<button class="row" data-fn="' + esc(f.id) + '"><span class="grow"><span class="title mono">' + hl(f.name + '(' + f.params.filter((x) => !x.name.includes('.')).map((x) => x.name).join(', ') + ')', true) + '</span>'
        + '<span class="sub">' + rich(f.summary) + '</span></span><span class="cut"><span class="go">' + icon(I.right) + '</span></span></button>'
    }
    html += '</div>'
  }
  if (!q) for (const p of MISSING) html += '<h2 class="pkg"><b>' + esc(p.name) + '</b><span>Not available on this device</span></h2>'
  if (!any) html += '<p class="empty">' + (q ? 'No function matches “' + esc(docsQuery) + '”' : 'The docs could not be read from the camera') + '</p>'
  docsMain.innerHTML = html
  const input = $('docsSearch')
  input.oninput = () => {
    docsQuery = input.value
    const at = input.selectionStart
    renderList()
    $('docsSearch').focus()
    $('docsSearch').setSelectionRange(at, at)
  }
}
function renderFn(f) {
  let html = '<div class="search head" style="padding-top:5px"><button class="pill small" id="docsBack">' + icon(I.left) + 'All functions</button></div>'
  // A library function is named as a script calls it; where it comes from stands above it.
  const shown = f.lib ? f.name : f.id
  if (f.lib) html += '<p class="cap">from "' + esc(f.lib) + '"</p>'
  html += '<h1 class="fn-name"><span class="p">' + esc(shown.slice(0, shown.lastIndexOf('.') + 1)) + '</span><span class="fn">' + esc(shown.slice(shown.lastIndexOf('.') + 1)) + '</span></h1><p class="lead-text">' + rich(f.summary) + '</p>'
  html += '<pre class="code">' + hl(f.signature, true) + '</pre>'
  if (f.description) html += '<p class="body-text">' + rich(f.description) + '</p>'
  if (f.params.length) {
    html += '<h2 class="cap">Parameters</h2><div class="group">'
    for (const p of f.params) html += '<div class="row"><span class="grow"><span class="title mono">' + esc(p.name) + '</span><span class="sub">' + rich(p.doc) + '</span></span>' + (p.type.length <= 24 ? '<span class="val mono ty">' + esc(p.type) + '</span>' : '') + '</div>'
    html += '</div>'
  }
  if (f.returns) html += '<h2 class="cap">Returns</h2><div class="group"><div class="row"><span class="grow"><span class="title mono">' + hl(f.returns, true) + '</span><span class="sub">' + rich(f.returnsDoc) + '</span></span></div></div>'
  // The record types this function names, with their fields. The error record belongs to every call that can fail.
  const named = (f.signature + ' ' + f.returns + ' ' + f.params.map((x) => x.type).join(' ')).match(/[A-Z]\w*/g) || []
  for (const t of (pkgOf(f).types || []).filter((t) => (t.name === 'Error' ? !!f.error : named.includes(t.name)))) {
    html += '<h2 class="cap">' + (t.name === 'Error' ? 'err' : esc(t.name)) + '<span class="dim"> ' + rich(t.doc) + '</span></h2><div class="group">'
    for (const x of t.fields) html += '<div class="row"><span class="grow"><span class="title mono">' + esc(x.name) + '</span><span class="sub">' + rich(x.doc) + '</span></span><span class="val mono ty">' + esc(x.type) + '</span></div>'
    html += '</div>'
  }
  if (f.error) html += '<h2 class="cap">Errors</h2><div class="group"><div class="row"><span class="grow"><span class="sub">' + rich(f.error) + '</span></span></div></div>'
  html += '<div class="caprow"><h2 class="cap">Example</h2><button class="pill small" id="docsInsert">' + icon(I.insert, 18) + 'Insert example</button></div><pre class="code">' + hl(f.example, false) + '</pre>'
  docsMain.innerHTML = html
  $('docsBack').onclick = () => { renderList(); $('docsScroll').scrollTop = 0 }
  $('docsInsert').onclick = () => insertAtCursor(f.example)
}
// id: a function ("param.get"), a package ("log"), or nothing for the list.
// The side column is there while one of its panels is.
const showSide = () => { $('side').hidden = docs.hidden && $('live').hidden }
function openDocs(id) {
  docs.hidden = false
  showSide()
  $('docsBtn').classList.add('on')
  $('docsBtn').setAttribute('aria-pressed', 'true')
  const f = id && fnById(id)
  if (f) renderFn(f)
  else { docsQuery = id && typeof id === 'string' ? id : ''; renderList() }
  $('docsScroll').scrollTop = 0
}
function closeDocs() {
  docs.hidden = true
  showSide()
  $('docsBtn').classList.remove('on')
  $('docsBtn').setAttribute('aria-pressed', 'false')
  if (editor) editor.focus()
}
docsMain.addEventListener('click', (e) => {
  const source = e.target.closest('button[data-source]')
  if (source) return saveAll().then(() => openFile(source.dataset.source))
  const b = e.target.closest('button[data-fn]')
  if (b) { renderFn(fnById(b.dataset.fn)); $('docsScroll').scrollTop = 0 }
})
$('docsBtn').onclick = () => (docs.hidden ? openDocs() : closeDocs())
$('docsClose').onclick = closeDocs

// ---- Examples: a dialog with every example the app ships for this device ----
const examples = $('examples'), examplesMain = $('examplesMain')
// What an example says about itself: the comment in its first line.
function exampleNote(e) {
  const note = []
  for (const line of e.text.split('\n')) {
    if (!line.startsWith('//')) break
    note.push(line.slice(2).trim())
  }
  return note.join(' ')
}
// "basics" first, the showpiece last.
const exampleGroups = () => [...new Set(EXAMPLES.map((e) => e.package))].sort((a, b) => (a === 'basics' ? -1 : b === 'basics' ? 1 : 0))
const exampleTitle = (e) => { const label = e.name.replace(/\.js$/, '').replace(/-/g, ' '); return label.charAt(0).toUpperCase() + label.slice(1) }
function renderExamples() {
  const q = $('examplesSearch').value.trim().toLowerCase()
  let html = ''
  for (const g of exampleGroups()) {
    let rows = ''
    EXAMPLES.forEach((e, i) => {
      if (e.package !== g || (q && !(g + ' ' + exampleTitle(e) + ' ' + exampleNote(e)).toLowerCase().includes(q))) return
      rows += '<button class="row" data-example="' + i + '"><span class="grow"><span class="title">' + esc(exampleTitle(e)) + '</span><span class="sub">' + rich(exampleNote(e)) + '</span></span></button>'
    })
    if (rows) html += '<h2 class="pkg"><b>' + esc(g.replace(/^std-/, 'std/')) + '</b></h2><div class="cards">' + rows + '</div>'
  }
  examplesMain.innerHTML = html || '<p class="empty">' + (EXAMPLES.length ? 'No example matches “' + esc($('examplesSearch').value) + '”' : 'The examples could not be read from the camera') + '</p>'
}
$('examplesBtn').onclick = () => { $('examplesSearch').value = ''; renderExamples(); examples.showModal(); $('examplesSearch').focus() }
$('examplesClose').onclick = () => examples.close()
$('examplesSearch').oninput = renderExamples
examples.addEventListener('click', (e) => {
  // A press beside the sheet closes it.
  if (e.target === examples) return examples.close()
  const b = e.target.closest('[data-example]')
  if (!b) return
  examples.close()
  // An example becomes a file of your own, so it can be changed and run at once.
  saveAll().then(() => addExample(EXAMPLES[+b.dataset.example]))
})

// ---- Live view: the camera's picture beside the code, to see what a script draws or changes ----
const live = $('live'), liveVideo = $('liveVideo')
let liveStop = null, liveTimer = 0, liveFails = 0
function liveState(text, busy) {
  $('liveState').innerHTML = (busy ? '<svg class="spin" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="' + I.spin + '"/></svg>' : '') + esc(text)
  $('liveState').hidden = !text
  liveVideo.classList.toggle('dim', !!text)
}
function stopLive() {
  clearTimeout(liveTimer)
  if (liveStop) { liveStop(); liveStop = null }
}
async function startLive() {
  clearTimeout(liveTimer)
  if (liveStop || live.hidden || document.hidden) return
  liveState(liveFails > 1 ? 'No picture from the camera. Trying again…' : 'Connecting…', true)
  let player
  try {
    player = await import('./live.js')
  } catch (e) {
    return liveState('The player could not be loaded. Reload the page.')
  }
  if (liveStop || live.hidden || document.hidden) return
  liveStop = player.play(liveVideo, (event) => {
    if (event === 'playing') {
      liveFails = 0
      // The pane takes the shape of the picture.
      if (liveVideo.videoWidth) live.style.setProperty('--ratio', liveVideo.videoWidth + ' / ' + liveVideo.videoHeight)
      return liveState('')
    }
    stopLive()
    if (event === 'unsupported') return liveState('The camera sends a video format that this browser cannot play')
    // Tried again with a growing pause: the camera blocks a client that asks too often.
    liveFails++
    liveState(liveFails > 1 ? 'No picture from the camera. Trying again…' : 'Connecting…', true)
    liveTimer = setTimeout(startLive, Math.min(30000, 2000 * 2 ** Math.min(liveFails, 4)))
  })
}
function showLive(on, keep) {
  live.hidden = !on
  showSide()
  $('liveBtn').classList.toggle('on', on)
  $('liveBtn').setAttribute('aria-pressed', String(on))
  if (keep !== false) store.set('microservices.live', on ? '1' : '0')
  liveFails = 0
  if (on) startLive()
  else stopLive()
}
$('liveBtn').onclick = () => showLive(live.hidden)
$('liveClose').onclick = () => showLive(false)
// No stream while nobody looks: the camera encodes video only for a page that is shown.
document.addEventListener('visibilitychange', () => { if (document.hidden) stopLive(); else startLive() })
window.addEventListener('pagehide', stopLive)

// ---- The side column on the right is as wide as you drag it ----
for (const grip of document.querySelectorAll('[data-grip]')) {
  const pane = grip.parentElement, key = 'microservices.' + grip.dataset.grip + 'Width'
  const kept = +store.get(key)
  if (kept > 0) pane.style.setProperty('--w', kept + 'px')
  grip.addEventListener('pointerdown', (e) => {
    const x0 = e.clientX, w0 = pane.offsetWidth
    // The editor keeps at least 320 px.
    const most = w0 + document.querySelector('.work').offsetWidth - 320
    grip.setPointerCapture(e.pointerId)
    const move = (ev) => pane.style.setProperty('--w', Math.max(220, Math.min(most, w0 + x0 - ev.clientX)) + 'px')
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); store.set(key, pane.offsetWidth) }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', up)
  })
}

// ---- Keys (outside the editor) and the divider between editor and output ----
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !docs.hidden && !(editor && editor.hasTextFocus())) closeDocs()
  if (editor && editor.hasTextFocus()) return
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toggleRun() }
  if (e.key === 'F1') {
    e.preventDefault()
    const before = plain.value.slice(0, plain.selectionStart).split('\n').pop(), line = before + plain.value.slice(plain.selectionStart).split('\n')[0]
    openDocs(document.activeElement === plain ? fnAt(line, before.length + 1) : null)
  }
})
const outPane = $('outPane')
const keptH = +store.get('microservices.outputHeight')
if (keptH > 0) outPane.style.height = keptH + 'px'
$('split').addEventListener('pointerdown', (e) => {
  const split = e.currentTarget, y0 = e.clientY, h0 = outPane.offsetHeight
  split.setPointerCapture(e.pointerId)
  const move = (ev) => { outPane.style.height = Math.max(96, Math.min(window.innerHeight - 220, h0 + y0 - ev.clientY)) + 'px' }
  const up = () => { split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up); store.set('microservices.outputHeight', outPane.offsetHeight) }
  split.addEventListener('pointermove', move)
  split.addEventListener('pointerup', up)
})

// ---- Tooltip: one for the whole page, in our own style (from NAVE's tooltip.ts). It shows for any element
// with data-tip and for icon-only buttons and links, using their aria-label.
{
  const tip = document.createElement('div')
  tip.className = 'tip'
  tip.setAttribute('aria-hidden', 'true')
  document.body.appendChild(tip)
  let timer = 0, current = null
  const find = (t) => (t instanceof Element ? t.closest('[data-tip], button[aria-label], a[aria-label]') : null)
  const hide = () => { clearTimeout(timer); current = null; tip.classList.remove('on') }
  const show = (el, delay) => {
    if (el === current) return
    hide()
    current = el
    timer = setTimeout(() => {
      const text = el.getAttribute('data-tip') || el.getAttribute('aria-label') || ''
      if (!el.isConnected || !text) return
      tip.textContent = text
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), gap = 8
      const below = r.bottom + gap + t.height <= window.innerHeight - 8
      tip.style.top = Math.round(below ? r.bottom + gap : r.top - gap - t.height) + 'px'
      tip.style.left = Math.round(Math.min(window.innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2))) + 'px'
      tip.classList.add('on')
    }, delay)
  }
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const el = find(e.target); if (el) show(el, 450); else hide() })
  document.addEventListener('pointerout', (e) => { if (current && !find(e.relatedTarget)) hide() })
  document.addEventListener('focusin', (e) => { const el = find(e.target); if (el && e.target.matches(':focus-visible')) show(el, 150) })
  document.addEventListener('focusout', hide)
  document.addEventListener('pointerdown', hide)
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide() })
  window.addEventListener('scroll', hide, true)
  window.addEventListener('blur', hide)
}

if (hostDown) {
  $('notice').querySelector('span').textContent = 'The app on the camera does not answer, so completion and docs are missing. Check that it is running, then reload.'
  $('notice').hidden = false
}
// The files and examples come first: the editor opens on the file that was open last time.
if (!hostDown) {
  try {
    await loadFiles()
    EXAMPLES = (await (await fetch(fresh('examples'), { cache: 'no-store' })).json()).examples
    STD = (await (await fetch(fresh('stdlib'), { cache: 'no-store' })).json()).files
    for (const f of STD) texts.set(f.path, f.text)
    LIBS = STD.map(libraryDocs)
    await Promise.all(FILES.filter((f) => isScript(f.path)).map((f) => loadText(f.path).catch(() => {})))
  } catch (e) {
    fileProblem('The files could not be read from the camera. Reload the page.')
  }
}
current = store.get('microservices.file') || 'main.js'
// "#docs/param.get" opens the panel at that function (the linkable docs page of the spec).
const linked = /^#docs\/?(.*)$/.exec(location.hash)
if (linked) openDocs(decodeURIComponent(linked[1]) || null)
if (store.get('microservices.live') === '1' && window.innerWidth > 860) showLive(true, false)
if (!hostDown) await loadBackground()
renderFiles()
showInputs(store.get('microservices.inputs') === '1' && window.innerWidth > 860, false)
showAgent(store.get('microservices.agent') === '1' && window.innerWidth > 860, false)
// A script that was already running when the page opened (a reload): show its output again.
if (INFO && INFO.run) {
  const mine = (run = { id: 0, source: null, failure: null, stopWanted: false })
  showBusy()
  attach(mine, INFO.run.id)
}
startMonaco()
