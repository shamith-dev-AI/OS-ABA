/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        line: '#ebebed',
        canvas: '#fafafa',
        brand: { 50: '#fff5ef', 100: '#ffe8d9', 300: '#ffb48a', 400: '#ff8a4c', 500: '#ff6b2c', 600: '#e5531a', 700: '#b93f10' },
      },
      fontFamily: {
        sans: ['Geist', '"Inter"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"Geist Mono"', '"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(10,10,10,.04), 0 4px 16px -6px rgba(10,10,10,.06)',
        lift: '0 1px 2px rgba(10,10,10,.05), 0 18px 40px -18px rgba(10,10,10,.18)',
        brand: '0 0 0 1px rgba(255,107,44,.35), 0 14px 34px -14px rgba(255,107,44,.55)',
        danger: '0 0 0 1px rgba(220,38,38,.35), 0 14px 34px -16px rgba(220,38,38,.35)',
      },
    },
  },
  plugins: [],
};
