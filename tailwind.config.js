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
        bg: {
          DEFAULT: color('--color-bg'),
          mesh1: color('--color-bg-mesh-1'),
          mesh2: color('--color-bg-mesh-2'),
          mesh3: color('--color-bg-mesh-3'),
        },
        ink: {
          DEFAULT: color('--color-ink'),
          muted: color('--color-ink-muted'),
          subtle: color('--color-ink-subtle'),
        },
        // Behind white text: chosen buttons, ticks
        accent: color('--color-accent'),
        surface: {
          DEFAULT: color('--color-glass-surface'),
          subtle: color('--color-glass-subtle'),
          elevated: color('--color-glass-elevated'),
        },
        glass: {
          border: color('--color-glass-border'),
          'border-subtle': color('--color-glass-border-subtle'),
          input: color('--color-glass-input'),
          'input-focus': color('--color-glass-input-focus'),
        },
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
        glass: '0 8px 32px 0 rgba(0, 0, 0, 0.12)',
        glassSubtle: '0 4px 20px 0 rgba(0, 0, 0, 0.08)',
      },
      fontFamily: { sans: ['"Inter Variable"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'] },
    },
  },
  plugins: [],
}
