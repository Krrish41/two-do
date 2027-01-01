import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getNoteLook, ICON_COLOR_PERCENT, NOTE_COLOR_PRESETS, PALETTE } from '../lib/colors'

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

/** What `color-mix(in srgb, …)` makes of two colors */
function mix(a: string, b: string, percentOfA: number): string {
  const channel = (start: number) => {
    const [x, y] = [a, b].map((hex) => parseInt(hex.slice(start, start + 2), 16))
    return Math.round((x * percentOfA + y * (100 - percentOfA)) / 100).toString(16).padStart(2, '0')
  }
  return `#${[1, 3, 5].map(channel).join('')}`
}

describe.each(['light', 'dark'] as const)('the %s theme', (name) => {
  const theme = themes[name]

  /** The page, the two discs on it, and where they overlap. Any of them can be behind a text, also while they move. */
  const PAGE = ['bg', 'disc-mine', 'disc-partner', 'disc-both']
  const SURFACES = [...PAGE, 'raised', 'surface', 'field']

  it('has main writing that stands out and other writing that is easy to read on every surface', () => {
    for (const surface of SURFACES) {
      expect(contrast(theme.ink, theme[surface]), `ink on ${surface}`).toBeGreaterThanOrEqual(7)
      for (const writing of ['ink-muted', 'ink-subtle', 'lavender-accent']) {
        expect(contrast(theme[writing], theme[surface]), `${writing} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    // Warnings, such as a late date
    for (const surface of ['raised', 'surface', 'field']) {
      expect(contrast(theme['blossom-accent'], theme[surface]), `blossom-accent on ${surface}`).toBeGreaterThanOrEqual(4.5)
    }
    for (const surface of ['surface-hover', 'field-hover']) {
      for (const writing of ['ink', 'ink-muted']) {
        expect(contrast(theme[writing], theme[surface]), `${writing} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    expect(contrast(theme['on-accent'], theme.accent)).toBeGreaterThanOrEqual(7)
    expect(contrast(theme['on-count'], theme.count)).toBeGreaterThanOrEqual(4.5)
  })

  it('has icons that can be made out wherever they stand', () => {
    for (const icon of ['skyblue-accent', 'blossom-accent', 'mint-accent', 'amber-accent']) {
      for (const surface of SURFACES) {
        expect(contrast(theme[icon], theme[surface]), `${icon} on ${surface}`).toBeGreaterThanOrEqual(3)
      }
    }
    for (const surface of ['raised', 'surface', 'field']) {
      for (const { name: color, hex } of PALETTE) {
        const shown = mix(hex, theme.ink, ICON_COLOR_PERCENT)
        expect(contrast(shown, theme[surface]), `folder in ${color} on ${surface}`).toBeGreaterThanOrEqual(3)
      }
      for (const icon of ['rose-500', 'emerald-500', 'amber-500']) {
        expect(contrast(theme[icon], theme[surface]), `${icon} on ${surface}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('has solid colors only, and cards, buttons and discs that stand out from what is behind them', () => {
    expect(Object.entries(theme).filter(([, value]) => !/^#[0-9A-F]{6}$/.test(value))).toEqual([])
    for (const shade of PAGE) {
      expect(contrast(theme.surface, theme[shade]), `card on ${shade}`).toBeGreaterThanOrEqual(1.3)
      expect(contrast(theme.raised, theme[shade]), `sidebar on ${shade}`).toBeGreaterThanOrEqual(1.1)
    }
    expect(contrast(theme.field, theme.surface)).toBeGreaterThanOrEqual(1.15)
    for (const disc of ['disc-mine', 'disc-partner']) {
      expect(contrast(theme[disc], theme.bg), `${disc} on the page`).toBeGreaterThanOrEqual(1.15)
      expect(contrast(theme[disc], theme['disc-both']), `overlap on ${disc}`).toBeGreaterThanOrEqual(1.2)
    }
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
