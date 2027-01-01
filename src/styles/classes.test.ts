import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import postcss from 'postcss'
import tailwindcss, { type Config } from 'tailwindcss'
import { expect, it } from 'vitest'

const SOURCE = join(__dirname, '..')

const COLOR_PROPERTIES = 'bg|text|border|ring|fill|stroke|from|via|to|divide|outline|decoration|placeholder|accent|caret'
const OWN_COLORS = 'bg|ink|accent|on-accent|raised|surface|field|count|on-count|glass|lavender|skyblue|blossom|mint|amber'
const COLOR_CLASS = new RegExp(`(?<![\\w/-])(?:${COLOR_PROPERTIES})-(?:${OWN_COLORS})(?:-[a-z0-9-]+)?(?:/\\d+)?(?![\\w/-])`, 'g')

it('every class with a color of the app has an effect', async () => {
  const files = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.tsx'))
  const used = new Set(files.flatMap((name) => readFileSync(join(SOURCE, name), 'utf8').match(COLOR_CLASS) ?? []))
  expect(used.size).toBeGreaterThan(30)

  const configFile = pathToFileURL(join(SOURCE, '../tailwind.config.js')).href
  const { default: config } = (await import(configFile)) as { default: Config }
  // Only these classes. Looking for all of them in the whole app takes too long on a busy computer.
  const tailwind = tailwindcss({ ...config, content: [{ raw: [...used].join(' ') }] })
  // Tailwind leaves out what it does not know, without a word. The element then simply has no color.
  const { css } = await postcss([tailwind]).process('@tailwind utilities', { from: undefined })
  const rules = css.replace(/\\/g, '')
  expect([...used].filter((name) => !rules.includes(name))).toEqual([])
})
