/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#090c0a',
        surface: '#0d110f',
        panel: '#101512',
        panelElevated: '#141b17',
        borderSubtle: '#1f2a22',
        borderStrong: '#2c3a30',
        limeAccent: '#a3e635',
        sevCrit: '#ff5c5c',
        sevError: '#ff9340',
        sevWarn: '#facc15',
        sevInfo: '#9ca3af',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
