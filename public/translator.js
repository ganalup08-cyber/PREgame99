/* PRE×GAME bilingual translator — isolated from game logic. */
(function () {
  "use strict";
  const API = "/api/translate";
  const CACHE_PREFIX = "pregame-translation-v1:";
  const ATTRS = ["placeholder", "title", "aria-label"];
  const textState = new WeakMap();
  const attrState = new WeakMap();
  const liveTextNodes = new Set();
  const liveElements = new Set();
  const memoryCache = new Map();
  let language = "ru";
  let observer = null;
  let scanning = false;
  let scheduled = false;
  let applying = false;

  function cacheKey(target, value) { return CACHE_PREFIX + target + ":" + value; }
  function getCached(target, value) {
    const key = target + ":" + value;
    if (memoryCache.has(key)) return memoryCache.get(key);
    try {
      const stored = localStorage.getItem(cacheKey(target, value));
      if (stored) { memoryCache.set(key, stored); return stored; }
    } catch (_) {}
    return null;
  }
  function setCached(target, value, translated) {
    const key = target + ":" + value;
    memoryCache.set(key, translated);
    try { localStorage.setItem(cacheKey(target, value), translated); } catch (_) {}
  }
  function shouldSkipElement(el) {
    if (!el || !el.tagName) return true;
    if (/^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT|OPTION|SVG|CANVAS)$/i.test(el.tagName)) return true;
    if (el.isContentEditable || el.closest("[data-no-translate]")) return true;
    return false;
  }
  function isTranslatable(value) {
    const s = String(value || "").trim();
    return !!s && s.length <= 650 && /[\p{L}]/u.test(s) && !/^https?:\/\//i.test(s);
  }
  function addText(node) {
    if (!node || node.nodeType !== 3 || !node.parentElement || shouldSkipElement(node.parentElement)) return;
    const value = node.data;
    if (!isTranslatable(value)) return;
    const state = textState.get(node);
    if (state && state.translated === value) return;
    if (state && state.original !== value) state.original = value;
    else if (!state) textState.set(node, { original: value, translated: null });
    liveTextNodes.add(node);
  }
  function addElement(el) {
    if (!el || el.nodeType !== 1 || shouldSkipElement(el)) return;
    let state = attrState.get(el);
    if (!state) { state = {}; attrState.set(el, state); }
    for (const attr of ATTRS) {
      const value = el.getAttribute(attr);
      if (!isTranslatable(value)) continue;
      const old = state[attr];
      if (old && old.translated === value) continue;
      if (!old || old.original !== value) state[attr] = { original: value, translated: null };
      liveElements.add(el);
    }
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 1) addElement(root);
    const doc = root.ownerDocument || document;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) addText(node);
    if (root.querySelectorAll) root.querySelectorAll("*").forEach(addElement);
  }
  function restoreRussian() {
    liveTextNodes.forEach(node => {
      if (!node || !node.isConnected) { liveTextNodes.delete(node); return; }
      const state = textState.get(node);
      if (state && state.translated && node.data === state.translated) node.data = state.original;
      if (state) state.translated = null;
    });
    liveElements.forEach(el => {
      if (!el || !el.isConnected) { liveElements.delete(el); return; }
      const state = attrState.get(el);
      if (!state) return;
      ATTRS.forEach(attr => {
        const item = state[attr];
        if (item && item.translated && el.getAttribute(attr) === item.translated) el.setAttribute(attr, item.original);
        if (item) item.translated = null;
      });
    });
  }
  async function translateBatch(items, target) {
    const unique = [];
    const seen = new Set();
    for (const item of items) {
      const value = item.original.trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      unique.push(value);
    }
    const missing = unique.filter(value => !getCached(target, value));
    for (let i = 0; i < missing.length; i += 20) {
      const chunk = missing.slice(i, i + 20);
      try {
        const response = await fetch(API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target, texts: chunk }),
          cache: "no-store"
        });
        if (!response.ok) throw new Error("Translation service HTTP " + response.status);
        const data = await response.json();
        if (!Array.isArray(data.translations) || data.translations.length !== chunk.length) throw new Error("Invalid translation response");
        chunk.forEach((value, index) => {
          const translated = typeof data.translations[index] === "string" ? data.translations[index] : value;
          setCached(target, value, translated);
        });
      } catch (error) {
        console.warn("[PREGAME TRANSLATOR]", error);
        // Translation failure never blocks or hides the original interface.
      }
    }
    if (language !== target) return;
    applying = true;
    try {
      items.forEach(item => {
        const translated = getCached(target, item.original.trim());
        if (!translated || translated === item.original) return;
        if (item.kind === "text") {
          if (item.node.isConnected && item.node.data === item.original) {
            const state = textState.get(item.node);
            state.translated = translated;
            item.node.data = translated;
          }
        } else if (item.element.isConnected) {
          const state = attrState.get(item.element);
          const attrStateItem = state && state[item.attr];
          if (attrStateItem && item.element.getAttribute(item.attr) === item.original) {
            attrStateItem.translated = translated;
            item.element.setAttribute(item.attr, translated);
          }
        }
      });
    } finally {
      applying = false;
    }
  }
  async function translateVisible() {
    if (scanning || language !== "en") return;
    scanning = true;
    try {
      scan(document.body);
      const tasks = [];
      liveTextNodes.forEach(node => {
        if (!node || !node.isConnected) { liveTextNodes.delete(node); return; }
        const state = textState.get(node);
        if (state && node.data === state.original && isTranslatable(state.original)) {
          tasks.push({ kind: "text", node, original: state.original });
        }
      });
      liveElements.forEach(el => {
        if (!el || !el.isConnected) { liveElements.delete(el); return; }
        const state = attrState.get(el);
        if (!state) return;
        ATTRS.forEach(attr => {
          const item = state[attr];
          if (item && item.translated === null && el.getAttribute(attr) === item.original && isTranslatable(item.original)) {
            tasks.push({ kind: "attr", element: el, attr, original: item.original });
          }
        });
      });
      const chunks = [];
      for (let i = 0; i < tasks.length; i += 40) chunks.push(tasks.slice(i, i + 40));
      for (const chunk of chunks) await translateBatch(chunk, "en");
    } finally {
      scanning = false;
    }
  }
  function scheduleScan() {
    if (scheduled || language !== "en") return;
    scheduled = true;
    setTimeout(() => { scheduled = false; translateVisible(); }, 180);
  }
  function setLanguage(next) {
    language = next === "en" ? "en" : "ru";
    try { localStorage.setItem("pregame-language", language); } catch (_) {}
    const button = document.getElementById("pregameLanguageToggle");
    if (button) {
      button.textContent = language === "ru" ? "🇷🇺 RU" : "🇬🇧 EN";
      button.setAttribute("aria-label", language === "ru" ? "Switch to English" : "Переключить на русский");
    }
    if (language === "ru") restoreRussian();
    else scheduleScan();
    window.dispatchEvent(new CustomEvent("pregame:languagechange", { detail: { language } }));
  }
  function mount() {
    if (document.getElementById("pregameLanguageToggle")) return;
    const style = document.createElement("style");
    style.textContent = "#pregameLanguageToggle{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 72px);z-index:1000000;border:1px solid #38bdf8;border-radius:999px;background:#0f172a;color:#f8fafc;padding:8px 12px;font:800 12px system-ui;box-shadow:0 4px 16px #0008;cursor:pointer}#pregameLanguageToggle:active{transform:scale(.96)}";
    document.head.appendChild(style);
    const button = document.createElement("button");
    button.id = "pregameLanguageToggle";
    button.type = "button";
    button.addEventListener("click", () => setLanguage(language === "ru" ? "en" : "ru"));
    document.body.appendChild(button);
    let saved = "ru";
    try { saved = localStorage.getItem("pregame-language") || "ru"; } catch (_) {}
    setLanguage(saved);
    observer = new MutationObserver(records => {
      if (applying || language !== "en") return;
      records.forEach(record => {
        if (record.type === "characterData") addText(record.target);
        else {
          record.addedNodes.forEach(node => {
            if (node.nodeType === 1) scan(node);
            else addText(node);
          });
          if (record.type === "attributes") addElement(record.target);
        }
      });
      scheduleScan();
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    if (language === "en") scheduleScan();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  window.PREgameTranslator = { setLanguage, getLanguage: () => language };
})();
