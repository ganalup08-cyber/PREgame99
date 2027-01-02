/* PRE×GAME bilingual translator. Isolated from game logic. */
(function () {
  "use strict";
  try {
    if (window.__PRE_GAME_TRANSLATOR_LOADED__) return;
    window.__PRE_GAME_TRANSLATOR_LOADED__ = true;

    var API = "/api/translate";
    var ATTRS = ["placeholder", "title", "aria-label"];
    var textState = new WeakMap();
    var attrState = new WeakMap();
    var nodes = new Set();
    var attrs = new Set();
    var cache = new Map();
    var language = "ru";
    var observer = null;
    var timer = 0;
    var busy = false;
    var status = "";

    function valid(value) {
      return typeof value === "string" && value.trim().length > 0 &&
        value.length <= 650 && /[A-Za-zА-Яа-яЁё]/.test(value) &&
        !/^https?:\/\//i.test(value.trim());
    }
    function ignored(el) {
      if (!el || !el.tagName || el.isContentEditable) return true;
      if (/^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT|OPTION|SVG|CANVAS|IFRAME)$/i.test(el.tagName)) return true;
      try { return !!el.closest("[data-no-translate],#pregameLanguageToggle,#pregameTranslateStatus,#pregameEarlyDiagnostic,#startupErrorPanel"); }
      catch (_) { return false; }
    }
    function cacheKey(target, value) { return "pregame-" + target + ":" + value; }
    function getCache(target, value) {
      var key = cacheKey(target, value);
      if (cache.has(key)) return cache.get(key);
      try {
        var saved = localStorage.getItem(key);
        if (saved) { cache.set(key, saved); return saved; }
      } catch (_) {}
      return null;
    }
    function putCache(target, value, translated) {
      var key = cacheKey(target, value);
      cache.set(key, translated);
      try { localStorage.setItem(key, translated); } catch (_) {}
    }
    function registerText(node) {
      if (!node || node.nodeType !== 3 || !node.parentElement || ignored(node.parentElement)) return;
      var value = node.data;
      if (!valid(value)) return;
      var state = textState.get(node);
      if (!state) {
        state = { original: value, translated: null };
        textState.set(node, state);
      } else if (state.translated === value) {
        return;
      } else if (state.original !== value) {
        state.original = value;
        state.translated = null;
      }
      nodes.add(node);
    }
    function registerElement(el) {
      if (!el || el.nodeType !== 1 || ignored(el)) return;
      var state = attrState.get(el);
      if (!state) { state = {}; attrState.set(el, state); }
      ATTRS.forEach(function (name) {
        var value = el.getAttribute(name);
        if (!valid(value)) return;
        var old = state[name];
        if (!old || (old.translated !== value && old.original !== value)) {
          state[name] = { original: value, translated: null };
        }
        attrs.add(el);
      });
    }
    function scan(root) {
      if (!root) return;
      if (root.nodeType === 1) registerElement(root);
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) registerText(node);
      if (root.querySelectorAll) root.querySelectorAll("*").forEach(registerElement);
    }
    function restoreOriginal() {
      nodes.forEach(function (node) {
        if (!node || !node.isConnected) { nodes.delete(node); return; }
        var state = textState.get(node);
        if (state && state.translated !== null && node.data === state.translated) node.data = state.original;
        if (state) state.translated = null;
      });
      attrs.forEach(function (el) {
        if (!el || !el.isConnected) { attrs.delete(el); return; }
        var state = attrState.get(el);
        if (!state) return;
        ATTRS.forEach(function (name) {
          var item = state[name];
          if (item && item.translated !== null && el.getAttribute(name) === item.translated) el.setAttribute(name, item.original);
          if (item) item.translated = null;
        });
      });
    }
    function setStatus(message, isError) {
      status = message;
      var el = document.getElementById("pregameTranslateStatus");
      if (el) {
        el.textContent = message;
        el.style.color = isError ? "#fecaca" : "#bae6fd";
      }
    }
    function requestBatch(values, target) {
      var controller = new AbortController();
      var timeout = setTimeout(function () { controller.abort(); }, 15000);
      return fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({ target: target, texts: values })
      }).then(function (response) {
        if (!response.ok) throw new Error("API HTTP " + response.status);
        return response.json();
      }).then(function (data) {
        if (!data || !Array.isArray(data.translations) || data.translations.length !== values.length) {
          throw new Error("Некорректный ответ API");
        }
        values.forEach(function (value, i) {
          var translated = data.translations[i];
          if (typeof translated === "string" && translated.trim()) putCache(target, value, translated);
        });
        return data;
      }).catch(function (error) {
        if (error && error.name === "AbortError") throw new Error("Сервер перевода не ответил за 15 секунд");
        throw error;
      }).finally(function () { clearTimeout(timeout); });
    }
    function translatePage() {
      if (busy || !document.body) return;
      busy = true;
      var target = language;
      try {
        scan(document.body);
        var items = [];
        nodes.forEach(function (node) {
          if (!node || !node.isConnected) { nodes.delete(node); return; }
          var state = textState.get(node);
          if (!state || node.data !== state.original || !valid(state.original)) return;
          items.push({ type: "text", node: node, original: state.original });
        });
        attrs.forEach(function (el) {
          if (!el || !el.isConnected) { attrs.delete(el); return; }
          var state = attrState.get(el);
          if (!state) return;
          ATTRS.forEach(function (name) {
            var item = state[name];
            if (item && item.translated === null && el.getAttribute(name) === item.original && valid(item.original)) {
              items.push({ type: "attr", el: el, name: name, original: item.original });
            }
          });
        });

        var unique = [];
        var seen = new Set();
        items.forEach(function (item) {
          var key = item.original.trim();
          if (getCache(target, key) === null && !seen.has(key)) { seen.add(key); unique.push(key); }
        });
        setStatus("Перевод… " + items.length, false);
        var chain = Promise.resolve();
        for (var i = 0; i < unique.length; i += 10) {
          (function (batch) { chain = chain.then(function () { return requestBatch(batch, target); }); })(unique.slice(i, i + 10));
        }
        chain.then(function () {
          if (language !== target) return;
          var count = 0;
          items.forEach(function (item) {
            var key = item.original.trim();
            var translated = getCache(target, key);
            if (!translated || translated.trim().toLowerCase() === key.toLowerCase()) return;
            if (item.type === "text" && item.node.isConnected && item.node.data === item.original) {
              var state = textState.get(item.node);
              if (state) {
                var leading = item.original.slice(0, item.original.indexOf(key));
                var trailing = item.original.slice(item.original.indexOf(key) + key.length);
                state.translated = leading + translated + trailing;
                item.node.data = state.translated;
                count++;
              }
            } else if (item.type === "attr" && item.el.isConnected && item.el.getAttribute(item.name) === item.original) {
              var states = attrState.get(item.el);
              if (states && states[item.name]) {
                states[item.name].translated = translated;
                item.el.setAttribute(item.name, translated);
                count++;
              }
            }
          });
          setStatus(count ? "Переведено: " + count : "Нет новых переводов", false);
        }).catch(function (error) {
          console.warn("[PRE×GAME translator]", error);
          setStatus("Ошибка перевода: " + (error.message || "API недоступен"), true);
        }).finally(function () { busy = false; });
      } catch (error) {
        busy = false;
        console.warn("[PRE×GAME translator]", error);
        setStatus("Ошибка переводчика", true);
      }
    }
    function schedule() {
      if (timer) clearTimeout(timer);
      timer = window.setTimeout(function () { timer = 0; translatePage(); }, 350);
    }
    function setLanguage(next) {
      language = next === "en" ? "en" : "ru";
      try { localStorage.setItem("pregame-language", language); } catch (_) {}
      restoreOriginal();
      var button = document.getElementById("pregameLanguageToggle");
      if (button) {
        button.textContent = language === "ru" ? "🇷🇺 RU" : "🇬🇧 EN";
        button.setAttribute("aria-label", language === "ru" ? "Switch to English" : "Переключить на русский");
      }
      setStatus(language === "ru" ? "Русский" : "Подготовка перевода…", false);
      scan(document.body);
      schedule();
      try { window.dispatchEvent(new CustomEvent("pregame:languagechange", { detail: { language: language } })); } catch (_) {}
    }
    function mount() {
      try {
        if (!document.body) return;
        if (!document.getElementById("pregameLanguageToggle")) {
          var style = document.createElement("style");
          style.textContent = "#pregameLanguageToggle{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 72px);z-index:9999;border:1px solid #38bdf8;border-radius:999px;background:#0f172a;color:#f8fafc;padding:8px 12px;font:800 12px system-ui;box-shadow:0 4px 16px #0008;cursor:pointer}#pregameTranslateStatus{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 112px);z-index:9998;background:#0f172acc;color:#bae6fd;padding:4px 7px;border-radius:6px;font:11px system-ui;pointer-events:none;max-width:70vw}";
          document.head.appendChild(style);
          var button = document.createElement("button");
          button.id = "pregameLanguageToggle";
          button.type = "button";
          button.addEventListener("click", function () { setLanguage(language === "ru" ? "en" : "ru"); });
          document.body.appendChild(button);
        }
        if (!document.getElementById("pregameTranslateStatus")) {
          var badge = document.createElement("div");
          badge.id = "pregameTranslateStatus";
          document.body.appendChild(badge);
        }
        var saved = "ru";
        try { saved = localStorage.getItem("pregame-language") || "ru"; } catch (_) {}
        if (observer) observer.disconnect();
        observer = new MutationObserver(function (records) {
          records.forEach(function (record) {
            if (record.type === "characterData") registerText(record.target);
            else record.addedNodes.forEach(function (node) {
              if (node.nodeType === 1) scan(node); else registerText(node);
            });
          });
          if (language) schedule();
        });
        observer.observe(document.body, { subtree: true, childList: true, characterData: true });
        setLanguage(saved);
      } catch (error) { console.warn("[PRE×GAME translator] Init failed", error); }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(mount, 1200); }, { once: true });
    else setTimeout(mount, 1200);
    window.PREgameTranslator = { setLanguage: setLanguage, getLanguage: function () { return language; } };
  } catch (error) { console.warn("[PRE×GAME translator] Disabled", error); }
})();