/**
 * The window a context menu opens in when it is shown from a position, with no DOM event (1.15.0,
 * rdd 7.13.0's `PopOutMenuDocument.test.tsx`, MD1–MD3 and MD5 as XMD1–XMD3 and XMD5; MD4 is
 * rdd's adapter, which vdd doesn't have): a canvas library (a map, a chart) hands its menu hook a
 * position only. The pop-out is an `<iframe>`'s window, handed back by a stubbed `window.open`.
 *
 * XMD1: `useContextMenu()` in a panel: the panel's window, read when the menu is shown, so a
 *       function kept since the panel mounted follows it out and back; a managed widget's content
 *       the same, with its own window; outside a panel, the window the user is in
 * XMD2: `workspace.showContextMenu()` (no panel): the window the user is in, else the page
 * XMD3: `document`: wins over the event and over the panel; ignored once its window has closed
 * XMD5: without pop-outs nothing changes: the page
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { createWorkspace, useContextMenu, useFloatingWidgets } from '../../src'
import type { ShowContextMenuOptions, Workspace } from '../../src'
import VddDesktop from '../../src/components/VddDesktop.vue'
import VddPanelOverlay from '../../src/components/VddPanelOverlay.vue'
import VddContextMenu from '../../src/components/VddContextMenu.vue'

type AnyWindow = Window & typeof globalThis
type Show = (options: ShowContextMenuOptions) => void
interface Popup { win: AnyWindow; doc: Document; focused(on: boolean): void }
const frames: HTMLIFrameElement[] = []

function popup(): Popup {
  const frame = document.createElement('iframe')
  document.body.appendChild(frame)
  frames.push(frame)
  const win = frame.contentWindow as AnyWindow
  const doc = frame.contentDocument!
  let closed = false
  let focused = false
  // jsdom tears an iframe's document down on close(); a real pop-out's document stays readable.
  Object.defineProperty(win, 'closed', { get: () => closed, configurable: true })
  Object.defineProperty(win, 'close', { value: () => { closed = true }, configurable: true })
  Object.defineProperty(win, 'focus', { value: () => {}, configurable: true })
  // Whether the user is in this window, as the browser reports it.
  Object.defineProperty(doc, 'hasFocus', { value: () => focused, configurable: true })
  return { win, doc, focused(on) { focused = on } }
}

/** `show` as each kind of content got it in its setup: what a map keeps in its menu hook. */
const kept: { panel: Show | null; widget: Show | null; outside: Show | null } = { panel: null, widget: null, outside: null }
let widgets: ReturnType<typeof useFloatingWidgets> | null = null

const keep = (as: keyof typeof kept) => defineComponent({
  setup() { kept[as] = useContextMenu(); return () => null },
})
const KeepPanel = keep('panel')
const KeepWidget = keep('widget')
const KeepOutside = keep('outside')
const Grab = defineComponent({ setup() { widgets = useFloatingWidgets(); return () => null } })
const Panel = defineComponent({
  setup: () => () => h(VddPanelOverlay, null, { default: () => [h(KeepPanel), h(Grab)] }),
})

const wrappers: VueWrapper[] = []
const settle = async () => { await nextTick(); await nextTick() }

async function setup(popOut = true): Promise<Workspace> {
  const ws = createWorkspace({ popOut, panels: { c: { component: Panel, defaultOptions: { canPopOut: popOut } } } }) as unknown as Workspace
  wrappers.push(mount(defineComponent({
    setup: () => () => [h(KeepOutside), h(VddDesktop), h(VddContextMenu)],
  }), { global: { plugins: [ws] }, attachTo: document.body }) as VueWrapper)
  await settle()
  ws.openPanel('a', 'c')
  await settle()
  return ws
}
const popOutA = async (ws: Workspace): Promise<Popup> => {
  const p = popup()
  vi.spyOn(window, 'open').mockImplementation(() => p.win)
  expect(ws.popOutPanel('a')).toEqual({ ok: true })
  await settle()
  return p
}
const items = [{ label: 'One', action: () => {} }]
const at = { x: 5, y: 5, items }
const eventIn = (doc: Document) => ({ target: doc.body, clientX: 5, clientY: 5 }) as unknown as MouseEvent
const menuIn = (doc: Document) => doc.querySelector('.vdd-context-menu')
/** Shows a menu, says where it is ('page', 'popout' or 'none'), and closes it for the next one. */
const shownIn = async (ws: Workspace, p: Popup | null, open: () => void): Promise<string> => {
  open()
  await settle()
  const where = menuIn(document) ? 'page' : p && menuIn(p.doc) ? 'popout' : 'none'
  ws.closeContextMenu()
  await settle()
  return where
}

