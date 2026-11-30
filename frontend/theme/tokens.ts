// Theme colours. Every Tailwind colour class the app uses (bg-white,
// text-slate-500, border-indigo-200...) reads a CSS variable, with separate
// variables per role (background, text, border, ring, shadow), so a theme can
// e.g. keep `bg-indigo-600` buttons saturated while making `text-indigo-600`
// lighter on dark surfaces. Themes are selected by <html data-theme="...">.
import colors from "tailwindcss/colors";

export const THEMES = ["light", "dark", "midnight", "soft"] as const;
export type ResolvedTheme = (typeof THEMES)[number];

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
type Step = (typeof STEPS)[number];
type Scale = Record<Step, string>;
type Role = "bg" | "tx" | "bd" | "rg" | "sh";
const ROLES: Role[] = ["bg", "tx", "bd", "rg", "sh"];

// Accent families in use; others keep Tailwind's static colours.
const HUES = ["red", "rose", "amber", "emerald", "sky", "blue", "cyan", "indigo", "violet"] as const;
const BRAND: Partial<Scale> = { 50: "#f5f3ff", 100: "#ede9fe", 600: "#6d28d9", 700: "#5b21b6", 900: "#2e1065" };

const palette = colors as unknown as Record<string, Scale>;

// --- colour maths -------------------------------------------------------------
const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** `from` blended towards `to` by `amount` (0..1). */
const mix = (from: string, to: string, amount: number) => {
  const a = rgb(from);
  const b = rgb(to);
  return toHex(a.map((v, i) => v + (b[i] - v) * amount));
};
const channels = (hex: string) => rgb(hex).join(" ");

// --- theme definitions ------------------------------------------------------------
type ThemeSpec = {
  scheme: "light" | "dark";
  white: Record<Role, string>;
  neutral: Record<Role, Scale>;
  hue: (scale: Partial<Scale>, step: Step, role: Role) => string | undefined;
  extra: Record<string, string>;
};

const scaleFrom = (values: string[]) => Object.fromEntries(STEPS.map((s, i) => [s, values[i]])) as Scale;
const slate = palette.slate;

/** Dark-surface handling for accent colours: tints become dark, text lighter. */
const darkHue = (surface: string) => (scale: Partial<Scale>, step: Step, role: Role) => {
  const base = scale[step];
  const mid = scale[500] ?? scale[600];
  if (role === "sh") return "#000000";
  if (role === "bg" || role === "bd" || role === "rg") {
    const tint = (role === "bg" ? { 50: 0.14, 100: 0.2, 200: 0.3, 300: 0.42 } : { 50: 0.12, 100: 0.2, 200: 0.32, 300: 0.45 })[step as 50];
    return tint && mid ? mix(surface, mid, tint) : base;
  }
  const lighter = { 500: 400, 600: 400, 700: 300, 800: 200, 900: 100, 950: 50 }[step as 500] as Step | undefined;
  if (!lighter) return base;
  // Scales without that step (brand) are lightened by blending with white.
  return scale[lighter] ?? (base ? mix(base, "#ffffff", 0.55) : undefined);
};

const identityHue = (scale: Partial<Scale>, step: Step) => scale[step];

// Sequential map ramps (low -> high). On dark surfaces "more" is lighter.
const MAP_LIGHT = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
const MAP_DARK = ["#123a6b", "#184f95", "#256abf", "#3987e5", "#6da7ec", "#9ec5f4", "#cde2fb"];

