/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        space: {
          950: '#04060e',
          900: '#080d1a',
          800: '#0f172a',
          700: '#1e293b',
        },
        spacetime: {
          cyan: '#38bdf8',
          amber: '#f59e0b',
          violet: '#a78bfa',
          emerald: '#34d399',
        },
      },
      fontFamily: {
        sans: ['"Microsoft YaHei UI"', '"PingFang SC"', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
