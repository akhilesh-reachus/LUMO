/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        graphite: {
          bg: '#111820',
          sidebar: '#151E27',
          card: '#1C2732',
          elevated: '#253240',
          border: '#344252',
          orange: '#FF8A45',
          mint: '#5DD6C0',
          text: '#F4F0E8',
          secondary: '#A6B0BB',
          muted: '#728090',
          warning: '#FFC46B',
          critical: '#FF5F63',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
