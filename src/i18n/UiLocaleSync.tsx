import { useEffect, useRef } from 'react';
import type { AppLanguage } from '../engine/types.ts';
import { translateUiPhrase } from './uiDictionary.ts';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'NOSCRIPT', 'SVG']);
const TRANSLATABLE_ATTRS = ['title', 'placeholder', 'aria-label'] as const;

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.getAttribute('data-no-translate') === 'true') return true;
    if (cur.getAttribute('contenteditable') === 'true') return true;
    cur = cur.parentElement;
  }
  return false;
}

/**
 * Synchronizes platform/studio/HUD UI text nodes and accessibility attributes with the selected
 * language using an exact UI phrase dictionary. Strictly ignores `[data-no-translate="true"]`
 * regions (player chat messages, creator announcements, creator-built custom UI) and code/input values.
 */
export function UiLocaleSync({ language }: { language: AppLanguage }) {
  const originalTextMap = useRef<WeakMap<Text, string>>(new WeakMap());
  const originalAttrMap = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const langRef = useRef<AppLanguage>(language);
  langRef.current = language;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = language;

    const textOrig = originalTextMap.current;
    const attrOrig = originalAttrMap.current;

    const processTextNode = (node: Text, activeLang: AppLanguage) => {
      if (shouldSkipElement(node.parentElement)) return;
      const current = node.nodeValue ?? '';
      if (!current.trim()) return;

      let source = textOrig.get(node);
      if (source === undefined) {
        source = current;
        textOrig.set(node, source);
      } else if (activeLang === 'th') {
        if (current !== source) {
          node.nodeValue = source;
        }
        return;
      }

      const next = activeLang === 'th' ? source : translateUiPhrase(source, activeLang);
      if (next !== current) {
        node.nodeValue = next;
      }
    };

    const processAttributes = (el: Element, activeLang: AppLanguage) => {
      if (el.getAttribute('data-no-translate') === 'true') return;
      // Check ancestor opt-out (but still allow placeholder on standard non-chat inputs)
      let ancestor = el.parentElement;
      while (ancestor) {
        if (ancestor.getAttribute('data-no-translate') === 'true') return;
        ancestor = ancestor.parentElement;
      }

      let stored = attrOrig.get(el);
      for (let i = 0; i < TRANSLATABLE_ATTRS.length; i++) {
        const attr = TRANSLATABLE_ATTRS[i];
        const curVal = el.getAttribute(attr);
        if (!curVal) continue;
        if (!stored) {
          stored = {};
          attrOrig.set(el, stored);
        }
        if (stored[attr] === undefined) {
          stored[attr] = curVal;
        }
        const source = stored[attr];
        const nextVal = activeLang === 'th' ? source : translateUiPhrase(source, activeLang);
        if (nextVal !== curVal) {
          el.setAttribute(attr, nextVal);
        }
      }
    };

    const walkSubtree = (root: Node, activeLang: AppLanguage) => {
      if (root.nodeType === Node.TEXT_NODE) {
        processTextNode(root as Text, activeLang);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const rootEl = root as Element;
      if (shouldSkipElement(rootEl) && rootEl.tagName !== 'TEXTAREA') return;

      processAttributes(rootEl, activeLang);

      const walker = document.createTreeWalker(
        rootEl,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode: (n) => {
            if (n.nodeType === Node.ELEMENT_NODE) {
              const el = n as Element;
              if (el.getAttribute('data-no-translate') === 'true') return NodeFilter.FILTER_REJECT;
              if (el.getAttribute('contenteditable') === 'true') return NodeFilter.FILTER_REJECT;
              if (SKIP_TAGS.has(el.tagName) && el.tagName !== 'TEXTAREA') return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
          },
        }
      );

      let cur: Node | null = walker.nextNode();
      while (cur) {
        if (cur.nodeType === Node.TEXT_NODE) {
          processTextNode(cur as Text, activeLang);
        } else if (cur.nodeType === Node.ELEMENT_NODE) {
          processAttributes(cur as Element, activeLang);
        }
        cur = walker.nextNode();
      }
    };

    let isApplying = false;
    const applyAll = (nodes?: Node[]) => {
      if (isApplying) return;
      isApplying = true;
      try {
        const active = langRef.current;
        if (!nodes) {
          walkSubtree(document.body, active);
        } else {
          for (let i = 0; i < nodes.length; i++) {
            walkSubtree(nodes[i], active);
          }
        }
      } finally {
        isApplying = false;
      }
    };

    applyAll();

    const observer = new MutationObserver((mutations) => {
      if (isApplying || langRef.current === 'th') return;
      const targets: Node[] = [];
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => targets.push(n));
        } else if (m.type === 'characterData' && m.target) {
          // Reset cached source if React updated the underlying dynamic text node
          const tNode = m.target as Text;
          const prevTranslated = textOrig.get(tNode);
          if (prevTranslated !== undefined && tNode.nodeValue !== translateUiPhrase(prevTranslated, langRef.current)) {
            textOrig.set(tNode, tNode.nodeValue ?? '');
          }
          targets.push(tNode);
        }
      }
      if (targets.length > 0) {
        applyAll(targets);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
    };
  }, [language]);

  return null;
}
