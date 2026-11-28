/** Theme: "light" | "dark" | "auto" (auto follows prefers-color-scheme via CSS). */
export function applyTheme(pref) {
  const value = pref === "light" || pref === "dark" ? pref : "auto";
  document.documentElement.dataset.theme = value;
}
