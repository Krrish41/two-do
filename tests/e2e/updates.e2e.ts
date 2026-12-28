import { createReadStream, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { newPage, sleep, useBrowser } from './people'

useBrowser()

const DIST = process.env.E2E_DIST ?? 'dist'
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

let isSecondVersion = false
let isDown = false
let server: Server
let address = ''

/** The built app in a folder, like on GitHub Pages. The second version differs only in its title. */
beforeAll(async () => {
  server = createServer((request, response) => {
    const file = (request.url ?? '').replace(/^\/two-do\//, '').split('?')[0] || 'index.html'
    if (isDown) return void request.destroy()
    response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
    if (file !== 'sw.js' && file !== 'index.html') {
      return void createReadStream(join(DIST, file))
        .on('error', () => response.writeHead(404).end())
        .pipe(response)
    }
    const source = readFileSync(join(DIST, file), 'utf8')
    response.end(
      isSecondVersion
        ? source.replace('<title>Two-Do</title>', '<title>Second version</title>').replace('const VERSION = "', 'const VERSION = "2-')
        : source
    )
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/two-do/`
})
afterAll(() => server.close())

it('the app starts without the server, and says when there is a new version', async () => {
  const page = await newPage()
  const text = () => page.evaluate(() => document.body.innerText)
  const getCaches = () => page.evaluate(() => caches.keys())

  await page.goto(address)
  await page.evaluate(async () => void (await caches.open('another-app')))
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  expect(await text()).not.toContain('new version')

  isDown = true
  await page.goto('about:blank')
  await page.goto(address)
  await expect.poll(text).toMatch(/Partner A|Today/) // without a database this is the demo
  const [firstCache] = (await getCaches()).filter((name) => name.startsWith('two-do-'))

  isDown = false
  isSecondVersion = true
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(text).toContain('A new version of Two-Do is ready.')
  expect(await page.title()).toBe('Two-Do')

  await Promise.all([
    page.waitForNavigation(),
    page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Reload')?.click()),
  ])
  expect(await page.title()).toBe('Second version')
  await sleep(500)
  const names = await getCaches()
  expect(names).toContain('another-app')
  expect(names).not.toContain(firstCache)
  expect(names).toHaveLength(2)
  await page.browserContext().close()
})
