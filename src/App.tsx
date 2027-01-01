import React, { Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import { TodayPage } from './pages/TodayPage'
import { TasksPage } from './pages/TasksPage'
import { EmptyState } from './components/common/EmptyState'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { Toaster } from './components/common/Toaster'
import { GlassButton } from './components/glass/GlassButton'
import { Sidebar } from './components/layout/Sidebar'
import { MobileNav } from './components/layout/MobileNav'
import { PageDiscs } from './components/layout/PageDiscs'
import { useAuth } from './hooks/useAuth'
import { useHasSidebar } from './hooks/useHasSidebar'
import { useBackButton } from './hooks/useOverlay'
import { useRealtimeSync } from './hooks/useRealtimeSync'
import { useShortcuts } from './hooks/useShortcuts'
import { useUnsavedText } from './hooks/useUnsavedText'
import { useWorkspaceData } from './hooks/useWorkspaceData'
import { isSupabaseConfigured } from './lib/supabaseClient'
import { lazyWithReload } from './lib/lazyWithReload'
import { useNoteStore } from './stores/noteStore'
import { useTaskStore } from './stores/taskStore'
import { showToast } from './stores/toastStore'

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

const reload = () => window.location.reload()

/** A window that cannot be drawn closes, and the page behind it goes on working. */
function closeBrokenWindow(name: 'task' | 'note') {
  if (name === 'task') useTaskStore.getState().setSelectedTaskId(null)
  else useNoteStore.getState().setSelectedNoteId(null)
  showToast({
    message: `This ${name} couldn't be opened.`,
    tone: 'error',
    action: { label: 'Reload', onClick: reload },
  })
}

const Overlays: React.FC = () => {
  const taskId = useTaskStore((s) => s.selectedTaskId)
  const noteId = useNoteStore((s) => s.selectedNoteId)
  const needsTaskSheet = useHasBeen(taskId !== null)
  const needsNoteEditor = useHasBeen(noteId !== null)

  return (
    <Suspense fallback={null}>
      {needsTaskSheet && (
        <ErrorBoundary resetKey={taskId} fallback={null} onError={() => closeBrokenWindow('task')}>
          <TaskDetailSheet />
        </ErrorBoundary>
      )}
      {needsNoteEditor && (
        <ErrorBoundary resetKey={noteId} fallback={null} onError={() => closeBrokenWindow('note')}>
          <NoteEditor />
        </ErrorBoundary>
      )}
    </Suspense>
  )
}

/** The way to the other pages stays open. */
const BrokenPage: React.FC = () => (
  <EmptyState
    icon={<AlertCircle size={32} />}
    title="This page couldn't be opened"
    text="Your saved tasks and notes are safe. Reload to continue."
  >
    <GlassButton onClick={reload}>Reload</GlassButton>
  </EmptyState>
)

/** Another folder is another page: its search and tabs start fresh, and its list is there in one step. */
const FolderPage: React.FC = () => {
  const { folderId } = useParams()
  return <TasksPage key={folderId} viewType="folder" />
}

/** Only phones need this page. Beside the sidebar everything on it would be there twice. */
const MenuRoute: React.FC = () => (useHasSidebar() ? <Navigate to="/today" replace /> : <MenuPage />)

const Workspace: React.FC = () => {
  const location = useLocation()

  useRealtimeSync()
  useUnsavedText()
  useShortcuts()
  useBackButton()
  usePreloadWhenIdle()

  // Start every page at the top. Before it is drawn, or it would show up in the wrong place for a moment.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    document.querySelector('main')?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [location.pathname])

  return (
    <div className="flex flex-col md:flex-row min-h-screen max-w-[1600px] mx-auto w-full relative">
      {/* Desktop/Tablet Sidebar (hidden on mobile, static on desktop) */}
      <Sidebar />

      {/* Main Workspace View */}
      <main className="flex-1 min-w-0 px-0 pt-0 pb-4 sm:p-6 md:p-8 mb-24 md:mb-4 overflow-x-clip md:overflow-y-auto max-w-full">
        <Suspense fallback={null}>
          <ErrorBoundary resetKey={location.pathname} fallback={<BrokenPage />}>
            <Routes>
              <Route path="/" element={<Navigate to="/today" replace />} />
              <Route path="/today" element={<TodayPage />} />
              <Route path="/tasks" element={<TasksPage key="tasks-all" viewType="all" />} />
              <Route path="/important" element={<TasksPage key="tasks-important" viewType="important" />} />
              <Route path="/completed" element={<TasksPage key="tasks-completed" viewType="completed" />} />
              <Route path="/bucket-list" element={<TasksPage key="tasks-bucket" viewType="bucket-list" />} />
              <Route path="/folder/:folderId" element={<FolderPage />} />
              <Route path="/notes" element={<NotesPage />} />
              <Route path="/recycle-bin" element={<RecycleBinPage />} />
              <Route path="/menu" element={<MenuRoute />} />
              <Route path="*" element={<Navigate to="/today" replace />} />
            </Routes>
          </ErrorBoundary>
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
    <p className="text-xs font-semibold text-ink-muted">Loading your tasks and notes...</p>
  </div>
)

export const App: React.FC = () => {
  const { loading, userId } = useAuth()
  const isReady = useWorkspaceData(userId)

  const content = () => {
    if (loading || (userId && !isReady)) return <LoadingScreen />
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
      <PageDiscs />
      {content()}
      <Toaster />
    </ErrorBoundary>
  )
}

export default App