const SPECS: Record<ResolvedTheme, ThemeSpec> = {
  light: {
    scheme: "light",
    white: { bg: "#ffffff", tx: "#ffffff", bd: "#ffffff", rg: "#ffffff", sh: "#ffffff" },
    // Tailwind's slate, except muted text (400) darkened to reach 3:1 on white.
    neutral: { bg: slate, tx: { ...slate, 400: "#7c8aa0" }, bd: slate, rg: slate, sh: slate },
    hue: identityHue,
    extra: { "map-zero": "#eef1f5", "map-border": "#ffffff", "map-division": "#475569", "watermark": "#0f172a" },
  },

  dark: {
    scheme: "dark",
    // Cards and inputs; the page itself is bg-slate-50.
    white: { bg: "#111a2e", tx: "#ffffff", bd: "#ffffff", rg: "#111a2e", sh: "#000000" },
    neutral: {
      bg: scaleFrom(["#0b1120", "#18223a", "#232f48", "#334058", "#4b5872", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#050914"]),
      tx: scaleFrom(["#f8fafc", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#8a98ae", "#9eabbf", "#b4c0d1", "#cbd5e1", "#e2e8f0", "#f1f5f9", "#f8fafc"]),
      bd: scaleFrom(["#18223a", "#1e293b", "#2a3650", "#3a4762", "#52607a", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#050914"]),
      rg: scaleFrom(["#18223a", "#1e293b", "#2a3650", "#3a4762", "#52607a", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#050914"]),
      sh: scaleFrom(Array(11).fill("#000000")),
    },
    hue: darkHue("#111a2e"),
    extra: { "map-zero": "#1e293b", "map-border": "#111a2e", "map-division": "#94a3b8", "watermark": "#f8fafc" },
  },

  // AMOLED: true black page, near-black cards, neutral greys.
  midnight: {
    scheme: "dark",
    white: { bg: "#0a0a0a", tx: "#ffffff", bd: "#ffffff", rg: "#0a0a0a", sh: "#000000" },
    neutral: {
      bg: scaleFrom(["#000000", "#141414", "#1f1f1f", "#2b2b2b", "#404040", "#5c5c5c", "#404040", "#2e2e2e", "#1a1a1a", "#0d0d0d", "#000000"]),
      tx: scaleFrom(["#fafafa", "#f5f5f5", "#e5e5e5", "#d4d4d4", "#8f8f8f", "#a3a3a3", "#b8b8b8", "#d4d4d4", "#e5e5e5", "#f5f5f5", "#fafafa"]),
      bd: scaleFrom(["#141414", "#1a1a1a", "#262626", "#333333", "#4a4a4a", "#5c5c5c", "#404040", "#2e2e2e", "#1a1a1a", "#0d0d0d", "#000000"]),
      rg: scaleFrom(["#141414", "#1a1a1a", "#262626", "#333333", "#4a4a4a", "#5c5c5c", "#404040", "#2e2e2e", "#1a1a1a", "#0d0d0d", "#000000"]),
      sh: scaleFrom(Array(11).fill("#000000")),
    },
    hue: darkHue("#0a0a0a"),
    extra: { "map-zero": "#1a1a1a", "map-border": "#000000", "map-division": "#a3a3a3", "watermark": "#fafafa" },
  },

  // Warm neutral light theme: paper-like surfaces, brown-grey ink.
  soft: {
    scheme: "light",
    white: { bg: "#fffcf7", tx: "#ffffff", bd: "#fffcf7", rg: "#fffcf7", sh: "#e8dfd0" },
    neutral: {
      bg: scaleFrom(["#f6f2eb", "#efe9df", "#e5ddd0", "#d4cab8", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
      tx: scaleFrom(["#f6f2eb", "#efe9df", "#e5ddd0", "#d4cab8", "#968c7b", "#6f6657", "#5a5246", "#463f35", "#332e27", "#221e19", "#16130f"]),
      bd: scaleFrom(["#f1ece3", "#ebe4d8", "#e2d9ca", "#d1c6b3", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
      rg: scaleFrom(["#f1ece3", "#ebe4d8", "#e2d9ca", "#d1c6b3", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
      sh: scaleFrom(["#f1ece3", "#ebe4d8", "#e2d9ca", "#d1c6b3", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
    },
    hue: identityHue,
    extra: { "map-zero": "#ece6db", "map-border": "#fffcf7", "map-division": "#5f574b", "watermark": "#221e19" },
  },
};

// --- outputs for Tailwind --------------------------------------------------------------
const cssVar = (role: Role, name: string, step?: Step) => `rgb(var(--${role}-${name}${step ? `-${step}` : ""}) / <alpha-value>)`;

/** Colour config for one Tailwind role (backgroundColor, textColor...). */
export function roleColors(role: Role) {
  const scale = (name: string, steps: readonly Step[] = STEPS) => Object.fromEntries(steps.map((s) => [s, cssVar(role, name, s)]));
  return {
    white: cssVar(role, "white"),
    slate: scale("slate"),
    brand: scale("brand", Object.keys(BRAND).map(Number) as Step[]),
    ...Object.fromEntries(HUES.map((h) => [h, scale(h)])),
  };
}

/** CSS variables for every theme, keyed by selector. */
export function themeVariables() {
  const out: Record<string, Record<string, string>> = {};
  for (const theme of THEMES) {
    const spec = SPECS[theme];
    const vars: Record<string, string> = { "color-scheme": spec.scheme };
    for (const role of ROLES) {
      vars[`--${role}-white`] = channels(spec.white[role]);
      for (const step of STEPS) vars[`--${role}-slate-${step}`] = channels(spec.neutral[role][step]);
      for (const hue of HUES)
        for (const step of STEPS) vars[`--${role}-${hue}-${step}`] = channels(spec.hue(palette[hue], step, role) ?? palette[hue][step]);
      for (const step of Object.keys(BRAND).map(Number) as Step[])
        vars[`--${role}-brand-${step}`] = channels(spec.hue(BRAND, step, role) ?? BRAND[step]!);
    }
    const ramp = spec.scheme === "dark" ? MAP_DARK : MAP_LIGHT;
    ramp.forEach((c, i) => (vars[`--map-${i + 1}`] = c));
    for (const [k, v] of Object.entries(spec.extra)) vars[`--${k}`] = v;
    const selector = theme === "light" ? ':root, [data-theme="light"]' : `[data-theme="${theme}"]`;
    out[selector] = vars;
  }
  return out;
}
