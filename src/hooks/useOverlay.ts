import { useEffect, useRef, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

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

// Every open layer has a step of its own in the browser history, so the back button of a phone closes the
// layer and not the page behind it. A step stays when its layer is closed in another way: the next layer
// uses it again, and going back skips it.
interface HistoryStep {
  page: string
  /** 0 for the page itself, 1 for the first layer on it */
  depth: number
}

function readStep(): HistoryStep {
  // justified: history.state is `any`. The router writes idx, addStep writes layer.
  const state = window.history.state as { idx?: number | null; layer?: number } | null
  return { page: `${state?.idx ?? ''} ${window.location.hash}`, depth: state?.layer ?? 0 }
}

let step: HistoryStep = { page: '', depth: 0 }

function addStep() {
  if (readStep().depth < layers.length) {
    window.history.pushState({ idx: null, ...window.history.state, layer: layers.length }, '')
  }
  step = readStep()
}

function handlePopState() {
  const previous = step
  step = readStep()
  if (step.page !== previous.page) {
    ;[...layers].reverse().forEach((close) => close())
    return
  }
  const isForward = step.depth > previous.depth
  if (layers.length === 0) {
    if (isForward) window.history.forward()
    else window.history.back()
  } else if (!isForward) {
    layers[layers.length - 1]()
  }
}

/** Lets the back button close open layers. Mount this once, inside the router. */
export function useBackButton() {
  const location = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    if (navigationType !== 'POP') step = readStep()
  }, [location, navigationType])

  useEffect(() => {
    step = readStep()
    // Capture: this has to run before the router handles the same event
    window.addEventListener('popstate', handlePopState, { capture: true })
    return () => window.removeEventListener('popstate', handlePopState, { capture: true })
  }, [])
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
    addStep()
    return () => {
      layers.splice(layers.indexOf(layer), 1)
      if (layers.length === 0) window.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen])
}

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'

// Open dialogs. The page behind them does not scroll along.
let openDialogs = 0

function holdPage(change: 1 | -1) {
  openDialogs += change
  document.documentElement.style.overflow = openDialogs > 0 ? 'hidden' : ''
}

/**
 * Behaviour of a dialog: the page behind it stands still, Escape closes it, Tab stays inside, and focus goes
 * back to where it was afterwards. Put the returned ref on the dialog panel together with tabIndex={-1}.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(isOpen: boolean, onClose: () => void): RefObject<T> {
  const panelRef = useRef<T>(null)
  useEscapeKey(isOpen, onClose)

  useEffect(() => {
    if (!isOpen) return
    holdPage(1)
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
      holdPage(-1)
      document.removeEventListener('keydown', keepFocusInside)
      if (openedFrom instanceof HTMLElement && openedFrom.isConnected) openedFrom.focus({ preventScroll: true })
    }
  }, [isOpen])

  return panelRef
}
