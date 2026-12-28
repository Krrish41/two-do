import { useEffect, useRef, type RefObject } from 'react'

// Open layers, the top one last. Escape closes only the top one.
const layers: (() => void)[] = []

function handleEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  // Something else used this Escape already, such as cancelling a keyboard drag. The text editor
  // is the exception: it marks every Escape as handled without doing anything with it.
  const isInEditor = e.target instanceof HTMLElement && e.target.isContentEditable
  if (e.defaultPrevented && !isInEditor) return
  layers[layers.length - 1]?.()
}

export function isOverlayOpen(): boolean {
  return layers.length > 0
}

/** Calls `onEscape` when Escape is pressed while this is the top open layer. */
export function useEscapeKey(isOpen: boolean, onEscape: () => void) {
  const latest = useRef(onEscape)
  useEffect(() => {
    latest.current = onEscape
  })

  useEffect(() => {
    if (!isOpen) return
    const layer = () => latest.current()
    layers.push(layer)
    if (layers.length === 1) window.addEventListener('keydown', handleEscape)
    return () => {
      layers.splice(layers.indexOf(layer), 1)
      if (layers.length === 0) window.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen])
}

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'

/**
 * Keyboard behaviour of a dialog: Escape closes it, Tab stays inside, and focus goes back to where
 * it was afterwards. Put the returned ref on the dialog panel together with tabIndex={-1}.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(isOpen: boolean, onClose: () => void): RefObject<T> {
  const panelRef = useRef<T>(null)
  useEscapeKey(isOpen, onClose)

  useEffect(() => {
    if (!isOpen) return
    const openedFrom = document.activeElement
    const panel = panelRef.current
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true })

    const keepFocusInside = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel?.contains(document.activeElement)) return
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', keepFocusInside)

    return () => {
      document.removeEventListener('keydown', keepFocusInside)
      if (openedFrom instanceof HTMLElement && openedFrom.isConnected) openedFrom.focus({ preventScroll: true })
    }
  }, [isOpen])

  return panelRef
}
