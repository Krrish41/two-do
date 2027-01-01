# Two-Do

A private task and notes workspace for two people. Tasks and rich-text notes live side by side, each item records who created it, and the database only lets the two allow-listed accounts read or write anything.

**Live:** https://krrish41.github.io/two-do/ (only the two authorised accounts can sign in. Everybody else can look around in the [demo](https://krrish41.github.io/two-do/?demo), see [Demo mode](#demo-mode).)

![The tasks of today in the light theme beside a note for a weekend trip in the dark theme](public/preview.jpg)

| Today | All tasks | Notes |
| :---: | :---: | :---: |
| ![Today view](docs/screenshots/today.png) | ![Task list](docs/screenshots/tasks.png) | ![Notes](docs/screenshots/notes.png) |

*All pictures show the app with made-up sample data.*

## Features

**Tasks**
- Subtasks, four priority levels, due dates and folders
- A shared "Bucket List" for things without a date
- Drag-and-drop reordering (`@dnd-kit`)
- Repeating tasks (daily, weekly, monthly): completing one adds the next, with its subtasks. Unticking it on the same device, before the app is closed, takes the next one back, unless somebody has worked on that already. A task for the 31st is due on the last day of shorter months
- Today lists what is due, what is planned for the day and what is overdue. Any task can be planned for today
- Deleting shows an Undo button

**Notes**
- Rich-text editor (Tiptap): headings, lists, checklists, blockquotes, code, highlights
- Colour-coded notes, tags and pinning
- Saved while typing and when the app goes to the background
- Search by title, text or `#tag`

**Tasks and notes together**
- Folders hold both. Name, icon and colour can be changed, and the page of a folder leads to its notes
- Web addresses in notes and task descriptions open with a click

**Two-person model**
- Live sync (Supabase Realtime): changes made by one person appear on the other's screen without a reload
- Both can write in the same note at the same time, or one of them without a connection: the texts are merged, and nothing that either of them wrote is replaced
- Every task and note shows who created it, with an avatar; filter tabs switch between All, Partner A and Partner B
- Soft delete with a Recycle Bin (restore or permanently delete)

**Without a connection**
- After the first visit the app opens at once from this device, also offline, and then loads what is new
- Everything can be changed offline. The changes are kept, even if the app is closed, and sent when the connection is back
- When a new version is published, an open app offers to reload

**Other**
- Changes show at once and are taken back, with a message, if the server refuses them
- A list that could not be loaded says so and can be loaded again. A damaged task or note leaves the others alone
- Keyboard: `n` starts a new task or note, `/` goes to search, `Esc` closes the open window
- The back button closes an open window first, then goes back a page
- A light and a dark theme, both in lavender. Two overlapping discs lie behind every page, one for each person, and the chosen person's disc comes to the front
- Scheduled GitHub Action that pings the database every 3 days so a free-tier Supabase project does not pause

## Tech stack

| Area | Choice |
| :--- | :--- |
| UI | React 18, TypeScript, Vite 6 |
| Styling and motion | Tailwind CSS 3.4, Framer Motion |
| State | Zustand 5 (auth, tasks, notes, filters, theme, toast stores) |
| Routing | React Router 7 with `HashRouter` (required for static hosting on GitHub Pages) |
| Editor and drag-and-drop | Tiptap 2, `@dnd-kit` |
| Backend | Supabase: PostgreSQL, Auth, Row Level Security, Realtime |
| CI/CD | GitHub Actions, GitHub Pages |

## How access control works

- All tables have Row Level Security enabled. Policies call a `SECURITY DEFINER` function, `is_authorized()`, which checks the caller's id against the `authorized_users` table.
- An unauthenticated or non-allow-listed request receives an empty result instead of data.
- The Supabase `anon` key is shipped in the client bundle by design; it is a public identifier and grants nothing without a matching RLS policy.
- For the offline start, the tasks and notes are also stored in the browser. Signing out deletes them from that device.
- Recommended: also disable public sign-ups in Supabase Authentication settings.

## Getting started

### Demo mode

"Look around first" on the sign-in page, or the address with `?demo`, opens the app with made-up lists and two made-up people (Partner A and Partner B). Everything can be tried out, and nothing is saved: a reload starts again. The demo never contacts the database, and it does not touch what the browser keeps for somebody who is signed in there.

Without Supabase credentials, a copy on your own computer always starts in demo mode:

