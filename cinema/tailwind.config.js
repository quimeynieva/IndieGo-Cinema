module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        cinema: {
          bg: '#0B0B0D',
          surface: '#141418',
          elevated: '#1C1C22',
          border: '#26262E',
          text: '#F5F5F2',
          muted: '#9CA3AF',
          accent: '#E11D48',
          accentHover: '#BE123C',
          vip: '#D97706',
          accessible: '#38BDF8',
          success: '#10B981',
          error: '#EF4444'
        }
      },
      fontFamily: {
        display: ['"Outfit"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      boxShadow: {
        'card': '0 12px 32px -12px rgba(0, 0, 0, 0.75)',
        'elevated': '0 24px 48px -16px rgba(0, 0, 0, 0.85)',
        'accent': '0 8px 24px -6px rgba(225, 29, 72, 0.35)'
      }
    },
  },
  plugins: [],
}
