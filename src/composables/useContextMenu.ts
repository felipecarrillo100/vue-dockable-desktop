import { getCurrentScope, onScopeDispose } from 'vue'
import type { ContextMenuItem, ShowContextMenuOptions } from '../core/contextMenu'
import { usePanel } from './usePanel'
import { usePanelWindowIfAny } from './usePanelWindow'
import { useWorkspace } from './useWorkspace'

/**
 * Open a context menu from anywhere.
 *
 * ```ts
 * const showMenu = useContextMenu()
 * showMenu({ event, items: [{ label: 'Rename', action: rename }] })
 * ```
 *
 * Works wherever `useWorkspace()` works, including outside the component tree — the menu
 * request is state, and `<VddContextMenu>` renders what is pending.
 *
 * Called in a panel (or in a managed widget's content), a menu opened from a position, with no
 * `event`, opens in the window that panel is in (1.15.0): a map or a chart hands its own
 * context-menu hook a position only. The window is read when the menu is shown, so a function
 * kept for the panel's whole life follows the panel into its own window and back.
 */
export function useContextMenu(): (options: ShowContextMenuOptions) => void {
  const ws = useWorkspace()
  const here = usePanelWindowIfAny()
  return (options) => {
    const panelDocument = options.event || options.document ? undefined : here?.document
    ws.showContextMenu(panelDocument ? { ...options, document: panelDocument } : options)
  }
}

/**
 * Contribute items to *this panel's* own context menu, from inside the panel.
 *
 * Pass a getter: it is read each time the menu opens, so items that enable, disable, check
 * or disappear with the panel's state need no extra wiring.
 *
 * ```ts
 * usePanelContextMenu(() => [
 *   { label: 'Save', action: save },
 *   { label: 'Revert', action: revert, disabled: !dirty.value },
 * ])
 * ```
 *
 * Registered in `setup` and disposed with the component — nothing to unsubscribe.
 */
export function usePanelContextMenu(items: () => ContextMenuItem[]): void {
  const ws = useWorkspace()
  const { id } = usePanel()
  if (id === 'standalone') {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        '[vue-dockable-desktop] usePanelContextMenu() was called outside a panel, so it did ' +
        'nothing. This is expected when a panel component is rendered standalone.',
      )
    }
    return
  }
  const off = ws.registerPanelMenu(id, items)
  if (getCurrentScope()) onScopeDispose(off)
}
