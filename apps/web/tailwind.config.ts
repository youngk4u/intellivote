import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#192d28",
        accent: "#155346",       // primary action — soft indigo
        accentSoft: "#e7f1eb",   // tinted bg
        page: "#f6f5ef",         // app background
        surface: "#ffffff",      // cards
        muted: "#58665e",
        border: "#d8ded5",
        like: "#ec4899",
        good: "#10b981",
        bad: "#ef4444",
      },
      borderRadius: {
        "3xl": "1.5rem",
        "4xl": "2rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 1px rgba(15, 23, 42, 0.03)",
        pop: "0 6px 24px -8px rgba(21, 83, 70, 0.35)",
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
