import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import { roleColors, themeVariables } from "./theme/tokens";

// Colours are CSS variables per role so the whole UI follows the active
// theme (see theme/tokens.ts and lib/theme.tsx).
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      backgroundColor: roleColors("bg"),
      gradientColorStops: roleColors("bg"),
      ringOffsetColor: roleColors("bg"),
      accentColor: roleColors("bg"),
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
