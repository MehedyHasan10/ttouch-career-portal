import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import { roleColors, themeVariables } from "./theme/tokens";

// Colours are CSS variables per role so the whole UI follows the active
// theme (see theme/tokens.ts and lib/theme.tsx).
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#f5f3ff", 100: "#ede9fe", 600: "#6d28d9", 700: "#5b21b6", 900: "#2e1065" },
      },
      backgroundColor: roleColors("bg"),
      gradientColorStops: roleColors("bg"),
      ringOffsetColor: roleColors("bg"),
      textColor: roleColors("tx"),
      placeholderColor: roleColors("tx"),
      borderColor: roleColors("bd"),
      divideColor: roleColors("bd"),
      ringColor: roleColors("rg"),
      outlineColor: roleColors("rg"),
      boxShadowColor: roleColors("sh"),
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase(themeVariables());
    }),
  ],
} satisfies Config;