```bash
git clone https://github.com/Krrish41/two-do.git
cd two-do
npm install
npm run dev        # http://localhost:5173
```

### Run against your own Supabase project

1. Create a Supabase project and two users under Authentication > Users. Copy each user's **User UID**.
2. In the SQL editor, run the files in `supabase/migrations/` in order. Before running `0003_seed_authorized_users.sql`, replace the two placeholder UUIDs and the display names with your own.
3. Create `.env` in the project root:
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-anon-key>
   ```
4. `npm run dev`

Other scripts: `npm run build` (type-check and production build into `dist/`) and `npm run preview`.

### Tests

| Command | What it checks |
| :--- | :--- |
| `npm test` | Unit tests of the logic and the stores. Takes a few seconds and also runs before each deployment |
| `npm run e2e` | Two people signed in side by side in real browsers, on a real Supabase: access rules, live sync, working offline and closing the app before everything is sent, expired logins, new versions of the app, both writing in one note, phone use, and unusual cases such as a wrong clock, a very large note or both doing the same thing at once. Lists that cannot be loaded and damaged rows. That the demo changes nothing of a signed-in person. Also that nothing jumps while scrolling, switching folders or saving |
| `npm run e2e:random` | Three devices do random things, partly without a connection. Afterwards all must show the same as a device that signs in for the first time. Takes a minute and is different every time |

`npm run e2e` needs Docker and an installed Chrome or Edge. Its database runs on your own computer, is set up from `supabase/migrations/` and is emptied at the start of each run. The live project is never used.

```bash
npm run e2e:start   # once; the first time downloads images of about 4 GB
npm run e2e         # takes about 4 minutes
npm run e2e:random  # not at the same time as the one above
npm run e2e:stop    # removes the test database
```

The containers are called `supabase_*_two-do-test` and use the ports 54321 (API) and 54322 (Postgres). The tests serve the built app on port 4790. A random run that fails names its seed. `RANDOM_SEED` repeats it, `RANDOM_STEPS` makes it longer.

### Database migrations

| File | Purpose |
| :--- | :--- |
| `0001_init_schema.sql` | Core tables: authorized users, folders, tags, tasks, notes, note-tag links |
| `0002_rls_policies.sql` | Row Level Security policies and the `is_authorized()` function |
| `0003_seed_authorized_users.sql` | Allow-list seed (template: add your own user IDs) |
| `0004_v2_features.sql` | Recycle Bin for notes, folder icons and colours, folders for tasks, the Bucket List |
| `0005_v3_consistency.sql` | Fixed internal name (slug) for the Bucket List |
| `0006_v4_tasks_soft_delete.sql` | Recycle Bin for tasks |
| `0007_private_names.sql` | Only the two people can read the table with their names |

## Project structure

```text
.github/workflows/   deploy.yml (test, build and publish to Pages), supabase-keepalive.yml
docs/screenshots/    images used in this README
offline/             service worker that serves the app from the device, and the Vite plugin that builds it
src/
  components/        common, glass (UI primitives), icons, layout, notes, tasks
  hooks/             sign-in, loading, live sync, autosave, filters, keyboard shortcuts, open windows, current day
  lib/               Supabase client, DB types, priorities, date, recurrence, link and search logic, write queue, outbox and copy of the data on the device, drafts and merging of notes
  pages/             Today, Tasks, Notes, RecycleBin, Login, Menu
  stores/            Zustand stores: auth, task, note, connection, filter/sort, theme, toast
tests/e2e/           tests with two people on a local Supabase, with the config of that database
supabase/migrations/ ordered SQL migrations
```

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`: install with `npm ci`, run the tests, build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` taken from repository secrets, then publish `dist/` to GitHub Pages.

## Known limitations

- The first sign-in on a device needs a connection.
- In a browser that blocks all data of websites the app works, but it forgets the login and what was not sent yet when it is closed.
- If one person deletes something for good while the other changes it offline, the deletion wins and the other person gets a message.
- If both change the same title or the same task description at the same moment, the last save wins. The text of notes is merged.
- Long lists draw only what is near the screen, so Ctrl+F of the browser does not find everything. The search of the app does.
- GitHub switches scheduled workflows off when a public repository had no commit for 60 days. After that, `supabase-keepalive.yml` has to be switched on again in the Actions tab.
- The tests in `tests/e2e` run on a developer's computer, not in GitHub Actions.

## Licence

[MIT](LICENSE)