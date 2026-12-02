// Theme colours. Every Tailwind colour class the app uses (bg-white,
// text-slate-500, border-primary-200...) reads a CSS variable, with separate
// variables per role (background, text, border, ring, shadow), so a theme can
// e.g. keep `bg-primary-600` buttons saturated while making `text-primary-600`
// lighter on dark surfaces. Themes are selected by <html data-theme="...">.
//
// `primary` is the theme's accent (buttons, links, focus rings, active nav).
// Named hues (indigo, emerald, sky...) are fixed category colours such as
// status badges, so they stay distinguishable whatever the accent is.
import colors from "tailwindcss/colors";

export const THEMES = ["light", "dark", "soft", "nature", "ocean"] as const;
export type ResolvedTheme = (typeof THEMES)[number];

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
type Step = (typeof STEPS)[number];
type Scale = Record<Step, string>;
type Role = "bg" | "tx" | "bd" | "rg" | "sh";
const ROLES: Role[] = ["bg", "tx", "bd", "rg", "sh"];

// Category hues in use; others keep Tailwind's static colours.
const HUES = ["red", "rose", "amber", "emerald", "teal", "orange", "sky", "blue", "cyan", "indigo", "violet"] as const;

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
  primary: Scale;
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
  return lighter ? scale[lighter] : base;
};

const identityHue = (scale: Partial<Scale>, step: Step) => scale[step];

