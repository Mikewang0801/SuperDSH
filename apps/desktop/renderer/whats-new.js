const api = window.dshWhatsNew
let view
let closing = false

function dismiss() {
  if (closing || view === undefined) return
  closing = true
  void api.dismiss(view.revision).catch(() => { closing = false })
}

document.getElementById('close').addEventListener('click', dismiss)
document.getElementById('dismiss').addEventListener('click', dismiss)
document.getElementById('star').addEventListener('click', () => {
  if (view === undefined) return
  void api.openRepository(view.revision).catch(() => undefined)
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && view !== undefined) {
    event.preventDefault()
    dismiss()
    return
  }
  if (event.key !== 'Tab') return
  const controls = [...document.querySelectorAll('button:not(:disabled)')]
  if (controls.length === 0) {
    event.preventDefault()
    return
  }
  const current = controls.indexOf(document.activeElement)
  const next = current < 0
    ? (event.shiftKey ? controls.length - 1 : 0)
    : (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length
  event.preventDefault()
  controls[next].focus()
})

function render(state) {
  if (state === null) {
    closing = true
    document.body.classList.remove('visible')
    return
  }
  if (view !== undefined && state.revision <= view.revision) return
  closing = false
  view = state
  document.documentElement.lang = state.locale
  document.title = `SuperDSH v${state.version}`
  document.getElementById('headline').textContent = state.headline
  document.getElementById('star-label').textContent = state.starLabel
  document.getElementById('dismiss').textContent = state.dismissLabel
  document.getElementById('close').setAttribute('aria-label', state.closeLabel)
  document.getElementById('version-badge').textContent = `SuperDSH v${state.version}`

  const list = document.getElementById('items')
  list.replaceChildren()
  for (const [index, entry] of state.items.entries()) {
    const li = document.createElement('li')
    li.className = 'changelog-item'

    const num = document.createElement('span')
    num.className = 'item-index'
    num.textContent = `${index + 1}.`

    const badge = document.createElement('span')
    badge.className = 'item-badge'
    badge.textContent = entry.badge

    const body = document.createElement('div')
    body.className = 'item-body'

    const title = document.createElement('span')
    title.className = 'item-title'
    title.textContent = `${entry.title}: `

    const desc = document.createElement('span')
    desc.className = 'item-desc'
    desc.textContent = entry.description

    body.append(title, desc)
    li.append(num, badge, body)
    list.append(li)
  }

  document.querySelector('main').hidden = false
  document.getElementById('content').scrollTop = 0
  document.body.classList.add('visible')
  document.getElementById('dialog').focus()
}

let received = false
const unsubscribe = api.subscribe((state) => {
  received = true
  render(state)
})
window.addEventListener('pagehide', unsubscribe, { once: true })
void api.status().then((state) => {
  if (!received) render(state)
})
