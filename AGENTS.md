# Two-Do: Secure Two-Person To-Do & Notes App

Two-Do is a collaborative, ultra-refined productivity web application designed specifically for a private authorized pair. It combines Apple-inspired glassmorphism aesthetics with real-time bidirectional synchronization, structured task management (Today, subtasks, recurrence, priorities, and drag-and-drop ordering), and rich-text note taking with Tiptap. The application is designed to be hosted as a static site on GitHub Pages with Supabase serving as the Postgres database, authentication provider, and real-time engine.

## Tech Stack
- **Frontend Framework**: React 18 + TypeScript + Vite
- **Routing**: React Router in Hash mode (`HashRouter` for GitHub Pages static hosting compatibility)
- **Styling**: Tailwind CSS (custom Apple Glassy tokens and glassmorphism utilities)
- **State Management**: Zustand (modular domain stores for Auth, Tasks, Notes with optimistic updates)
- **Animations & Micro-interactions**: Framer Motion (spring-based transitions)
- **Drag and Drop**: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Rich Text Editing**: Tiptap Editor (`@tiptap/react`, `@tiptap/starter-kit`, extensions)
- **Icons**: Lucide React
- **Date Handling**: `date-fns`
- **Backend & Database**: Supabase (PostgreSQL, Supabase Auth, Realtime Postgres Changes)
- **Deployment**: GitHub Actions -> GitHub Pages

## Non-Negotiable Security Rule
**Supabase's anon key being visible in the built JS bundle is expected and safe.**
The anon key identifies the Supabase project, not a privileged user. All access control, isolation, and security boundaries live entirely in PostgreSQL Row Level Security (RLS) via the `is_authorized()` security definer function checking against the `authorized_users` allowlist. Never attempt to proxy, obfuscate, or "hide" the anon key. No public sign-ups are permitted in the application UI or database.

## Easy on Graphics Card, Processor and Battery
- An open app that nobody touches must not draw anything: no endless animations. `tests/e2e/edge.e2e.ts` checks this.
- `backdrop-blur` only on what floats over moving content (phone header, tab bar) and once behind an open window. Never on cards, on opaque surfaces or inside another blurred surface: it cannot be seen there but is calculated for every picture.
- Drawings that appear in every row are one element: a picture file or a single `path`.

## Nothing Jumps or Lags
- Never tie a height to the scroll position: the page height changes, which moves the page, which changes the height again. Use `opacity` and `transform`.
- The highlight behind a chosen tab or button is `SlidingHighlight`, not framer-motion's `layoutId`: that one waits until the new page or list is built. Navigation takes the page to highlight from `useActivePath`.
- What appears for a moment (tick, dot, counter, "Clear") must not push its neighbours away.
- A button that is only an icon: the icon has at least 16 px, on toolbars and window headers 18 to 20 px. Next to text 14 px is enough.
- `tests/e2e/movement.e2e.ts` checks the most important of this.

## Same Look Everywhere
- Every page is a `PageLayout`: same width, title and first row in the same place. Phones reach some pages through the menu (`isInMenu`). The menu page itself is for phones only, wider screens have the sidebar.
- Use the shared parts instead of new classes: `GlassButton` (`bar` 42 px in the row beside the title, `md`, `sm` 32 px), `ChoiceButton` (options in a window), `FilterChip` (folders, tags), `CountBadge`, `CreatorLabel`, `EmptyState`, `GlassModal`, `Backdrop`. Controls in one row have one height.
- White text lies on `bg-accent`. `lavender-accent` is for text and icons: in the dark theme it is too light behind white.
- A color from a CSS variable goes through `color()` in `tailwind.config.js`. Without it, classes like `bg-surface/60` have no effect. `src/styles/classes.test.ts` checks this.
- A control is offered only where it can change something. `useTaskFilters` says which filters count in which view, `PRIORITIES` in `src/lib/priorities.ts` is the only list of priorities. A choice that is still empty shows a grey placeholder (`GlassDropdown`, `GlassDatePicker`).
- The same words for the same thing: "New Folder", "New Tag", "Move to Bin" (can be restored), "Delete Forever" (cannot).
- No labels or sentences that say nothing, such as "Shared Workspace". The line below a title shows a count or a date.

## Before Every Commit
- `npm test` and `npm run build` must pass. After changes to stores, sync, login, saving or migrations also run `npm run e2e` and `npm run e2e:random`: two people in real browsers on a real local Supabase. Commands, ports and requirements are in `README.md` under "Tests".
- The test database belongs to this project only (containers `supabase_*_two-do-test`, ports 54321 and 54322). Other projects may run on the same computer: stop only these containers, with `npm run e2e:stop`.
- A push to `main` publishes the live site.
