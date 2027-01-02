/* PRE×GAME RU/EN translator. Isolated: never touches game state or handlers. */
(function () {
  "use strict";
  try {
    if (window.__PRE_GAME_TRANSLATOR_LOADED__) return;
    window.__PRE_GAME_TRANSLATOR_LOADED__ = true;

    var API = "/api/translate";
    var ATTRS = ["placeholder", "title", "aria-label"];
    var textStates = new WeakMap();
    var attrStates = new WeakMap();
    var textNodes = new Set();
    var elements = new Set();
    var cache = new Map();
    var language = "ru";
    var observer = null;
    var timer = 0;
    var busy = false;
    var stopped = false;

    function validText(value) {
      value = String(value || "");
      return value.trim().length > 0 && value.length <= 650 &&
        /[A-Za-zА-Яа-яЁё]/.test(value) && !/^https?:\/\//i.test(value.trim());
    }
    function skip(el) {
      if (!el || !el.tagName) return true;
      if (/^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT|OPTION|SVG|CANVAS|IFRAME)$/i.test(el.tagName)) return true;
      if (el.isContentEditable) return true;
      try { if (el.closest("[data-no-translate],#pregameLanguageToggle,#pregameEarlyDiagnostic,#startupErrorPanel")) return true; } catch (_) {}
      return false;
    }
    function cacheGet(key) {
      if (cache.has(key)) return cache.get(key);
      try {
        var value = localStorage.getItem("pregame-en:" + key);
        if (value) { cache.set(key, value); return value; }
      } catch (_) {}
      return null;
    }
    function cacheSet(key, value) {
      cache.set(key, value);
      try { localStorage.setItem("pregame-en:" + key, value); } catch (_) {}
    }
    function registerText(node) {
      if (!node || node.nodeType !== 3 || !node.parentElement || skip(node.parentElement)) return;
      var current = node.data;
      if (!validText(current)) return;
      var state = textStates.get(node);
      if (!state) {
        state = { original: current, translated: null };
        textStates.set(node, state);
      } else if (state.translated === current) {
        return;
      } else if (state.original !== current) {
        state.original = current;
        state.translated = null;
      }
      textNodes.add(node);
    }
    function registerElement(el) {
      if (!el || el.nodeType !== 1 || skip(el)) return;
      var state = attrStates.get(el);
      if (!state) { state = {}; attrStates.set(el, state); }
      ATTRS.forEach(function (attr) {
        var current = el.getAttribute(attr);
        if (!validText(current)) return;
        var old = state[attr];
        if (!old || (old.translated !== current && old.original !== current)) {
          state[attr] = { original: current, translated: null };
        }
        elements.add(el);
      });
    }
    function scan(root) {
      if (!root || stopped) return;
      if (root.nodeType === 1) registerElement(root);
      var doc = root.ownerDocument || document;
      var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) registerText(node);
      if (root.querySelectorAll) {
        var list = root.querySelectorAll("*");
        for (var i = 0; i < list.length; i++) registerElement(list[i]);
      }
    }
    function restoreRussian() {
      textNodes.forEach(function (node) {
        if (!node || !node.isConnected) { textNodes.delete(node); return; }
        var state = textStates.get(node);
        if (state && state.translated && node.data === state.translated) node.data = state.original;
        if (state) state.translated = null;
      });
      elements.forEach(function (el) {
        if (!el || !el.isConnected) { elements.delete(el); return; }
        var state = attrStates.get(el);
        if (!state) return;
        ATTRS.forEach(function (attr) {
          var item = state[attr];
          if (item && item.translated && el.getAttribute(attr) === item.translated) el.setAttribute(attr, item.original);
          if (item) item.translated = null;
        });
      });
    }
    function requestTranslations(values) {
      return fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ target: "en", texts: values })
      }).then(function (response) {
        if (!response.ok) throw new Error("Translation service HTTP " + response.status);
        return response.json();
      }).then(function (data) {
        if (!data || !Array.isArray(data.translations) || data.translations.length !== values.length) {
          throw new Error("Invalid translation response");
        }
        values.forEach(function (value, index) {
          var result = typeof data.translations[index] === "string" ? data.translations[index] : value;
          cacheSet(value, result);
        });
      });
    }
    function applyTranslation(items) {
      if (language !== "en" || stopped) return;
      items.forEach(function (item) {
        var translated = cacheGet(item.original.trim());
        if (!translated || translated === item.original.trim()) return;
        if (item.kind === "text") {
          if (item.node.isConnected && item.node.data === item.original) {
            var state = textStates.get(item.node);
            if (state) { state.translated = item.prefix + translated + item.suffix; item.node.data = state.translated; }
          }
        } else if (item.element.isConnected && item.element.getAttribute(item.attr) === item.original) {
          var attrs = attrStates.get(item.element);
          if (attrs && attrs[item.attr]) {
            attrs[item.attr].translated = translated;
            item.element.setAttribute(item.attr, translated);
          }
        }
      });
    }
    function translatePage() {
      if (busy || language !== "en" || stopped || !document.body) return;
      busy = true;
      try {
        scan(document.body);
        var items = [];
        textNodes.forEach(function (node) {
          if (!node || !node.isConnected) { textNodes.delete(node); return; }
          var state = textStates.get(node);
          if (!state || node.data !== state.original || !validText(state.original)) return;
          var raw = state.original;
          var trimmed = raw.trim();
          var leading = raw.slice(0, raw.indexOf(trimmed));
          var trailing = raw.slice(raw.indexOf(trimmed) + trimmed.length);
          items.push({ kind: "text", node: node, original: raw, prefix: leading, suffix: trailing });
        });
        elements.forEach(function (el) {
          if (!el || !el.isConnected) { elements.delete(el); return; }
          var state = attrStates.get(el);
          if (!state) return;
          ATTRS.forEach(function (attr) {
            var item = state[attr];
            if (item && item.translated === null && el.getAttribute(attr) === item.original && validText(item.original)) {
              items.push({ kind: "attr", element: el, attr: attr, original: item.original });
            }
          });
        });
        var unique = [];
        var seen = new Set();
        items.forEach(function (item) {
          var key = item.original.trim();
          if (!cacheGet(key) && !seen.has(key)) { seen.add(key); unique.push(key); }
        });
        var chain = Promise.resolve();
        for (var i = 0; i < unique.length; i += 10) {
          (function (batch) {
            chain = chain.then(function () { return requestTranslations(batch); });
          })(unique.slice(i, i + 10));
        }
        chain.then(function () { applyTranslation(items); }).catch(function (error) {
          console.warn("[PRE×GAME translator] Translation unavailable; original text retained.", error);
        }).finally(function () { busy = false; });
      } catch (error) {
        busy = false;
        console.warn("[PRE×GAME translator] Safe failure; game remains active.", error);
      }
    }
    function schedule() {
      if (timer || language !== "en" || stopped) return;
      timer = window.setTimeout(function () { timer = 0; translatePage(); }, 500);
    }
    function setLanguage(next) {
      language = next === "en" ? "en" : "ru";
      try { localStorage.setItem("pregame-language", language); } catch (_) {}
      var button = document.getElementById("pregameLanguageToggle");
      if (button) {
        button.textContent = language === "ru" ? "🇷🇺 RU" : "🇬🇧 EN";
        button.setAttribute("aria-label", language === "ru" ? "Switch to English" : "Переключить на русский");
      }
      if (language === "ru") restoreRussian();
      else schedule();
      try { window.dispatchEvent(new CustomEvent("pregame:languagechange", { detail: { language: language } })); } catch (_) {}
    }
    function mount() {
      try {
        if (!document.body || document.getElementById("pregameLanguageToggle")) return;
        var style = document.createElement("style");
        style.textContent = "#pregameLanguageToggle{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 72px);z-index:9999;border:1px solid #38bdf8;border-radius:999px;background:#0f172a;color:#f8fafc;padding:8px 12px;font:800 12px system-ui;box-shadow:0 4px 16px #0008;cursor:pointer}";
        document.head.appendChild(style);
        var button = document.createElement("button");
        button.id = "pregameLanguageToggle";
        button.type = "button";
        button.textContent = "🇷🇺 RU";
        button.addEventListener("click", function () { setLanguage(language === "ru" ? "en" : "ru"); });
        document.body.appendChild(button);
        var saved = "ru";
        try { saved = localStorage.getItem("pregame-language") || "ru"; } catch (_) {}
        if (observer) observer.disconnect();
        observer = new MutationObserver(function (records) {
          if (language !== "en" || stopped) return;
          records.forEach(function (record) {
            if (record.type === "characterData") registerText(record.target);
            else record.addedNodes.forEach(function (node) {
              if (node.nodeType === 1) scan(node);
              else registerText(node);
            });
          });
          schedule();
        });
        observer.observe(document.body, { subtree: true, childList: true, characterData: true });
        setLanguage(saved);
      } catch (error) {
        console.warn("[PRE×GAME translator] Could not initialize; game remains active.", error);
      }
    }

    // Wait until the main app has started; translator is strictly non-blocking.
    function delayedMount() { window.setTimeout(mount, 1800); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", delayedMount, { once: true });
    else delayedMount();

    window.PREgameTranslator = {
      setLanguage: setLanguage,
      getLanguage: function () { return language; }
    };
  } catch (error) {
    console.warn("[PRE×GAME translator] Disabled after safe initialization failure.", error);
  }
})();