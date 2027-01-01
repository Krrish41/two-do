/**
 * A color from a CSS variable that can also be used in a strength, like `bg-surface/60`. With a plain
 * 'var(--color)' Tailwind leaves such a class out without a word, and the element has no color at all.
 */
const color = (name) => ({ opacityVariable, opacityValue }) =>
  opacityVariable !== undefined || opacityValue === undefined
    ? `var(${name})`
    : `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: color('--color-bg'),
        // The two discs on the page, and where they overlap
        disc: { mine: color('--color-disc-mine'), partner: color('--color-disc-partner'), both: color('--color-disc-both') },
        ink: {
          DEFAULT: color('--color-ink'),
          muted: color('--color-ink-muted'),
          subtle: color('--color-ink-subtle'),
        },
        // Chosen buttons and ticks, with `on-accent` for what is written on them
        accent: color('--color-accent'),
        'on-accent': color('--color-on-accent'),
        // Windows, menus and bars that float over the page
        raised: color('--color-raised'),
        // Cards, and with `hover` under the mouse
        surface: { DEFAULT: color('--color-surface'), hover: color('--color-surface-hover') },
        // What lies on a card or window: buttons, inputs, small labels
        field: { DEFAULT: color('--color-field'), hover: color('--color-field-hover') },
        // Numbers behind a name
        count: color('--color-count'),
        'on-count': color('--color-on-count'),
        glass: {
          border: color('--color-glass-border'),
          'border-subtle': color('--color-glass-border-subtle'),
        },
        // Icons, marks and tints of warnings and ticks, a step lighter in the dark theme
        rose: { 500: color('--color-rose-500') },
        emerald: { 500: color('--color-emerald-500') },
        'lavender-accent': color('--color-lavender-accent'),
        'skyblue-accent': color('--color-skyblue-accent'),
        'blossom-accent': color('--color-blossom-accent'),
        'mint-accent': color('--color-mint-accent'),
        'amber-accent': color('--color-amber-accent'),
        lavender: {
          50: '#F5F2FC',
          100: '#EBE4F9',
          200: '#E4DBF7',
          400: '#C4AEF0',
          500: color('--color-lavender-accent'),
          600: color('--color-lavender-accent'),
          700: '#7E5DBE',
          accent: color('--color-lavender-accent'),
        },
        skyblue: {
          50: '#F0F6FF',
          100: '#E0EEFF',
          200: '#D6E8FF',
          400: '#A7C7E7',
          500: color('--color-skyblue-accent'),
          600: color('--color-skyblue-accent'),
          700: '#4E88C0',
          accent: color('--color-skyblue-accent'),
        },
        blossom: {
          50: '#FFF3F8',
          100: '#FFE6F1',
          200: '#FBDDEA',
          400: '#F5A9C9',
          500: color('--color-blossom-accent'),
          600: color('--color-blossom-accent'),
          700: '#C64F82',
          accent: color('--color-blossom-accent'),
        },
        mint: {
          DEFAULT: color('--color-mint-accent'),
          light: '#D9F5E3',
          accent: color('--color-mint-accent'),
        },
        amber: {
          500: color('--color-amber-500'),
          accent: color('--color-amber-accent'),
        },
      },
      keyframes: {
        'turn-in': { from: { opacity: '0', transform: 'rotate(-60deg) scale(0.3)' } },
      },
      animation: { 'turn-in': 'turn-in 0.18s ease-out' },
      backdropBlur: { xs: '4px', glass: '20px' },
      borderRadius: { xl2: '1.5rem', xl3: '1.75rem' },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        glass: '0 8px 28px 0 rgba(22, 14, 36, 0.14)',
        glassSubtle: '0 3px 14px 0 rgba(22, 14, 36, 0.08)',
      },
      fontFamily: { sans: ['"Inter Variable"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'] },
    },
  },
  plugins: [],
}
