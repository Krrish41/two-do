import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import { keepAppOnDevice } from './lib/appUpdates'
import { isDemoVisit } from './lib/demo'
import '@fontsource-variable/inter/wght.css'
import './styles/globals.css'

import { useAuthStore } from './stores/authStore'
import { useNoteStore } from './stores/noteStore'
import { useTaskStore } from './stores/taskStore'

if (import.meta.env.DEV) {
  // For looking into the stores from the browser's console
  Object.assign(window, { useAuthStore, useNoteStore, useTaskStore })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>
)

if (!isDemoVisit) keepAppOnDevice()
