/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Away-inspired palette
        ink: "#0E1620",
        paper: "#FAF7F2",
        cream: "#F2EDE4",
        border: "#E5DFD3",
        muted: "#6B6558",
        teal: "#0F4D4A",
        signal: "#E85D2F",
        good: "#2F7D5B",
        warn: "#C97A1A",
        bad: "#B23A2E",
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: "0 1px 0 rgba(14,22,32,0.04), 0 1px 3px rgba(14,22,32,0.06)",
        soft: "0 8px 24px -8px rgba(14,22,32,0.12)",
      },
    },
  },
  plugins: [],
};
