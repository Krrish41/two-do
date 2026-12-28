import { showToast } from '../stores/toastStore'

async function register() {
  const { serviceWorker } = navigator
  // On the very first visit nothing is replaced
  if (serviceWorker.controller) {
    serviceWorker.addEventListener(
      'controllerchange',
      () =>
        showToast({
          message: 'A new version of Two-Do is ready.',
          action: { label: 'Reload', onClick: () => window.location.reload() },
        }),
      { once: true }
    )
  }

  try {
    const registration = await serviceWorker.register('./sw.js')
    // On a phone the app can stay open for days
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {}) // offline
    })
  } catch (error) {
    console.warn('The app cannot be used without a connection in this browser:', error)
  }
}

/** Keeps the app itself on this device (offline/sw.js) and says when a new version has arrived. */
export function keepAppOnDevice() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  // Not before the page is ready: the files for later must not compete with the ones needed now
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', () => void register(), { once: true })
}
