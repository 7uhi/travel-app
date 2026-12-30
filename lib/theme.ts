/**
 * Light or dark: each device's own setting unless someone picks one on the
 * Account page, which is remembered on that device only. THEME_SCRIPT turns it
 * into data-theme on <html>, which app/globals.css goes by.
 */
export type ThemeChoice = "auto" | "light" | "dark";

const STORAGE_KEY = "roam.theme";
const CHANGED = "roam:theme";

/** The page background in app/globals.css, which phones carry on behind the status bar. */
export const THEME_COLORS = { light: "#ffffff", dark: "#141d33" };

/**
 * Runs in <head>, before anything is drawn, so the wrong colors never flash.
 * It stays in charge from then on: when the device's setting changes, or the
 * choice does, here or in another tab. The first theme-color in the page wins,
 * so its own goes ahead of the ones in app/layout.tsx.
 */
export const THEME_SCRIPT = `(function(){
var device=matchMedia("(prefers-color-scheme: dark)"),meta=document.createElement("meta"),colors=${JSON.stringify(THEME_COLORS)};
function apply(){
var choice;try{choice=localStorage.getItem("${STORAGE_KEY}")}catch(e){}
var theme=choice==="light"||choice==="dark"?choice:device.matches?"dark":"light";
document.documentElement.dataset.theme=theme;meta.content=colors[theme];
}
meta.name="theme-color";apply();document.head.prepend(meta);
device.addEventListener("change",apply);addEventListener("storage",apply);addEventListener("${CHANGED}",apply);
})()`;

export function themeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch {
    return "auto";
  }
}

export function chooseTheme(choice: ThemeChoice): void {
  try {
    if (choice === "auto") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // A browser that doesn't let sites store anything keeps the device's setting.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Calls back when the choice changes, here or in another tab. */
export function onThemeChoice(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGED, callback);
    window.removeEventListener("storage", callback);
  };
}

export const isDark = () => document.documentElement.dataset.theme === "dark";
