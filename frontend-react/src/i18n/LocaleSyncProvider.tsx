import { useEffect } from "react";
import { useI18nStore } from "./index";
import { applyDomLocale } from "./dom-translator";

/**
 * Synchronizes the active VI / EN locale across the entire rendered DOM
 * (all routes, toolbars, modals, and dynamically mounted elements).
 */
export default function LocaleSyncProvider() {
  const locale = useI18nStore((s) => s.locale);

  useEffect(() => {
    const root = document.getElementById("root") ?? document.body;
    if (!root) return;

    document.documentElement.lang = locale;
    let applying = false;

    const run = (target: Node) => {
      if (applying) return;
      applying = true;
      try {
        applyDomLocale(target, locale);
      } finally {
        applying = false;
      }
    };

    run(root);

    if (locale === "vi") {
      return;
    }

    const observer = new MutationObserver((mutations) => {
      if (applying) return;
      for (const m of mutations) {
        if (m.type === "characterData" && m.target) {
          run(m.target);
        } else if (m.type === "childList") {
          m.addedNodes.forEach((n) => run(n));
        }
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, [locale]);

  return null;
}
