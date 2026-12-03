import { useEffect, useState } from "react";

const keyFor = (id: string) => `martgor:owner-theme:${id}`;

export function useOwnerTheme(businessId: string | undefined) {
  const [choice, setChoice] = useState<{ businessId: string; dark: boolean }>();
  const dark = !!businessId && choice?.businessId === businessId && choice.dark;

  useEffect(() => {
    if (!businessId) return;
    try {
      setChoice({ businessId, dark: localStorage.getItem(keyFor(businessId)) === "oscuro" });
    } catch {
      setChoice({ businessId, dark: false });
    }
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    const root = document.documentElement;
    const previous = root.classList.contains("dark");
    root.classList.toggle("dark", dark);
    return () => { root.classList.toggle("dark", previous); };
  }, [businessId, dark]);

  return {
    dark,
    toggleTheme: () => {
      if (!businessId) return;
      setChoice({ businessId, dark: !dark });
      try { localStorage.setItem(keyFor(businessId), dark ? "claro" : "oscuro"); } catch { /* unavailable */ }
    },
  };
}
