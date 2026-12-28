import React, { Suspense, useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { TodayPage } from './pages/TodayPage'
import { TasksPage } from './pages/TasksPage'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { Toaster } from './components/common/Toaster'
import { Sidebar } from './components/layout/Sidebar'
import { MobileNav } from './components/layout/MobileNav'
import { useAuth } from './hooks/useAuth'
import { useBackButton } from './hooks/useOverlay'
import { useRealtimeSync } from './hooks/useRealtimeSync'
import { useShortcuts } from './hooks/useShortcuts'
import { useUnsavedText } from './hooks/useUnsavedText'
import { isSupabaseConfigured } from './lib/supabaseClient'
import { lazyWithReload } from './lib/lazyWithReload'
import { clearUnsavedText } from './lib/unsavedText'
import { useNoteStore } from './stores/noteStore'
import { useTaskStore } from './stores/taskStore'

const LoginPage = lazyWithReload(() => import('./pages/LoginPage'), 'LoginPage')
const NotesPage = lazyWithReload(() => import('./pages/NotesPage'), 'NotesPage')
const MenuPage = lazyWithReload(() => import('./pages/MenuPage'), 'MenuPage')
const RecycleBinPage = lazyWithReload(() => import('./pages/RecycleBinPage'), 'RecycleBinPage')
const TaskDetailSheet = lazyWithReload(() => import('./components/tasks/TaskDetailSheet'), 'TaskDetailSheet')
const NoteEditor = lazyWithReload(() => import('./components/notes/NoteEditor'), 'NoteEditor')

/** Fetch the remaining parts once the first page is up, so opening them later is instant. */
function usePreloadWhenIdle() {
  useEffect(() => {
    const preload = () =>
      [TaskDetailSheet, NotesPage, NoteEditor, MenuPage, RecycleBinPage].forEach((part) => part.preload())
    // Safari has no requestIdleCallback
    if (!('requestIdleCallback' in window)) {
      const timer = setTimeout(preload, 2000)
      return () => clearTimeout(timer)
    }
    const handle = window.requestIdleCallback(preload, { timeout: 4000 })
    return () => window.cancelIdleCallback(handle)
  }, [])
}

/** Stays true after the first time, so a closed layer can still play its exit animation. */
function useHasBeen(condition: boolean): boolean {
  const [hasBeen, setHasBeen] = useState(condition)
  if (condition && !hasBeen) setHasBeen(true)
  return hasBeen
}

const Overlays: React.FC = () => {
  const needsTaskSheet = useHasBeen(useTaskStore((s) => s.selectedTaskId !== null))
  const needsNoteEditor = useHasBeen(useNoteStore((s) => s.selectedNoteId !== null))

  return (
    <Suspense fallback={null}>
      {needsTaskSheet && <TaskDetailSheet />}
      {needsNoteEditor && <NoteEditor />}
    </Suspense>
  )
}

const Workspace: React.FC = () => {
  const location = useLocation()

  useRealtimeSync()
  useUnsavedText()
  useShortcuts()
  useBackButton()
  usePreloadWhenIdle()

  // Start every page at the top
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    document.querySelector('main')?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [location.pathname])

  return (
    <div className="flex flex-col md:flex-row min-h-screen max-w-[1600px] mx-auto w-full relative">
      {/* Desktop/Tablet Sidebar (hidden on mobile, static on desktop) */}
      <Sidebar />

      {/* Main Workspace View */}
      <main className="flex-1 px-0 pt-0 pb-4 sm:p-6 md:p-8 mb-24 md:mb-4 overflow-x-clip md:overflow-y-auto max-w-full">
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Navigate to="/today" replace />} />
            <Route path="/today" element={<TodayPage />} />
            <Route path="/tasks" element={<TasksPage key="tasks-all" viewType="all" />} />
            <Route path="/important" element={<TasksPage key="tasks-important" viewType="important" />} />
            <Route path="/completed" element={<TasksPage key="tasks-completed" viewType="completed" />} />
            <Route path="/bucket-list" element={<TasksPage key="tasks-bucket" viewType="bucket-list" />} />
            <Route path="/folder/:folderId" element={<TasksPage key="tasks-folder" viewType="folder" />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/recycle-bin" element={<RecycleBinPage />} />
            <Route path="/menu" element={<MenuPage />} />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
        </Suspense>
      </main>

      {/* Mobile Bottom Navigation Bar (5 tabs: Today, Tasks, Notes, Bucket, Menu) */}
      <MobileNav />

      {/* Global Modals & Slide-Overs */}
      <Overlays />
    </div>
  )
}

const LoadingScreen: React.FC = () => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-4">
    <img src="./logo.svg" alt="Two-Do" className="w-14 h-14 animate-pulse drop-shadow-md" />
    <p className="text-xs font-semibold text-ink-muted">Loading private workspace...</p>
  </div>
)

export const App: React.FC = () => {
  const { loading, userId } = useAuth()

  // Runs as soon as the user is known, in parallel with loading the two profiles
  useEffect(() => {
    if (!userId) return
    void useTaskStore.getState().fetchTasks()
    void useNoteStore.getState().fetchNotes()
    // Leave nothing behind for whoever signs in next
    return () => {
      useTaskStore.getState().reset()
      useNoteStore.getState().reset()
      clearUnsavedText()
    }
  }, [userId])

  const content = () => {
    if (loading) return <LoadingScreen />
    if (userId) return <Workspace />
    if (!isSupabaseConfigured) return <LoadingScreen />
    return (
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    )
  }

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        {content()}
        <Toaster />
      </MotionConfig>
    </ErrorBoundary>
  )
}

export default App
