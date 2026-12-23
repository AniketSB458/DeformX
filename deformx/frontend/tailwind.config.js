/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050914",
          900: "#0A1022",
          800: "#111A33",
        },
        graphite: {
          900: "#0F172A",
          800: "#1E293B",
          700: "#334155",
        },
        cyanx: {
          400: "#22D3EE",
          500: "#00E5FF",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
