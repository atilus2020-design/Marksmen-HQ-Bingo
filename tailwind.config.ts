import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: "#123C59", 900: "#0B2638", 800: "#0F3249", 700: "#123C59", 600: "#1A4E73" },
        marksmen: { DEFAULT: "#167DB0", 600: "#126A96", 700: "#0F5A80" },
        gold: { DEFAULT: "#D4A843", 600: "#B88E2E", 300: "#E8CB85" },
        offwhite: "#F5F5F5",
        ok: "#27966B",
        status: {
          free: "#6B7280",
          upcoming: "#2563EB",
          progress: "#EAB308",
          submitted: "#7C3AED",
          completed: "#27966B",
          behind: "#DC2626",
        },
      },
      fontFamily: {
        display: ["Oswald", "Impact", "Arial Narrow", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      gridTemplateColumns: { 13: "repeat(13, minmax(0, 1fr))" },
      minHeight: { tap: "44px" },
      minWidth: { tap: "44px" },
      keyframes: {
        pop: { "0%": { transform: "scale(.6)", opacity: "0" }, "60%": { transform: "scale(1.08)", opacity: "1" }, "100%": { transform: "scale(1)" } },
        confetti: { "0%": { transform: "translateY(-10vh) rotate(0)", opacity: "1" }, "100%": { transform: "translateY(110vh) rotate(720deg)", opacity: "0" } },
      },
      animation: { pop: "pop .5s ease-out both", confetti: "confetti 2.6s ease-in forwards" },
    },
  },
  plugins: [],
} satisfies Config;
