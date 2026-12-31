import { execFileSync, execSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { preview } from 'vite'
import type { TestProject } from 'vitest/node'

export const PASSWORD = 'test-password-1'

export interface E2eContext {
  siteUrl: string
  apiUrl: string
  anonKey: string
  serviceKey: string
  userIds: { a: string; b: string; outsider: string }
}

declare module 'vitest' {
  export interface ProvidedContext {
    e2e: E2eContext
  }
}

const CONTAINER = 'supabase_db_two-do-test'
const MIGRATIONS = 'supabase/migrations'

const runSql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'], {
    input: sql,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

function readStatus(): Record<string, string> {
  try {
    const output = execSync('npx --yes supabase@3 status -o env --workdir tests/e2e', { stdio: ['ignore', 'pipe', 'ignore'] })
    return Object.fromEntries([...output.toString().matchAll(/^(\w+)="?([^"\r\n]*)"?/gm)].map((m) => [m[1], m[2]]))
  } catch {
    throw new Error('The test database is not running. Start Docker, then run "npm run e2e:start".')
  }
}

/** Right after the set-up Docker sometimes does not pass requests on for up to a minute. */
async function waitForApi(url: string, key: string) {
  const giveUpAt = Date.now() + 90_000
  while (Date.now() < giveUpAt) {
    try {
      const answer = await fetch(`${url}/rest/v1/tasks?limit=1`, { headers: { apikey: key }, signal: AbortSignal.timeout(2000) })
      if (answer.ok) return
    } catch {
      // Not yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new Error('The test database does not answer. Run "npm run e2e:stop" and "npm run e2e:start".')
}

/**
 * The live service looks once a minute which tables there are. If it does so while they are made anew here, it finds
 * none and passes nothing on until the next time.
 */
async function waitForLiveChanges(admin: SupabaseClient) {
  let hasArrived = false
  const channel = admin
    .channel('set-up')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'folders' }, () => (hasArrived = true))
    .subscribe()
  const giveUpAt = Date.now() + 90_000
  while (!hasArrived) {
    if (Date.now() > giveUpAt) throw new Error('The test database passes on no live changes. Run "npm run e2e:stop" and "npm run e2e:start".')
    await admin.from('folders').insert({ name: 'Set-up' }).throwOnError()
    await admin.from('folders').delete().eq('name', 'Set-up').throwOnError()
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  await admin.removeChannel(channel)
  await admin.realtime.disconnect() // or the test run does not end by itself
}

/** Empties the test database, sets it up the way the README describes and serves the built app. */
export default async function setup(project: TestProject) {
  const status = readStatus()
  const apiUrl = status.API_URL
  if (!apiUrl?.startsWith('http://127.0.0.1:')) throw new Error(`Refusing to use ${apiUrl}: tests only run on this computer`)

  runSql(`
    drop table if exists public.note_tags, public.tags, public.notes, public.tasks, public.folders, public.authorized_users cascade;
    delete from auth.users;
  `)

  const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const createUser = async (name: string) => {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${name}@test.local`,
      password: PASSWORD,
      email_confirm: true,
    })
    if (error) throw error
    return data.user.id
  }
  const userIds = { a: await createUser('a'), b: await createUser('b'), outsider: await createUser('outsider') }

  for (const file of readdirSync(MIGRATIONS).sort()) {
    runSql(
      readFileSync(join(MIGRATIONS, file), 'utf8')
        .replace('00000000-0000-0000-0000-000000000001', userIds.a)
        .replace('00000000-0000-0000-0000-000000000002', userIds.b)
    )
  }
  runSql("notify pgrst, 'reload schema'")
  await waitForApi(apiUrl, status.SERVICE_ROLE_KEY)
  await waitForLiveChanges(admin)

  const server = await preview({
    build: { outDir: process.env.E2E_DIST ?? 'dist' },
    preview: { host: '127.0.0.1', port: 4790 },
    logLevel: 'error',
  })
  const siteUrl = server.resolvedUrls?.local[0]
  if (!siteUrl) throw new Error('The built app could not be served')

  project.provide('e2e', { siteUrl, apiUrl, anonKey: status.ANON_KEY, serviceKey: status.SERVICE_ROLE_KEY, userIds })
  return () => server.close()
}
