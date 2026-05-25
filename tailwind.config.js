/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sora: ['Sora', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        bg:       '#060a14',
        surface:  '#0d1525',
        surface2: '#131e30',
        surface3: '#1a2740',
        border:   '#1e3050',
        border2:  '#243860',
        accent:   '#3b82f6',
        accent2:  '#06b6d4',
        gold:     '#f59e0b',
        danger:   '#ef4444',
        success:  '#22c55e',
        purple:   '#a855f7',
        orange:   '#f97316',
        txt:      '#e2e8f0',
        txt2:     '#94a3b8',
        txt3:     '#475569',
      },
      animation: {
        'pulse-slow': 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-fast': 'spin 0.6s linear infinite',
        'slide-up': 'slideUp 0.3s ease-out',
        'fade-in': 'fadeIn 0.25s ease-out',
        'bounce-dot': 'bounceDot 1.2s ease-in-out infinite',
      },
      keyframes: {
        slideUp: { from: { opacity: 0, transform: 'translateY(12px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
        fadeIn:  { from: { opacity: 0 }, to: { opacity: 1 } },
        bounceDot: { '0%,80%,100%': { transform: 'scale(0)' }, '40%': { transform: 'scale(1)' } },
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '24px',
      },
      boxShadow: {
        accent: '0 4px 24px rgba(59,130,246,0.35)',
        card:   '0 2px 16px rgba(0,0,0,0.4)',
        modal:  '0 24px 80px rgba(0,0,0,0.7)',
      },
    },
  },
  plugins: [],
}
