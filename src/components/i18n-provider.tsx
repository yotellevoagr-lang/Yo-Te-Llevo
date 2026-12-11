"use client";

import React, { useEffect } from 'react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next, useTranslation } from 'react-i18next';
import enCommon from '@/locales/en/common.json';
import esCommon from '@/locales/es/common.json';
import { translateSpanishToEnglish } from '@/lib/auto-translate-dict';

export const LANGUAGE_STORAGE_KEY = 'ytl_lang';

const resources = {
  en: {
    common: enCommon,
  },
  es: {
    common: esCommon,
  },
};

if (!i18next.isInitialized) {
  i18next
    .use(initReactI18next)
    .init({
      resources,
      lng: 'es',
      fallbackLng: 'es',
      interpolation: {
        escapeValue: false,
      },
      defaultNS: 'common',
    });
}

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'TEXTAREA',
  'SVG',
  'PATH',
  'META',
  'LINK',
  'TITLE',
]);

const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.closest('[data-no-translate="true"]')) return true;
  return false;
}

function AutoTranslator() {
  const { i18n } = useTranslation();
  const [hydrated, setHydrated] = React.useState(false);
  const [activeLang, setActiveLang] = React.useState<string>('es');
  const isEnglish = activeLang.startsWith('en');

  // Hydrate persisted language (Spanish remains the default primary language)
  useEffect(() => {
    let targetLang: 'es' | 'en' = 'es';
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === 'en' || saved === 'es') {
        targetLang = saved;
      }
    } catch {}

    setActiveLang(targetLang);
    document.documentElement.lang = targetLang;
    if (i18n.language !== targetLang) {
      void i18n.changeLanguage(targetLang);
    }
    setHydrated(true);

    const onLangChanged = (lng: string) => {
      const normalized = lng && lng.startsWith('en') ? 'en' : 'es';
      setActiveLang(normalized);
      document.documentElement.lang = normalized;
    };

    i18n.on('languageChanged', onLangChanged);
    return () => {
      i18n.off('languageChanged', onLangChanged);
    };
  }, [i18n]);

  // Keep <html lang="..."> synced whenever language changes after hydration
  useEffect(() => {
    if (!hydrated || typeof document === 'undefined') return;
    document.documentElement.lang = isEnglish ? 'en' : 'es';
  }, [hydrated, isEnglish]);

  // DOM-level translation sweep + observer so every route, modal, legal page & dashboard translates seamlessly
  useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return;

    const originalTextMap = new WeakMap<Text, string>();
    const lastTranslatedTextMap = new WeakMap<Text, string>();
    const originalAttrMap = new WeakMap<Element, Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], string>>>();
    const lastTranslatedAttrMap = new WeakMap<Element, Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], string>>>();

    const processTextNode = (node: Text, toEnglish: boolean) => {
      const parent = node.parentElement;
      if (shouldSkipElement(parent)) return;

      const current = node.nodeValue ?? '';
      if (!current.trim()) return;

      if (toEnglish) {
        const lastOut = lastTranslatedTextMap.get(node);
        // If already showing our translation, skip
        if (lastOut !== undefined && current === lastOut) return;

        // Capture fresh source Spanish text
        originalTextMap.set(node, current);
        const translated = translateSpanishToEnglish(current);
        if (translated !== current) {
          lastTranslatedTextMap.set(node, translated);
          node.nodeValue = translated;
        }
      } else {
        const original = originalTextMap.get(node);
        const lastOut = lastTranslatedTextMap.get(node);
        if (original !== undefined && current === lastOut) {
          node.nodeValue = original;
          lastTranslatedTextMap.delete(node);
        }
      }
    };

    const processElementAttrs = (el: Element, toEnglish: boolean) => {
      if (shouldSkipElement(el)) return;

      for (const attr of TRANSLATABLE_ATTRS) {
        const val = el.getAttribute(attr);
        if (!val || !val.trim()) continue;

        if (toEnglish) {
          const lastRec = lastTranslatedAttrMap.get(el);
          if (lastRec && lastRec[attr] === val) continue;

          const origRec = originalAttrMap.get(el) || {};
          origRec[attr] = val;
          originalAttrMap.set(el, origRec);

          const translated = translateSpanishToEnglish(val);
          if (translated !== val) {
            const nextLast = lastTranslatedAttrMap.get(el) || {};
            nextLast[attr] = translated;
            lastTranslatedAttrMap.set(el, nextLast);
            el.setAttribute(attr, translated);
          }
        } else {
          const origRec = originalAttrMap.get(el);
          const lastRec = lastTranslatedAttrMap.get(el);
          if (origRec && origRec[attr] !== undefined && lastRec && lastRec[attr] === val) {
            el.setAttribute(attr, origRec[attr]!);
            delete lastRec[attr];
          }
        }
      }
    };

    const walkTree = (root: Node, toEnglish: boolean) => {
      if (root.nodeType === Node.TEXT_NODE) {
        processTextNode(root as Text, toEnglish);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE) return;

      const rootEl = root as Element;
      if (shouldSkipElement(rootEl)) return;
      processElementAttrs(rootEl, toEnglish);

      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      let current = walker.nextNode();
      while (current) {
        if (current.nodeType === Node.TEXT_NODE) {
          processTextNode(current as Text, toEnglish);
        } else if (current.nodeType === Node.ELEMENT_NODE) {
          processElementAttrs(current as Element, toEnglish);
        }
        current = walker.nextNode();
      }
    };

    // Initial pass
    walkTree(document.body, isEnglish);

    if (!isEnglish) {
      return;
    }

    // Observe newly mounted views, modals, tooltips, and route transitions while English is active
    let rafId: number | null = null;
    const pendingNodes = new Set<Node>();

    const flush = () => {
      rafId = null;
      pendingNodes.forEach((node) => {
        if (document.body.contains(node)) {
          walkTree(node, true);
        }
      });
      pendingNodes.clear();
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target) {
          pendingNodes.add(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => pendingNodes.add(n));
        } else if (m.type === 'attributes' && m.target) {
          pendingNodes.add(m.target);
        }
      }
      if (pendingNodes.size > 0 && rafId === null) {
        rafId = window.requestAnimationFrame(flush);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    return () => {
      observer.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      // Restore all tracked original Spanish strings immediately when leaving English
      walkTree(document.body, false);
    };
  }, [isEnglish]);

  return null;
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  return (
    <I18nextProvider i18n={i18next}>
      <AutoTranslator />
      {children}
    </I18nextProvider>
  );
}
