module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        retro: {
          bg: '#0a0a0c',
          surface: '#14151a',
          surfaceLight: '#1e2026',
          border: '#27272a',
          text: '#f5f2eb',
          muted: '#a1a1aa',
          orange: '#c2410c',
          mustard: '#ca8a04',
          red: '#991b1b',
          cyan: '#06b6d4',
          fuchsia: '#db2777',
          error: '#ef4444'
        }
      },
      fontFamily: {
        mono: ['"Courier Prime"', '"Courier New"', 'Courier', 'monospace'],
        display: ['"Rubik"', '"Impact"', 'system-ui', 'sans-serif'],
        sans: ['"Outfit"', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        'neon-cyan': '0 0 12px #06b6d4, 0 0 24px rgba(6, 182, 212, 0.4)',
        'neon-fuchsia': '0 0 12px #db2777, 0 0 24px rgba(219, 39, 119, 0.4)',
        'neon-orange': '0 0 12px #c2410c, 0 0 24px rgba(194, 65, 12, 0.35)',
        'neon-mustard': '0 0 12px #ca8a04, 0 0 24px rgba(202, 138, 4, 0.35)',
        'vhs-case': '0 15px 30px -5px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(255, 255, 255, 0.05), inset 0 1px 1px rgba(255, 255, 255, 0.15)'
      }
    },
  },
  plugins: [],
}