afterEach(() => {
  for (const w of wrappers.splice(0)) w.unmount()
  frames.splice(0).forEach(f => f.remove())
  widgets = null
  kept.panel = null; kept.widget = null; kept.outside = null
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe("XMD1: useContextMenu() from a position opens in the panel's window", () => {
  it('in the page while the panel is there', async () => {
    const ws = await setup()
    expect(await shownIn(ws, null, () => kept.panel!(at))).toBe('page')
  })

  it('in the pop-out while the panel is out, and in the page again once it is back: the function kept since setup', async () => {
    const ws = await setup()
    const show = kept.panel!
    const p = await popOutA(ws)
    // Whatever window the user is in: the panel's own decides.
    p.focused(false)
    expect(await shownIn(ws, p, () => show(at))).toBe('popout')

    ws.returnPanel('a')
    await settle()
    expect(await shownIn(ws, p, () => show(at))).toBe('page')
  })

  it("a managed widget's content: its own window when it is out, its owner panel's otherwise", async () => {
    const ws = await setup()
    widgets!.open('w', { title: 'W', component: KeepWidget, canPopOut: true, width: 200, height: 100 })
    await settle()
    const show = kept.widget!
    expect(await shownIn(ws, null, () => show(at))).toBe('page')

    // The widget alone goes out: its menu follows it, its owner panel's stays in the page.
    const w = popup()
    vi.spyOn(window, 'open').mockImplementation(() => w.win)
    expect(widgets!.popOut('w')).toEqual({ ok: true })
    await settle()
    expect(await shownIn(ws, w, () => show(at))).toBe('popout')
    expect(await shownIn(ws, w, () => kept.panel!(at))).toBe('page')
    ws.returnPanel(Object.keys(ws.state.panels).find(id => ws.state.panels[id]!.owner)!)
    await settle()
    expect(await shownIn(ws, w, () => show(at))).toBe('page')
  })

  it('outside a panel there is no panel window: the window the user is in', async () => {
    const ws = await setup()
    const p = await popOutA(ws)
    expect(await shownIn(ws, p, () => kept.outside!(at))).toBe('page')
    p.focused(true)
    expect(await shownIn(ws, p, () => kept.outside!(at))).toBe('popout')
  })
})

describe('XMD2: workspace.showContextMenu() from a position opens in the window the user is in', () => {
  it('the pop-out while it has focus, the page otherwise', async () => {
    const ws = await setup()
    const p = await popOutA(ws)
    p.focused(true)
    expect(await shownIn(ws, p, () => ws.showContextMenu(at))).toBe('popout')
    p.focused(false)
    expect(await shownIn(ws, p, () => ws.showContextMenu(at))).toBe('page')
  })
})

describe('XMD3: the document option', () => {
  it("wins over the event's target and over the panel's window", async () => {
    const ws = await setup()
    const p = await popOutA(ws)
    expect(await shownIn(ws, p, () => ws.showContextMenu({ event: eventIn(document), document: p.doc, items }))).toBe('popout')
    expect(await shownIn(ws, p, () => kept.panel!({ ...at, document }))).toBe('page')
  })

  it('is ignored once its window has closed: the page', async () => {
    const ws = await setup()
    const p = await popOutA(ws)
    ws.returnPanel('a')
    await settle()
    expect(await shownIn(ws, p, () => ws.showContextMenu({ ...at, document: p.doc }))).toBe('page')
  })
})

describe('XMD5: without pop-outs', () => {
  it('a menu from a position opens in the page, from a panel and from the workspace', async () => {
    const ws = await setup(false)
    expect(await shownIn(ws, null, () => kept.panel!(at))).toBe('page')
    expect(await shownIn(ws, null, () => ws.showContextMenu(at))).toBe('page')
  })
})
