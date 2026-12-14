// Site-wide colour themes. THEME is the default for first-time visitors;
// after that, the header's theme toggle remembers each visitor's choice.
//   "limestone": warm light paper, espresso text, bronze accent
//   "noir":      the original dark theme (ink, bone, champagne gold)
// Palettes live in src/app/globals.css under [data-theme="…"].
export const THEME: Theme = "limestone";

export const THEMES = ["limestone", "noir"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABEL: Record<Theme, string> = { limestone: "Light", noir: "Dark" };

/** localStorage key for the visitor's choice. */
export const THEME_STORAGE_KEY = "aurelia:theme";

/** Browser UI colour (mobile address bar) matching each theme's canvas. */
export const THEME_COLOR: Record<Theme, string> = {
  limestone: "#f5f1ea",
  noir: "#121110",
};

export const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);
