import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import en from "./locales/en.json" with { type: "json" };
import ms from "./locales/ms.json" with { type: "json" };

export type Lang = "en" | "ms";
const DICTS: Record<Lang, Record<string, unknown>> = { en, ms };
const KEY = "tirai.lang";

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "ms") return saved;
  } catch { /* storage blocked: fall through */ }
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "ms" || q === "en") return q;
  return navigator.language?.toLowerCase().startsWith("ms") ? "ms" : "en";
}

type T = (key: string, vars?: Record<string, string | number>) => string;
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: T; list: (key: string) => string[] }>(null!);

export function I18n({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  const dict = DICTS[lang];
  const t: T = (key, vars) => {
    let s = String(dict[key] ?? DICTS.en[key] ?? key);
    for (const [k, v] of Object.entries(vars ?? {})) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
  const list = (key: string) => (dict[key] as string[]) ?? [];
  const setLang = (l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* fine */ }
  };
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t("meta.title");
  }, [lang]);
  return <Ctx.Provider value={{ lang, setLang, t, list }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
