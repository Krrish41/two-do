/**
 * The address with `?demo` shows the app with sample lists, for visitors without an account. This is decided once, when
 * the page loads. Going into the demo and leaving it load the page again, so nothing of the one is left in the memory
 * of the other. A person can be signed in on the same browser: the demo gets no connection to the server
 * (supabaseClient.ts) and no access to what the browser keeps (storage.ts).
 */
export const isDemoVisit = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo')

export const openDemo = () => window.location.assign('?demo#/today')

/** Whoever is signed in here comes back to their own lists, everybody else to the login page. */
export const leaveDemo = () => window.location.assign(`${window.location.pathname}#/login`)