// Accent scales. 600 carries white button text (>= 4.5:1) and 600/700 work as
// link text on the theme's surfaces.
const BRONZE = scaleFrom(["#fbf6ee", "#f5ead8", "#ebd3ae", "#ddb47c", "#c99453", "#ad7438", "#8c5a26", "#744a21", "#5f3d1d", "#4e331a", "#2c1b0d"]);
// Emerald and teal shifted one step darker from 600 so white text passes.
const EMERALD = scaleFrom(["#ecfdf5", "#d1fae5", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#047857", "#065f46", "#064e3b", "#053b2d", "#022c22"]);
const TEAL = scaleFrom(["#f0fdfa", "#ccfbf1", "#99f6e4", "#5eead4", "#2dd4bf", "#14b8a6", "#0f766e", "#115e59", "#134e4a", "#10403c", "#042f2e"]);

const SPECS: Record<ResolvedTheme, ThemeSpec> = {
  // Royal Indigo: Tailwind slate surfaces with an indigo accent.
  light: {
    scheme: "light",
    white: { bg: "#ffffff", tx: "#ffffff", bd: "#ffffff", rg: "#ffffff", sh: "#ffffff" },
    // Tailwind's slate, with muted text (400, 500) darkened slightly so it reaches
    // 3:1 and 4.5:1 on white and slate-100.
    neutral: { bg: slate, tx: { ...slate, 400: "#7c8aa0", 500: "#5f6f86" }, bd: slate, rg: slate, sh: slate },
    primary: palette.indigo,
    hue: identityHue,
    extra: { "map-zero": "#eef1f5", "map-border": "#ffffff", "map-division": "#475569", "watermark": "#0f172a" },
  },

  // Midnight Blue: deep navy surfaces with a blue accent.
  dark: {
    scheme: "dark",
    // Cards and inputs; the page itself is bg-slate-50.
    white: { bg: "#111b34", tx: "#ffffff", bd: "#ffffff", rg: "#111b34", sh: "#000000" },
    neutral: {
      bg: scaleFrom(["#0a1024", "#17223e", "#222e4c", "#323f60", "#4a5878", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#050914"]),
      tx: scaleFrom(["#f8fafc", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#8a98b0", "#9eabc0", "#b4c0d2", "#cbd5e1", "#e2e8f0", "#f1f5f9", "#f8fafc"]),
      bd: scaleFrom(["#17223e", "#1c2744", "#283554", "#38466a", "#52607e", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#050914"]),
      rg: scaleFrom(["#17223e", "#1c2744", "#283554", "#38466a", "#52607e", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a", "#050914"]),
      sh: scaleFrom(Array(11).fill("#000000")),
    },
    primary: palette.blue,
    hue: darkHue("#111b34"),
    extra: { "map-zero": "#1c2744", "map-border": "#111b34", "map-division": "#94a3b8", "watermark": "#f8fafc" },
  },

  // Sand & Bronze: warm paper-like surfaces, brown-grey ink, bronze accent.
  soft: {
    scheme: "light",
    white: { bg: "#fffcf6", tx: "#ffffff", bd: "#fffcf6", rg: "#fffcf6", sh: "#e8dfd0" },
    neutral: {
      bg: scaleFrom(["#f5f0e7", "#eee7db", "#e4dbcc", "#d4c9b5", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
      tx: scaleFrom(["#f5f0e7", "#eee7db", "#e4dbcc", "#d4c9b5", "#8a806f", "#6f6657", "#5a5246", "#463f35", "#332e27", "#221e19", "#16130f"]),
      bd: scaleFrom(["#f0eadf", "#ebe3d6", "#e1d7c7", "#d0c4b0", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
      rg: scaleFrom(["#f0eadf", "#ebe3d6", "#e1d7c7", "#d0c4b0", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
      sh: scaleFrom(["#f0eadf", "#ebe3d6", "#e1d7c7", "#d0c4b0", "#aba18f", "#7f7666", "#5f574b", "#4a4339", "#332e27", "#221e19", "#16130f"]),
    },
    primary: BRONZE,
    hue: identityHue,
    extra: { "map-zero": "#ebe4d8", "map-border": "#fffcf6", "map-division": "#5f574b", "watermark": "#221e19" },
  },

  // Emerald White: white cards on a faint mint page, green-grey ink, emerald accent.
  nature: {
    scheme: "light",
    white: { bg: "#ffffff", tx: "#ffffff", bd: "#ffffff", rg: "#ffffff", sh: "#ffffff" },
    neutral: {
      bg: scaleFrom(["#f3f8f5", "#e7f0eb", "#d8e5de", "#c0d1c8", "#93a69c", "#64756c", "#4b5a52", "#37443d", "#24302a", "#14201a", "#0a130e"]),
      tx: scaleFrom(["#f3f8f5", "#e7f0eb", "#d8e5de", "#bccbc3", "#74867c", "#59695f", "#45534b", "#343f39", "#222c26", "#131d18", "#0a130e"]),
      bd: scaleFrom(["#eef4f0", "#e3ece7", "#d5e2db", "#bfd0c6", "#93a69c", "#64756c", "#4b5a52", "#37443d", "#24302a", "#14201a", "#0a130e"]),
      rg: scaleFrom(["#eef4f0", "#e3ece7", "#d5e2db", "#bfd0c6", "#93a69c", "#64756c", "#4b5a52", "#37443d", "#24302a", "#14201a", "#0a130e"]),
      sh: scaleFrom(["#eef4f0", "#e3ece7", "#d5e2db", "#bfd0c6", "#93a69c", "#64756c", "#4b5a52", "#37443d", "#24302a", "#14201a", "#0a130e"]),
    },
    primary: EMERALD,
    hue: identityHue,
    extra: { "map-zero": "#e6eee9", "map-border": "#ffffff", "map-division": "#45534b", "watermark": "#131d18" },
  },

  // Ocean Teal: deep sea-blue surfaces with a teal accent.
  ocean: {
    scheme: "dark",
    white: { bg: "#0a222b", tx: "#ffffff", bd: "#ffffff", rg: "#0a222b", sh: "#000000" },
    neutral: {
      bg: scaleFrom(["#04161c", "#0f2d37", "#163a45", "#234b57", "#3b6570", "#5a828c", "#3d5f69", "#2b4a53", "#173640", "#0b242c", "#03121a"]),
      tx: scaleFrom(["#f0fafa", "#e3f3f4", "#cfe5e7", "#b4d2d5", "#7ea3a8", "#92b4b8", "#a8c6c9", "#bdd6d9", "#cfe5e7", "#e3f3f4", "#f0fafa"]),
      bd: scaleFrom(["#0f2d37", "#12313b", "#1b3f4a", "#28505c", "#3f6773", "#5a828c", "#3d5f69", "#2b4a53", "#173640", "#0b242c", "#03121a"]),
      rg: scaleFrom(["#0f2d37", "#12313b", "#1b3f4a", "#28505c", "#3f6773", "#5a828c", "#3d5f69", "#2b4a53", "#173640", "#0b242c", "#03121a"]),
      sh: scaleFrom(Array(11).fill("#000000")),
    },
    primary: TEAL,
    hue: darkHue("#0a222b"),
    extra: { "map-zero": "#12313b", "map-border": "#0a222b", "map-division": "#9cc0c4", "watermark": "#f0fafa" },
  },
};

// Sequential heatmap ramp (low -> high) in the accent hue. On dark surfaces
// "more" is lighter so the busiest districts stand out.
const LIGHT_RAMP: Step[] = [200, 300, 400, 500, 600, 700, 800];
const DARK_RAMP: Step[] = [900, 800, 700, 600, 500, 400, 300];

// --- outputs for Tailwind --------------------------------------------------------------
const cssVar = (role: Role, name: string, step?: Step) => `rgb(var(--${role}-${name}${step ? `-${step}` : ""}) / <alpha-value>)`;

/** Colour config for one Tailwind role (backgroundColor, textColor...). */
export function roleColors(role: Role) {
  const scale = (name: string) => Object.fromEntries(STEPS.map((s) => [s, cssVar(role, name, s)]));
  return {
    white: cssVar(role, "white"),
    slate: scale("slate"),
    primary: scale("primary"),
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
      for (const step of STEPS) {
        vars[`--${role}-slate-${step}`] = channels(spec.neutral[role][step]);
        vars[`--${role}-primary-${step}`] = channels(spec.hue(spec.primary, step, role) ?? spec.primary[step]);
      }
      for (const hue of HUES)
        for (const step of STEPS) vars[`--${role}-${hue}-${step}`] = channels(spec.hue(palette[hue], step, role) ?? palette[hue][step]);
    }
    (spec.scheme === "dark" ? DARK_RAMP : LIGHT_RAMP).forEach((step, i) => (vars[`--map-${i + 1}`] = spec.primary[step]));
    for (const [k, v] of Object.entries(spec.extra)) vars[`--${k}`] = v;
    const selector = theme === "light" ? ':root, [data-theme="light"]' : `[data-theme="${theme}"]`;
    out[selector] = vars;
  }
  return out;
}
