import type { ExtensionSettings } from "./types";

export function applyTheme(theme: ExtensionSettings["theme"]): void {
  const root = document.documentElement;
  const resolved = resolveTheme(theme);
  root.dataset.theme = resolved;
  root.classList.toggle("theme-dark", resolved === "dark");
  root.classList.toggle("theme-light", resolved === "light");
}

export function resolveTheme(theme: ExtensionSettings["theme"]): "light" | "dark" {
  if (theme === "auto") {
    const matches = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    return matches ? "dark" : "light";
  }
  return theme;
}

export function watchSystemTheme(callback: () => void): () => void {
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  if (!media) {
    return () => undefined;
  }
  const listener = () => callback();
  media.addEventListener?.("change", listener);
  return () => media.removeEventListener?.("change", listener);
}
