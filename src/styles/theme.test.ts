import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getNoteLook, NOTE_COLOR_PRESETS } from '../lib/colors'

const ROOT = join(__dirname, '../..')
const read = (name: string) => readFileSync(join(ROOT, name), 'utf8')
const css = read('src/styles/globals.css')

function readTheme(selector: string): Record<string, string> {
  const block = css.split(`${selector} {`)[1].split('}')[0]
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]))
}

const themes = { light: readTheme(':root'), dark: readTheme(':root[data-theme="dark"]') }

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

describe.each(['light', 'dark'] as const)('the %s theme', (name) => {
  const theme = themes[name]

  const SURFACES = ['bg', 'raised', 'surface', 'field']

  it('has main writing that stands out and other writing that is easy to read on every surface', () => {
    for (const surface of SURFACES) {
      expect(contrast(theme.ink, theme[surface]), `ink on ${surface}`).toBeGreaterThanOrEqual(7)
      for (const writing of ['ink-muted', 'ink-subtle', 'lavender-accent']) {
        expect(contrast(theme[writing], theme[surface]), `${writing} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    for (const surface of ['surface-hover', 'field-hover']) {
      for (const writing of ['ink', 'ink-muted']) {
        expect(contrast(theme[writing], theme[surface]), `${writing} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    expect(contrast(theme['on-accent'], theme.accent)).toBeGreaterThanOrEqual(7)
    expect(contrast(theme['on-count'], theme.count)).toBeGreaterThanOrEqual(4.5)
  })

  it('has solid colors only, a visible step between card and page and between card and button', () => {
    expect(Object.entries(theme).filter(([, value]) => !/^#[0-9A-F]{6}$/.test(value))).toEqual([])
    expect(contrast(theme.surface, theme.bg)).toBeGreaterThanOrEqual(1.35)
    expect(contrast(theme.field, theme.surface)).toBeGreaterThanOrEqual(1.15)
  })

  it('has chosen buttons that stand out from cards at first glance', () => {
    expect(contrast(theme.accent, theme.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(theme.accent, theme.field)).toBeGreaterThanOrEqual(3)
  })

  it('has writing that can be read on notes of every color', () => {
    for (const preset of NOTE_COLOR_PRESETS.filter(({ id }) => id !== 'clear')) {
      const { background } = getNoteLook(preset, name === 'dark')
      expect(contrast(theme.ink, background), `ink on ${preset.name}`).toBeGreaterThanOrEqual(7)
      expect(contrast(theme['ink-muted'], background), `ink-muted on ${preset.name}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('has the same page color before the code has arrived and in the bar of a phone', () => {
    expect(read('index.html')).toContain(`'${theme.bg}'`)
    expect(read('src/stores/themeStore.ts')).toContain(`'${theme.bg}'`)
  })
})

it('nothing is filled with a gradient', () => {
  const sources = ['src', 'public'].flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.(tsx?|css|svg)$/.test(name) && !name.endsWith('.test.ts'))
      .map((name) => join(folder, name))
  )
  expect(sources.length).toBeGreaterThan(80)
  expect(sources.filter((name) => /gradient/i.test(read(name)))).toEqual([])
})
