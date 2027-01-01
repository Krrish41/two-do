import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

/** Pictures the app shows itself. The icons for the home screen are not needed offline. */
const PUBLIC_FILES = ['logo.svg', 'favicon.svg']

/** Code and styles, and of the font only the part for western European text. */
const isNeeded = (file: string) => /\.(js|css)$/.test(file) || /-latin-wght.*\.woff2$/.test(file)

/** Writes the service worker for the files of this build, see sw.js. */
export function offlinePlugin(): Plugin {
  let supabaseUrl = ''
  return {
    name: 'two-do-offline',
    apply: 'build',

    configResolved(config) {
      supabaseUrl = String(config.env.VITE_SUPABASE_URL ?? '').trim()
    },

    // The first request for data goes out faster when the connection is open already. The demo (src/lib/demo.ts) has no
    // server, so the page decides that itself.
    transformIndexHtml() {
      if (!/^https?:\/\//.test(supabaseUrl)) return
      const link = { rel: 'preconnect', href: new URL(supabaseUrl).origin, crossOrigin: 'anonymous' }
      const children = `if (!new URLSearchParams(location.search).has('demo')) document.head.append(Object.assign(document.createElement('link'), ${JSON.stringify(link)}))`
      return [{ tag: 'script', children, injectTo: 'head-prepend' }]
    },

    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html']
        if (page?.type !== 'asset') throw new Error('The service worker needs the finished index.html')
        const files = [...Object.keys(bundle).filter(isNeeded).sort(), ...PUBLIC_FILES]
        const values = { PAGE: String(page.source), FILES: files }

        const source = readFileSync('offline/sw.js', 'utf8')
        const hash = createHash('sha256').update(source).update(JSON.stringify(values))
        PUBLIC_FILES.forEach((file) => hash.update(readFileSync(`public/${file}`)))
        const constants = Object.entries({ VERSION: hash.digest('hex').slice(0, 10), ...values })
          .map(([name, value]) => `const ${name} = ${JSON.stringify(value)}`)
          .join('\n')
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: `${constants}\n${source}` })
      },
    },
  }
}
