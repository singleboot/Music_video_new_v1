/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: { bg: '#141414', grid: '#1A1A1A' },
        surface: { DEFAULT: '#1E1E1E', hover: '#252525', border: '#2A2A2A', light: '#333333' },
        accent: {
          cyan: '#00E5FF',
          magenta: '#FF0080',
          amber: '#FFB300',
          green: '#00FF88',
        },
        app: { bg: '#0D0D0D' },
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'monospace'],
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
};