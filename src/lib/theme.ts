export type Theme = "system" | "light" | "dark";

const STORAGE_KEY = "unified-inbox-theme";
const listeners = new Set<() => void>();
let cached: Theme | null = null;

function read(): Theme {
  if (cached) return cached;
  if (typeof window === "undefined") return "system";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getThemeSnapshot(): Theme {
  return read();
}

export function getServerThemeSnapshot(): Theme {
  return "system";
}

export function setTheme(next: Theme) {
  cached = next;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, next);
  }
  listeners.forEach((listener) => listener());
}
