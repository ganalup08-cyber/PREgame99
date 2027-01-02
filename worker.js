const H = "https:" + "//";
const REQUIRED_CHANNELS = [
  { username: "@PREgameapp", title: "PRE×app×game", url: H + "t.me/PREgameapp" },
  { username: "@LRT110", title: "P.R.E • Casino & Gift", url: H + "t.me/LRT110" }
];

const CASINO_BOT_URL = H + "t.me/Lar_O4kabot";

const CARS_CATALOG = [
  { id: "priora", name: "Lada Priora Black", class: "Сток", speed: 62, handling: 68, multiplier: 1.0, unlockType: "free", price: 0, color: "#38bdf8" },
  { id: "m5f90", name: "BMW M5 F90 Comp", class: "Спорт", speed: 74, handling: 76, multiplier: 1.2, unlockType: "sub", price: 0, color: "#3b82f6" },
  { id: "supra", name: "Toyota Supra A80", class: "Дрифт", speed: 79, handling: 84, multiplier: 1.35, unlockType: "ref", price: 3, color: "#f97316" },
  { id: "e63s", name: "Mercedes-AMG E63 S", class: "Бизнес-спорт", speed: 83, handling: 80, multiplier: 1.5, unlockType: "coins", price: 2500, color: "#a855f7" },
  { id: "gtr35", name: "Nissan GT-R R35 Nismo", class: "Суперкар", speed: 89, handling: 88, multiplier: 1.75, unlockType: "coins", price: 7500, color: "#ef4444" },
  { id: "gt3rs", name: "Porsche 911 GT3 RS", class: "Трек-VIP", speed: 93, handling: 95, multiplier: 2.0, unlockType: "stars", price: 75, color: "#22c55e" },
  { id: "svj", name: "Lamborghini Aventador SVJ", class: "Гиперкар", speed: 97, handling: 94, multiplier: 2.5, unlockType: "stars", price: 150, color: "#eab308" },
  { id: "chiron", name: "Bugatti Chiron Pur Sport", class: "Легенда", speed: 100, handling: 98, multiplier: 3.0, unlockType: "stars", price: 300, color: "#ec4899" }
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

async function tgApi(token, method, body) {
  const res = await fetch(H + "api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return res.json();
}
async function addColumn(db, table, column, ddl) {
  // Не скрываем реальные ошибки D1: сначала проверяем схему, затем добавляем
  // только отсутствующую колонку. Повторный ALTER больше не нужен.
  const info = await db.prepare(`PRAGMA table_info("${table}")`).all();
  const columns = info.results || [];
  if (columns.some(item => item.name === column)) return;
  await db.prepare(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${ddl}`).run();
  const verify = await db.prepare(`PRAGMA table_info("${table}")`).all();
  if (!(verify.results || []).some(item => item.name === column)) {
    throw new Error(`D1 migration failed: ${table}.${column} was not created`);
  }
}

async function fixColumnType(db, table, column, expectedType) {
  try {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all();
    const col = info.find(c => c.name === column);
    if (col && col.type.toLowerCase() !== expectedType.toLowerCase()) {
      const all = await db.prepare(`SELECT * FROM ${table}`).all();
      const cols = all[0] ? Object.keys(all[0]) : [];
      const newCols = cols.map(c => c === column ? `"${column}" ${expectedType}` : `"${c}"`).join(", ");
      const tmp = `${table}_tmp`;
      await db.prepare(`CREATE TABLE ${tmp} (${newCols})`).run();
      if (all.length) {
        const vals = all.map(r => "(" + cols.map(c => JSON.stringify(r[c])).join(", ") + ")").join(", ");
        await db.prepare(`INSERT INTO ${tmp} SELECT ${cols.join(", ")} FROM ${table}`).run();
      }
      await db.prepare(`DROP TABLE ${table}`).run();
      await db.prepare(`ALTER TABLE ${tmp} RENAME TO ${table}`).run();
    }
  } catch (e) {
    // Игнорируем ошибки миграции типов колонок
  }
}

// Схема создаётся один раз на изолят: повторные ALTER на каждый запрос не нужны.
let schemaPromise = null;

async function ensureSchema(db) {
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
  // D1: создаём таблицы отдельными запросами. Это надёжнее, чем DDL внутри batch,
  // и позволяет точно увидеть SQL-ошибку конкретной таблицы.
  const schemaStatements = [
    db.prepare(`CREATE TABLE IF NOT EXISTS bot_treasury (
      id INTEGER PRIMARY KEY,
      stars_earned INTEGER DEFAULT 0,
      coins_earned INTEGER DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY,
      username TEXT DEFAULT '',
      first_name TEXT DEFAULT '',
      referrer_id INTEGER,
      coins INTEGER DEFAULT 0,
      stars_balance INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      games_played INTEGER DEFAULT 0,
      best_score INTEGER DEFAULT 0,
      total_distance REAL DEFAULT 0,
      selected_car TEXT DEFAULT 'priora',
      referrals_count INTEGER DEFAULT 0,
      is_subscribed INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS user_cars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      car_id TEXT NOT NULL,
      UNIQUE (user_id, car_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS star_payments (
      charge_id TEXT PRIMARY KEY,
      user_id INTEGER,
      car_id TEXT,
      amount INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS leaderboard (
      user_id INTEGER PRIMARY KEY,
      username TEXT DEFAULT '',
      first_name TEXT DEFAULT '',
      car_id TEXT DEFAULT 'priora',
      car_name TEXT DEFAULT '',
      score INTEGER DEFAULT 0,
      updated_at INTEGER DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS mp_rooms (
      id TEXT PRIMARY KEY,
      host_id INTEGER,
      host_name TEXT,
      mode TEXT,
      currency TEXT DEFAULT 'coins',
      bet INTEGER DEFAULT 0,
      status TEXT DEFAULT 'waiting',
      created_at INTEGER,
      started_at INTEGER DEFAULT 0,
      winner_name TEXT DEFAULT ''
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS mp_players (
      room_id TEXT,
      user_id INTEGER,
      name TEXT,
      car_id TEXT,
      car_color TEXT,
      x REAL DEFAULT 0,
      y REAL DEFAULT 0,
      angle REAL DEFAULT 0,
      score REAL DEFAULT 0,
      alive INTEGER DEFAULT 1,
      updated_at INTEGER,
      PRIMARY KEY (room_id, user_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS durak_cosmetics (user_id INTEGER NOT NULL, cosmetic_id TEXT NOT NULL, purchased_at INTEGER DEFAULT 0, PRIMARY KEY(user_id,cosmetic_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS durak_user_settings (user_id INTEGER PRIMARY KEY, card_style TEXT DEFAULT "classic", sticker_pack TEXT DEFAULT "emoji")`),
    db.prepare(`CREATE TABLE IF NOT EXISTS game_cosmetics (user_id INTEGER NOT NULL, game_type TEXT NOT NULL, cosmetic_id TEXT NOT NULL, purchased_at INTEGER DEFAULT 0, PRIMARY KEY(user_id,game_type,cosmetic_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS card_rooms (
      id TEXT PRIMARY KEY,
      game_type TEXT,
      host_id INTEGER,
      host_name TEXT,
      currency TEXT DEFAULT 'coins',
      bet INTEGER DEFAULT 0,
      status TEXT DEFAULT 'waiting',
      state_json TEXT DEFAULT '{}',
      winner_name TEXT DEFAULT '',
      created_at INTEGER,
      updated_at INTEGER
    )`)
  ];
  for (const statement of schemaStatements) {
    await statement.run();
  }
  // Миграции для баз, созданных до текущей схемы.
  // Сначала добавляем колонку в существующей базе, и только потом используем её в INSERT.
  await addColumn(db, "bot_treasury", "coins_earned", "INTEGER DEFAULT 0");
  await db.prepare("INSERT OR IGNORE INTO bot_treasury (id, stars_earned, coins_earned) VALUES (1, 0, 0)").run();
  await addColumn(db, "users", "stars_balance", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "wins", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "losses", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "games_played", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "coins", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "best_score", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "total_distance", "REAL DEFAULT 0");
  await addColumn(db, "users", "selected_car", "TEXT DEFAULT 'priora'");
  await addColumn(db, "users", "referrals_count", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "is_subscribed", "INTEGER DEFAULT 0");
  await addColumn(db, "users", "referrer_id", "INTEGER");
  await addColumn(db, "user_cars", "car_id", "TEXT");
  await addColumn(db, "star_payments", "amount", "INTEGER DEFAULT 0");
  await addColumn(db, "leaderboard", "updated_at", "INTEGER DEFAULT 0");
  await addColumn(db, "mp_rooms", "currency", "TEXT DEFAULT 'coins'");
  await addColumn(db, "mp_rooms", "bet", "INTEGER DEFAULT 0");
  await addColumn(db, "mp_rooms", "extra_json", "TEXT DEFAULT '{}'");
  await addColumn(db, "mp_rooms", "pot", "TEXT DEFAULT '{\"coins\":0,\"stars\":0}'");
  await addColumn(db, "mp_rooms", "max_players", "INTEGER DEFAULT 4");
  // Дополняем старые таблицы комнат, созданные предыдущими версиями Worker.
  await addColumn(db, "mp_players", "name", "TEXT DEFAULT ''");
  await addColumn(db, "mp_players", "car_id", "TEXT DEFAULT 'priora'");
  await addColumn(db, "mp_players", "car_color", "TEXT DEFAULT '#38bdf8'");
  await addColumn(db, "mp_players", "x", "REAL DEFAULT 0");
  await addColumn(db, "mp_players", "y", "REAL DEFAULT 0");
  await addColumn(db, "mp_players", "angle", "REAL DEFAULT 0");
  await addColumn(db, "mp_players", "score", "REAL DEFAULT 0");
  await addColumn(db, "mp_players", "alive", "INTEGER DEFAULT 1");
  await addColumn(db, "mp_players", "updated_at", "INTEGER DEFAULT 0");
  await addColumn(db, "card_rooms", "game_type", "TEXT DEFAULT 'durak'");
  await addColumn(db, "card_rooms", "host_id", "INTEGER");
  await addColumn(db, "card_rooms", "host_name", "TEXT DEFAULT ''");
  await addColumn(db, "card_rooms", "currency", "TEXT DEFAULT 'coins'");
  await addColumn(db, "card_rooms", "bet", "INTEGER DEFAULT 0");
  await addColumn(db, "card_rooms", "status", "TEXT DEFAULT 'waiting'");
  await addColumn(db, "card_rooms", "state_json", "TEXT DEFAULT '{}'");
  await addColumn(db, "card_rooms", "winner_name", "TEXT DEFAULT ''");
  await addColumn(db, "card_rooms", "created_at", "INTEGER DEFAULT 0");
  await addColumn(db, "card_rooms", "updated_at", "INTEGER DEFAULT 0");
  })().catch((e) => {
    // Сбой миграции не должен ронять Worker — сброс кэша позволит повторить попытку.
    schemaPromise = null;
    throw e;
  });
  return schemaPromise;
}

/**
 * Единый расчёт банка: 1% комиссии клуба с банка каждой платной игры.
 * Бесплатные столы/комнаты (bet=0) не трогают казну и не начисляют монеты.
 */
function settlePot(db, { currency, totalPot, winnerId }) {
  const pot = Math.max(0, Math.floor(Number(totalPot) || 0));
  if (!winnerId || pot <= 0) return [];
  const fee = Math.floor(pot * 0.01);
  const prize = pot - fee;
  const queries = [];
  if (currency === "stars") {
    queries.push(
      db.prepare("UPDATE bot_treasury SET stars_earned = COALESCE(stars_earned, 0) + ? WHERE id = 1").bind(fee),
      db.prepare("UPDATE users SET stars_balance = COALESCE(stars_balance, 0) + ? WHERE user_id = ?").bind(prize, winnerId)
    );
  } else {
    queries.push(
      db.prepare("UPDATE bot_treasury SET coins_earned = COALESCE(coins_earned, 0) + ? WHERE id = 1").bind(fee),
      db.prepare("UPDATE users SET coins = COALESCE(coins, 0) + ? WHERE user_id = ?").bind(prize, winnerId)
    );
  }
  queries.push(
    db.prepare("UPDATE users SET wins = COALESCE(wins, 0) + 1, games_played = COALESCE(games_played, 0) + 1 WHERE user_id = ?").bind(winnerId)
  );
  return queries;
}

function loseStat(db, userId) {
  return db.prepare("UPDATE users SET losses = COALESCE(losses, 0) + 1, games_played = COALESCE(games_played, 0) + 1 WHERE user_id = ?").bind(userId);
}

/** Атомарное списание ставки: возвращает true, если хватило баланса. */
async function debitBet(db, userId, currency, amount) {
  if (!amount || amount <= 0) return true;
  const col = currency === "stars" ? "stars_balance" : "coins";
  const res = await db.prepare(`UPDATE users SET ${col} = COALESCE(${col}, 0) - ? WHERE user_id = ? AND COALESCE(${col}, 0) >= ?`)
    .bind(amount, userId, amount)
    .run();
  return (res.meta?.changes || 0) > 0;
}

async function creditRefund(db, userId, currency, amount) {
  if (!amount || amount <= 0) return;
  const col = currency === "stars" ? "stars_balance" : "coins";
  await db.prepare(`UPDATE users SET ${col} = COALESCE(${col}, 0) + ? WHERE user_id = ?`).bind(amount, userId).run();
}

async function verifyTelegramInitData(initData, botToken) {
  if (!initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");

  const dataCheckArr = [];
  for (const [key, val] of Array.from(params.entries()).sort()) {
    dataCheckArr.push(key + "=" + val);
  }
  const dataCheckString = dataCheckArr.join("\n");

  const encoder = new TextEncoder();
  const secretKeyMaterial = await crypto.subtle.importKey("raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const secretKey = await crypto.subtle.sign("HMAC", secretKeyMaterial, encoder.encode(botToken));
  const signingKey = await crypto.subtle.importKey("raw", secretKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", signingKey, encoder.encode(dataCheckString));
  const hexHash = Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");

  if (hexHash !== hash) return null;
  const userStr = params.get("user");
  return userStr ? JSON.parse(userStr) : null;
}

async function checkUserSubscriptions(botToken, userId) {
  const results = [];
  let allSubscribed = true;

  for (const ch of REQUIRED_CHANNELS) {
    try {
      const resp = await tgApi(botToken, "getChatMember", { chat_id: ch.username, user_id: userId });
      const status = resp?.result?.status;
      const ok = ["member", "administrator", "creator"].includes(status);
      if (!ok) allSubscribed = false;
      results.push({ ...ch, subscribed: ok });
    } catch (e) {
      allSubscribed = false;
      results.push({ ...ch, subscribed: false });
    }
  }
  return { allSubscribed, channels: results };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Диагностика запуска: эти маршруты намеренно выполняются ДО D1.
    // Они позволяют проверить Worker и раздачу HTML, даже если база недоступна.
    if (url.pathname === "/__client-test") {
      const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PREgame99 JavaScript test</title>
<style>
body{margin:0;padding:28px;background:#101827;color:#fff;font:18px Arial,sans-serif}
#status{margin-top:24px;padding:20px;border:2px solid #64748b;border-radius:14px;overflow-wrap:anywhere}
small{display:block;margin-top:18px;color:#cbd5e1}
</style>
</head>
<body>
<h2>Проверка запуска PREgame99</h2>
<div id="status">HTML ЗАГРУЖЕН. ОЖИДАНИЕ JAVASCRIPT...</div>
<small>Если надпись не изменится за 5 секунд, встроенный JavaScript не выполнился.</small>
<script>
document.getElementById("status").textContent="JAVASCRIPT_OK: встроенный JavaScript выполняется.";
document.getElementById("status").style.borderColor="#22c55e";
setTimeout(function(){document.getElementById("status").textContent="JAVASCRIPT_OK: страница работает уже 5 секунд.";},5000);
</script>
</body>
</html>`;
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "X-PreGame-Client-Test": "inline-js-2027-01-02"
        }
      });
    }

    if (url.pathname === "/__health") {
      return new Response("PREGAME_WORKER_OK_2027-01-02", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      });
    }

    if (url.pathname === "/__diag") {
      const result = {
        worker: "PREGAME_DIAG_2027-01-02",
        method: request.method,
        assetsBinding: !!env.ASSETS,
        databaseBinding: !!env.DB,
        pages: {}
      };
      if (env.ASSETS && request.method === "GET") {
        for (const path of ["/", "/index.html"]) {
          try {
            const assetUrl = new URL(request.url);
            assetUrl.pathname = path;
            const response = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: "GET" }));
            const html = await response.text();
            result.pages[path] = {
              status: response.status,
              contentType: response.headers.get("content-type"),
              bytes: new TextEncoder().encode(html).length,
              hasHtml: /<!doctype html/i.test(html),
              hasAppTitle: html.includes("PRE×GAME"),
              hasTelegramSdk: html.includes("telegram-web-app.js"),
              hasEarlyDiagnostic: html.includes("pregameEarlyDiagnostic"),
              hasBootWatchdog: html.includes("window.__pregameBootStarted") && html.includes("12000"),
              inlineScriptCount: (html.match(/<script(?![^>]*\\bsrc=)[^>]*>/gi) || []).length,
              hasStartupError: html.includes("startupErrorPanel"),
              hasInitApp: html.includes("initApp"),
              hasLanguagePicker: html.includes("languagePicker")
            };
          } catch (error) {
            result.pages[path] = { error: String(error?.message || error) };
          }
        }
      }
      return jsonResponse(result);
    }

    // Переводчик изолирован от игровых API и D1. При недоступности Google Translate
    // клиент оставляет исходный текст и продолжает работу без блокировки интерфейса.
    if (url.pathname === "/api/translate" && request.method === "POST") {
      try {
        const body = await request.json();
        const target = body?.target === "ru" ? "ru" : "en";
        const texts = Array.isArray(body?.texts) ? body.texts.slice(0, 20) : [];
        if (!texts.length || texts.some(value => typeof value !== "string" || value.length > 650)) {
          return jsonResponse({ error: "Invalid translation payload" }, 400);
        }

        async function timedFetch(url, options, ms) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort("translation provider timeout"), ms);
          try {
            return await fetch(url, { ...options, signal: controller.signal });
          } finally {
            clearTimeout(timeout);
          }
        }

        const translations = await Promise.all(texts.map(async value => {
          const source = value.trim();
          if (!source || !/[A-Za-zА-Яа-яЁё]/.test(source)) return value;
          const sourceLang = /[А-Яа-яЁё]/.test(source) ? "ru" : "en";

          try {
            const endpoint = new URL("https://translate.googleapis.com/translate_a/single");
            endpoint.searchParams.set("client", "gtx");
            endpoint.searchParams.set("sl", sourceLang);
            endpoint.searchParams.set("tl", target);
            endpoint.searchParams.set("dt", "t");
            endpoint.searchParams.set("q", source);
            const response = await timedFetch(endpoint.toString(), {
              headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0" }
            }, 7000);
            if (response.ok) {
              const payload = await response.json();
              const translated = Array.isArray(payload?.[0])
                ? payload[0].map(part => part?.[0] || "").join("").trim()
                : "";
              if (translated) return translated;
            }
          } catch (_) {}

          try {
            const fallback = new URL("https://api.mymemory.translated.net/get");
            fallback.searchParams.set("q", source);
            fallback.searchParams.set("langpair", sourceLang + "|" + target);
            const response = await timedFetch(fallback.toString(), {
              headers: { "Accept": "application/json" }
            }, 7000);
            if (response.ok) {
              const payload = await response.json();
              const translated = payload?.responseData?.translatedText;
              if (typeof translated === "string" && translated.trim()) return translated.trim();
            }
          } catch (_) {}

          return value;
        }));

        const translatedCount = translations.filter((value, index) =>
          value.trim().toLowerCase() !== texts[index].trim().toLowerCase()
        ).length;
        return jsonResponse({ translations, translatedCount });
      } catch (error) {
        return jsonResponse({ error: "Translation API failed: " + String(error?.message || error) }, 500);
      }
    }

    if (request.method === "OPTIONS") {
      return jsonResponse({ ok: true });
    }

    // Схема D1 нужна всем API-эндпоинтам (лидерборд, пополнение, магазин, гонки, карты).
    // Статику не трогаем — иначе каждый запрос файла дёргал бы базу.
    if (url.pathname.startsWith("/api/") || url.pathname === "/webhook" || url.pathname === "/setup-webhook") {
      try {
        if (!env.DB) {
          return jsonResponse({ error: "Не найдено подключение D1: проверь binding DB в Cloudflare Worker." }, 500);
        }
        await ensureSchema(env.DB);
      } catch (e) {
        return jsonResponse({
          error: "Ошибка подготовки базы данных D1: " + String(e?.message || e)
        }, 500);
      }
    }

    if (url.pathname === "/webhook" && request.method === "POST") {
      const update = await request.json();

      if (update.pre_checkout_query) {
        await tgApi(env.BOT_TOKEN, "answerPreCheckoutQuery", {
          pre_checkout_query_id: update.pre_checkout_query.id,
          ok: true
        });
        return jsonResponse({ ok: true });
      }

      if (update.message) {
        const msg = update.message;
        const user = msg.from;

        if (msg.successful_payment) {
          const payment = msg.successful_payment;
          const payload = JSON.parse(payment.invoice_payload || "{}");

          const exists = await env.DB.prepare("SELECT charge_id FROM star_payments WHERE charge_id = ?")
            .bind(payment.telegram_payment_charge_id)
            .first();

          if (!exists && user) {
            if (payload.type === "topup") {
              const paidStars = Math.max(0, Math.floor(Number(payment.total_amount) || 0));
              const playerStars = Math.floor(paidStars * 0.90);
              const reserveStars = paidStars - playerStars;
              if (paidStars > 0) {
                await env.DB.batch([
                  env.DB.prepare("INSERT INTO star_payments (charge_id, user_id, car_id, amount) VALUES (?, ?, 'topup', ?)")
                    .bind(payment.telegram_payment_charge_id, user.id, paidStars),
                  env.DB.prepare("UPDATE users SET stars_balance = COALESCE(stars_balance, 0) + ? WHERE user_id = ?")
                    .bind(playerStars, user.id),
                  env.DB.prepare("UPDATE bot_treasury SET stars_earned = COALESCE(stars_earned, 0) + ? WHERE id = 1")
                    .bind(reserveStars)
                ]);
              }

              await tgApi(env.BOT_TOKEN, "sendMessage", {
                chat_id: user.id,
                text: `⭐ Оплата ${paidStars} Stars получена! На игровой баланс зачислено <b>${playerStars} ⭐</b>; <b>${reserveStars} ⭐</b> остаются в резерве клуба и недоступны для вывода.`,
                parse_mode: "HTML"
              });
            } else {
              const car = CARS_CATALOG.find((c) => c.id === payload.carId);
              if (car) {
                await env.DB.batch([
                  env.DB.prepare("INSERT INTO star_payments (charge_id, user_id, car_id, amount) VALUES (?, ?, ?, ?)")
                    .bind(payment.telegram_payment_charge_id, user.id, car.id, payment.total_amount),
                  env.DB.prepare("INSERT OR IGNORE INTO user_cars (user_id, car_id) VALUES (?, ?)")
                    .bind(user.id, car.id),
                  env.DB.prepare("UPDATE users SET selected_car = ? WHERE user_id = ?")
                    .bind(car.id, user.id)
                ]);

                await tgApi(env.BOT_TOKEN, "sendMessage", {
                  chat_id: user.id,
                  text: `🔥 Поздравляем! Тачка <b>${car.name}</b> доставлена в твой гараж и выбрана для заезда!`,
                  parse_mode: "HTML"
                });
              }
            }
          }
          return jsonResponse({ ok: true });
        }

        if (msg.text && msg.text.startsWith("/start")) {
          const parts = msg.text.split(" ");
          const rawParam = parts[1] || "";
          const refParam = rawParam.startsWith("ref_") ? parseInt(rawParam.replace("ref_", ""), 10) : null;
          const roomParam = rawParam.startsWith("room_") ? rawParam.replace("room_", "") : null;
          const cardParam = rawParam.startsWith("card_") ? rawParam.replace("card_", "") : null;

          const existing = await env.DB.prepare("SELECT user_id FROM users WHERE user_id = ?").bind(user.id).first();

          if (!existing) {
            const validRef = refParam && refParam !== user.id ? refParam : null;
            await env.DB.batch([
              env.DB.prepare("INSERT INTO users (user_id, username, first_name, referrer_id, stars_balance) VALUES (?, ?, ?, ?, 0)")
                .bind(user.id, user.username || "", user.first_name || "Гонщик", validRef),
              env.DB.prepare("INSERT OR IGNORE INTO user_cars (user_id, car_id) VALUES (?, 'priora')").bind(user.id)
            ]);

            if (validRef) {
              await env.DB.prepare("UPDATE users SET referrals_count = referrals_count + 1, coins = coins + 500 WHERE user_id = ?")
                .bind(validRef)
                .run();
            }
          }

          let webAppUrl = `${url.origin}/?v=20270102-7`;
          let btnText = "🎮 Открыть PRE×GAME";
          let inviteMsg = `🏎🃏 <b>Добро пожаловать в портал PRE×GAME!</b>\n\nГоняй в ночном трафике и дрифте, играй в Дурака, 21 и Покер с друзьями бесплатно или на <b>Telegram Stars ⭐</b>!\n\n👇 Жми кнопку ниже, чтобы выбрать игру:`;

          if (roomParam) {
            webAppUrl = `${url.origin}/?v=20270102-7&room=${encodeURIComponent(roomParam)}`;
            btnText = `🏎 Войти в заезд #${roomParam}`;
            inviteMsg = `🔥 Тебя вызвали на онлайн-заезд в <b>PRE×GAME</b> (Комната <b>#${roomParam}</b>)!\n\n👇 Жми кнопку ниже:`;
          } else if (cardParam) {
            webAppUrl = `${url.origin}/?v=20270102-7&card=${encodeURIComponent(cardParam)}`;
            btnText = `🃏 Сесть за стол #${cardParam}`;
            inviteMsg = `🃏 Тебя пригласили в карточный клуб <b>PRE×GAME</b> (Стол <b>#${cardParam}</b>)!\n\n👇 Жми кнопку ниже:`;
          }

          await tgApi(env.BOT_TOKEN, "sendMessage", {
            chat_id: user.id,
            text: inviteMsg,
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [[{ text: btnText, web_app: { url: webAppUrl } }]]
            }
          });
        }
      }
      return jsonResponse({ ok: true });
    }
    if (url.pathname === "/setup-webhook") {
      const webhookUrl = `${url.origin}/webhook`;
      const res = await tgApi(env.BOT_TOKEN, "setWebhook", { url: webhookUrl });
      return jsonResponse({ webhookUrl, telegramResponse: res });
    }

    if (url.pathname === "/api/init" && request.method === "POST") {
      const { initData, refId } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Invalid auth" }, 401);

      let user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();

      if (!user) {
        const parsedRef = refId && Number(refId) !== tgUser.id ? Number(refId) : null;
        await env.DB.batch([
          env.DB.prepare("INSERT INTO users (user_id, username, first_name, referrer_id, stars_balance) VALUES (?, ?, ?, ?, 0)")
            .bind(tgUser.id, tgUser.username || "", tgUser.first_name || "Гонщик", parsedRef),
          env.DB.prepare("INSERT OR IGNORE INTO user_cars (user_id, car_id) VALUES (?, 'priora')").bind(tgUser.id)
        ]);
        if (parsedRef) {
          await env.DB.prepare("UPDATE users SET referrals_count = referrals_count + 1, coins = coins + 500 WHERE user_id = ?")
            .bind(parsedRef)
            .run();
        }
        user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
      } else {
        await env.DB.prepare("UPDATE users SET username = ?, first_name = ? WHERE user_id = ?")
          .bind(tgUser.username || "", tgUser.first_name || "Гонщик", tgUser.id)
          .run();
      }

      const subStatus = await checkUserSubscriptions(env.BOT_TOKEN, tgUser.id);
      await env.DB.prepare("UPDATE users SET is_subscribed = ? WHERE user_id = ?")
        .bind(subStatus.allSubscribed ? 1 : 0, tgUser.id)
        .run();

      if (subStatus.allSubscribed) {
        await env.DB.prepare("INSERT OR IGNORE INTO user_cars (user_id, car_id) VALUES (?, 'm5f90')").bind(tgUser.id).run();
      }
      if ((user.referrals_count || 0) >= 3) {
        await env.DB.prepare("INSERT OR IGNORE INTO user_cars (user_id, car_id) VALUES (?, 'supra')").bind(tgUser.id).run();
      }

      const ownedRows = await env.DB.prepare("SELECT car_id FROM user_cars WHERE user_id = ?").bind(tgUser.id).all();
      const ownedCars = ownedRows.results.map((r) => r.car_id);

      const botInfo = await tgApi(env.BOT_TOKEN, "getMe", {});
      const botUsername = botInfo?.result?.username || "";

      return jsonResponse({
        user: { ...user, stars_balance: user.stars_balance || 0, is_subscribed: subStatus.allSubscribed ? 1 : 0 },
        ownedCars,
        carsCatalog: CARS_CATALOG,
        subscription: subStatus,
        casinoUrl: CASINO_BOT_URL,
        botUsername,
        refLink: H + "t.me/" + botUsername + "?start=ref_" + tgUser.id
      });
    }

    if (url.pathname === "/api/stars/topup" && request.method === "POST") {
      const { initData, amount } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Invalid auth" }, 401);

      const stars = Math.max(10, Math.min(2500, Math.floor(Number(amount) || 50)));
      const invoice = await tgApi(env.BOT_TOKEN, "createInvoiceLink", {
        title: `Пополнение ${stars} Stars`,
        description: `Зачисление ${stars} ⭐ на игровой счёт PRE×GAME для онлайн-дуэлей в гонках и картах`,
        payload: JSON.stringify({ type: "topup", userId: tgUser.id, stars }),
        provider_token: "",
        currency: "XTR",
        prices: [{ label: `${stars} Stars`, amount: stars }]
      });

      if (!invoice.ok) return jsonResponse({ error: "Ошибка создания счёта Stars" }, 500);
      return jsonResponse({ ok: true, invoiceUrl: invoice.result });
    }

    if (url.pathname === "/api/car/action" && request.method === "POST") {
      const { initData, carId, action } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Invalid auth" }, 401);

      const car = CARS_CATALOG.find((c) => c.id === carId);
      if (!car) return jsonResponse({ error: "Car not found" }, 404);

      const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
      const owned = await env.DB.prepare("SELECT id FROM user_cars WHERE user_id = ? AND car_id = ?").bind(tgUser.id, car.id).first();

      if (action === "select") {
        if (!owned) return jsonResponse({ error: "Машина не открыта" }, 400);
        await env.DB.prepare("UPDATE users SET selected_car = ? WHERE user_id = ?").bind(car.id, tgUser.id).run();
        return jsonResponse({ ok: true, selectedCar: car.id });
      }

      if (action === "buy") {
        if (owned) return jsonResponse({ ok: true, alreadyOwned: true });

        if (car.unlockType === "coins") {
          if (user.coins < car.price) return jsonResponse({ error: "Недостаточно монет" }, 400);
          await env.DB.batch([
            env.DB.prepare("UPDATE users SET coins = coins - ?, selected_car = ? WHERE user_id = ?").bind(car.price, car.id, tgUser.id),
            env.DB.prepare("INSERT INTO user_cars (user_id, car_id) VALUES (?, ?)").bind(tgUser.id, car.id)
          ]);
          return jsonResponse({ ok: true, newCoins: user.coins - car.price, selectedCar: car.id });
        }

        if (car.unlockType === "stars") {
          const invoice = await tgApi(env.BOT_TOKEN, "createInvoiceLink", {
            title: car.name,
            description: `Открытие авто ${car.name} (${car.class}, множитель x${car.multiplier}) в PRE×GAME`,
            payload: JSON.stringify({ type: "car", userId: tgUser.id, carId: car.id }),
            provider_token: "",
            currency: "XTR",
            prices: [{ label: car.name, amount: car.price }]
          });

          if (!invoice.ok) return jsonResponse({ error: "Ошибка создания счета Stars" }, 500);
          return jsonResponse({ ok: true, invoiceUrl: invoice.result });
        }
      }

      return jsonResponse({ error: "Unknown action" }, 400);
    }

    if (url.pathname === "/api/race/finish" && request.method === "POST") {
      const { initData, score, coinsEarned, distance } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Invalid auth" }, 401);

      const safeScore = Math.max(0, Math.min(Number(score) || 0, 5000000));
      const safeCoins = Math.max(0, Math.min(Number(coinsEarned) || 0, 100000));
      const safeDist = Math.max(0, Math.min(Number(distance) || 0, 500000));

      const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
      const car = CARS_CATALOG.find((c) => c.id === user.selected_car) || CARS_CATALOG[0];

      const newBest = Math.max(user.best_score || 0, safeScore);
      const newCoins = (user.coins || 0) + safeCoins;

      await env.DB.prepare("UPDATE users SET coins = ?, best_score = ?, total_distance = total_distance + ? WHERE user_id = ?")
        .bind(newCoins, newBest, safeDist, tgUser.id)
        .run();

      if (safeScore >= newBest && safeScore > 0) {
        await env.DB.prepare(
          `INSERT INTO leaderboard (user_id, username, first_name, car_id, car_name, score, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, unixepoch())
           ON CONFLICT(user_id) DO UPDATE SET
             username = excluded.username,
             first_name = excluded.first_name,
             car_id = excluded.car_id,
             car_name = excluded.car_name,
             score = excluded.score,
             updated_at = unixepoch()`
        )
          .bind(tgUser.id, tgUser.username || "", tgUser.first_name || "Гонщик", car.id, car.name, safeScore)
          .run();
      }

      return jsonResponse({ ok: true, coins: newCoins, bestScore: newBest });
    }

    if (url.pathname === "/api/leaderboard" && request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT user_id, username, first_name, car_name, score FROM leaderboard ORDER BY score DESC LIMIT 50"
      ).all();
      return jsonResponse({ leaderboard: rows.results || [] });
    }

    // === ОНЛАЙН АРЕНЫ (ЦАРЬ ГОРЫ, ТОЛКУЧКИ, ДРАГ, НЕБОСКРЁБ) — 1% КОМИССИЯ КЛУБА ===
    if (url.pathname.startsWith("/api/rooms")) {
      const now = Math.floor(Date.now() / 1000);
      await env.DB.prepare("DELETE FROM mp_rooms WHERE created_at < ?").bind(now - 1800).run();
      await env.DB.prepare("DELETE FROM mp_players WHERE updated_at < ?").bind(now - 1800).run();

      const MP_MODES = ["koth", "sumo", "drag", "tower"];
      const ARENA_R = 320;          // радиус арены/зоны
      const KOTH_R = 90;            // радиус зоны захвата
      const KOTH_TARGET = 100;      // очков удержания до победы
      const MAX_SPEED = 520;        // юнитов/сек (анти-спидхак)

      function parseExtra(room) {
        try { return JSON.parse(room.extra_json || "{}") || {}; } catch (e) { return {}; }
      }

      function genRoomId() {
        return String(Math.floor(1000 + Math.random() * 9000));
      }

      if (url.pathname === "/api/rooms/list" && request.method === "GET") {
        const rooms = await env.DB.prepare(
          `SELECT r.id, r.host_name, r.mode, r.currency, r.bet, r.status, r.max_players, r.created_at,
                  (SELECT COUNT(*) FROM mp_players p WHERE p.room_id = r.id) as player_count
           FROM mp_rooms r WHERE r.status = 'waiting' ORDER BY r.created_at DESC LIMIT 20`
        ).all();
        return jsonResponse({ rooms: rooms.results || [] });
      }

      if (url.pathname === "/api/rooms/create" && request.method === "POST") {
        try {
        const { initData, mode, currency, bet, friendMode } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const cur = currency === "stars" ? "stars" : "coins";
        const mpMode = MP_MODES.includes(mode) ? mode : "koth";
        const safeBet = Math.floor(Number(bet) || 0);
        if (!Number.isSafeInteger(safeBet) || safeBet < 0 || (currency === "stars" && safeBet > 0 && safeBet < 20)) {
          return jsonResponse({ error: "Минимальная ставка — 20. Укажи целое число." }, 400);
        }
        const maxPlayers = friendMode ? 2 : 4;
        let user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
        if (!user) {
          const hostName = tgUser.first_name || tgUser.username || "Гонщик";
          await env.DB.prepare("INSERT INTO users (user_id, username, first_name, referrer_id, stars_balance, coins) VALUES (?, ?, ?, 0, 0, 0)")
            .bind(tgUser.id, tgUser.username || "", hostName)
            .run();
          user = { selected_car: "priora" };
        }

        if (safeBet > 0) {
          const okDebit = await debitBet(env.DB, tgUser.id, cur, safeBet);
          if (!okDebit) {
            return jsonResponse({ error: cur === "stars" ? "Недостаточно Stars ⭐. Пополни баланс сверху!" : "Недостаточно монет 🪙" }, 400);
          }
        }

        const car = CARS_CATALOG.find((c) => c.id === user.selected_car) || CARS_CATALOG[0];
        const roomId = genRoomId();
        const hostName = tgUser.first_name || tgUser.username || "Гонщик";
        const extra = JSON.stringify({ kingId: 0, holdSec: 0, roundStart: now, arenaR: ARENA_R, kothR: KOTH_R });

        await env.DB.batch([
          env.DB.prepare(
            "INSERT INTO mp_rooms (id, host_id, host_name, mode, currency, bet, status, created_at, extra_json, pot, max_players) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?)"
          ).bind(roomId, tgUser.id, hostName, mpMode, cur, safeBet, now, extra, safeBet, maxPlayers),
          env.DB.prepare(
            "INSERT INTO mp_players (room_id, user_id, name, car_id, car_color, x, y, angle, score, alive, updated_at) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, 1, ?)"
          ).bind(roomId, tgUser.id, hostName, car.id, car.color, now)
        ]);

        return jsonResponse({ ok: true, roomId, maxPlayers });
        } catch (e) {
          return jsonResponse({ error: "Ошибка создания комнаты: " + String(e?.message || e) }, 500);
        }
      }

      if (url.pathname === "/api/rooms/join" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Комната не найдена или закрыта" }, 404);

        const existing = await env.DB.prepare("SELECT * FROM mp_players WHERE room_id = ? AND user_id = ?")
          .bind(room.id, tgUser.id).first();
        if (existing) return jsonResponse({ ok: true, room });

        if (room.status !== "waiting") return jsonResponse({ error: "Матч уже идёт" }, 400);
        const countRow = await env.DB.prepare("SELECT COUNT(*) as cnt FROM mp_players WHERE room_id = ?").bind(room.id).first();
        const maxPlayers = room.max_players || 4;
        if ((countRow?.cnt || 0) >= maxPlayers) return jsonResponse({ error: `Комната заполнена (макс. ${maxPlayers})` }, 400);

        const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
        if (!user) return jsonResponse({ error: "Профиль не найден" }, 400);
        if (room.bet > 0) {
          const okDebit = await debitBet(env.DB, tgUser.id, room.currency, room.bet);
          if (!okDebit) {
            return jsonResponse({ error: `Для входа нужно ${room.bet} ${room.currency === "stars" ? "⭐" : "🪙"}` }, 400);
          }
          await env.DB.prepare("UPDATE mp_rooms SET pot = COALESCE(pot, 0) + ? WHERE id = ?").bind(room.bet, room.id).run();
        }

        const car = CARS_CATALOG.find((c) => c.id === user.selected_car) || CARS_CATALOG[0];
        const pName = tgUser.first_name || tgUser.username || "Гонщик";
        await env.DB.prepare(
          "INSERT INTO mp_players (room_id, user_id, name, car_id, car_color, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        ).bind(room.id, tgUser.id, pName, car.id, car.color, now).run();

        const updated = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(room.id).first();
        return jsonResponse({ ok: true, room: updated });
      }

      if (url.pathname === "/api/rooms/start" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Комната не найдена" }, 404);
        if (Number(room.host_id) !== Number(tgUser.id)) return jsonResponse({ error: "Только хозяин комнаты" }, 403);

        const extra = parseExtra(room);
        extra.roundStart = now;
        extra.kingId = 0;
        await env.DB.batch([
          env.DB.prepare("UPDATE mp_rooms SET status = 'playing', started_at = ?, extra_json = ? WHERE id = ?")
            .bind(now, JSON.stringify(extra), room.id),
          env.DB.prepare("UPDATE mp_players SET score = 0, alive = 1, x = 0, y = 0, updated_at = ? WHERE room_id = ?").bind(now, room.id)
        ]);
        return jsonResponse({ ok: true });
      }

      if (url.pathname === "/api/rooms/cancel" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ ok: true });
        if (Number(room.host_id) !== Number(tgUser.id)) return jsonResponse({ error: "Только хозяин комнаты" }, 403);
        if (room.status === "finished") return jsonResponse({ ok: true });

        const players = (await env.DB.prepare("SELECT * FROM mp_players WHERE room_id = ?").bind(room.id).all()).results || [];
        const queries = [env.DB.prepare("UPDATE mp_rooms SET status = 'finished', winner_name = 'Отменено' WHERE id = ?").bind(room.id)];
        for (const p of players) {
          const refund = (room.bet || 0);
          if (refund > 0) queries.push(env.DB.prepare(
            `UPDATE users SET ${room.currency === "stars" ? "stars_balance" : "coins"} = COALESCE(${room.currency === "stars" ? "stars_balance" : "coins"}, 0) + ? WHERE user_id = ?`
          ).bind(refund, p.user_id));
        }
        await env.DB.batch(queries);
        return jsonResponse({ ok: true });
      }

      if (url.pathname === "/api/rooms/sync" && request.method === "POST") {
        const { initData, roomId, x, y, angle, score, alive, finished, height } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Room closed" }, 404);

        const players = (await env.DB.prepare("SELECT * FROM mp_players WHERE room_id = ?").bind(room.id).all()).results || [];
        const me = players.find((p) => Number(p.user_id) === Number(tgUser.id));
        if (!me) return jsonResponse({ error: "Вы не в комнате" }, 403);

        const extra = parseExtra(room);
        const mode = room.mode || "koth";

        // --- Анти-спидхак: позиция не может прыгнуть дальше maxSpeed * dt ---
        const prevT = me.updated_at || now;
        const dt = Math.max(0, Math.min(2, now - prevT)) || 0.25;
        let nx = Number(x) || 0, ny = Number(y) || 0;
        const maxDelta = MAX_SPEED * Math.max(dt, 0.25) + 60;
        const distFromPrev = Math.hypot(nx - (me.x || 0), ny - (me.y || 0));
        if (distFromPrev > maxDelta) {
          const k = maxDelta / distFromPrev;
          nx = (me.x || 0) + (nx - (me.x || 0)) * k;
          ny = (me.y || 0) + (ny - (me.y || 0)) * k;
        }

        let myAlive = alive ? 1 : 0;
        let myScore = Number(score) || 0;
        let myAngle = Number(angle) || 0;
        const updates = [];

        if (room.status === "playing") {
          // ЦАРЬ ГОРЫ: очки копятся, пока игрок внутри зоны захвата
          if (mode === "koth") {
            const inZone = Math.hypot(nx, ny) <= KOTH_R;
            if (inZone && myAlive) {
              myScore = (me.score || 0) + dt;
              extra.kingId = tgUser.id;
              extra.holdSec = (extra.holdSec || 0) + dt;
            } else if (Number(extra.kingId) === Number(tgUser.id)) {
              extra.kingId = 0;
            }
            extra.lastTick = now;
          }
          // ТОЛКУЧКИ: вылет за арену = выбывание
          else if (mode === "sumo") {
            if (Math.hypot(nx, ny) > ARENA_R) myAlive = 0;
            if (players.filter((p) => p.alive && Number(p.user_id) !== Number(tgUser.id)).length === 0) {
              // остальные уже мертвы — этот игрок победил
            }
          }
          // ДРАГ: очки = дистанция
          else if (mode === "drag") {
            myScore = Math.max(myScore, Number(score) || 0);
          }
          // НЕБОСКРЁБ: высота башни = очки
          else if (mode === "tower") {
            const h = Math.max(0, Math.min(500, Number(height) || 0));
            myScore = Math.max(me.score || 0, h);
          }

          // Обновляем игрока
          await env.DB.prepare(
            "UPDATE mp_players SET x = ?, y = ?, angle = ?, score = ?, alive = ?, updated_at = ? WHERE room_id = ? AND user_id = ?"
          ).bind(nx, ny, myAngle, myScore, myAlive, now, room.id, tgUser.id).run();
        }

        // Перечитываем состояние после апдейта
        const fresh = (await env.DB.prepare("SELECT * FROM mp_players WHERE room_id = ?").bind(room.id).all()).results || [];

        // --- Проверка условий победы ---
        let winner = null;
        if (room.status === "playing") {
          if (mode === "koth") {
            const top = [...fresh].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
            if (top && (top.score || 0) >= KOTH_TARGET) winner = top;
          } else if (mode === "sumo") {
            const aliveOnes = fresh.filter((p) => p.alive);
            if (aliveOnes.length === 1 && fresh.length >= 2) winner = aliveOnes[0];
          } else if (mode === "drag") {
            const top = [...fresh].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
            if (top && (top.score || 0) >= 1000) winner = top;
          } else if (mode === "tower") {
            const top = [...fresh].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
            if (top && (top.score || 0) >= 300) winner = top;
          }
          if (finished && !winner) {
            const sorted = [...fresh].sort((a, b) => (b.alive || 0) - (a.alive || 0) || (b.score || 0) - (a.score || 0));
            winner = sorted[0] || null;
          }
        }

        if (winner && room.status === "playing") {
          const pot = Math.max(0, Number(room.pot) || ((room.bet || 0) * fresh.length));
          const payoutQueries = settlePot(env.DB, { currency: room.currency, totalPot: pot, winnerId: winner.user_id });
          // проигравшим — статистика
          const losers = fresh.filter((p) => Number(p.user_id) !== Number(winner.user_id));
          for (const l of losers) payoutQueries.push(loseStat(env.DB, l.user_id));

          await env.DB.batch([
            env.DB.prepare("UPDATE mp_rooms SET status = 'finished', winner_name = ?, extra_json = ? WHERE id = ?")
              .bind(winner.name, JSON.stringify(extra), room.id),
            ...payoutQueries
          ]);
          room.status = "finished";
          room.winner_name = winner.name;
        } else if (room.status === "playing") {
          await env.DB.prepare("UPDATE mp_rooms SET extra_json = ? WHERE id = ?").bind(JSON.stringify(extra), room.id).run();
        }

        const outPlayers = fresh.map((p) => ({
          ...p,
          isKing: Number(extra.kingId) === Number(p.user_id)
        }));

        return jsonResponse({
          room: { ...room, extra: parseExtra(room) },
          players: outPlayers,
          myId: tgUser.id,
          holdSec: extra.holdSec || 0,
          kothTarget: KOTH_TARGET
        });
      }

      return jsonResponse({ error: "Unknown room endpoint" }, 404);
    }

    // === КАРТОЧНЫЙ КЛУБ (ДУРАК, 21, ПОКЕР) С СЕРВЕРНОЙ КОЛОДОЙ И 1% КОМИССИЕЙ БОТА ===
    if (url.pathname === "/api/game/shop" && request.method === "POST") {
      const { initData, action, gameType, cosmeticId } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);
      const catalogs = {
        "21": [
          {id:"felt_gold",name:"Золотое сукно",type:"table",price:0,description:"Базовый стол с классическим зелёным сукном.",icon:"🟩",preview:["♠","♥","♦"],previewKind:"cards",accent:"#d5b45c"},
          {id:"midnight",name:"Полночный клуб",type:"table",price:35,description:"Чёрный бархат, золотая окантовка и атмосфера закрытого клуба.",icon:"🌙",preview:["🌙","♠","✨"],accent:"#d6b45c"},
          {id:"royal_21",name:"Королевский салон",type:"table",price:50,description:"Бордовый зал с латунными деталями и королевским блеском.",icon:"👑",preview:["👑","♦","✨"],accent:"#d8a65d"},
          {id:"ace_deck",name:"Колода «Туз»",type:"cards",price:20,description:"Контрастные рубашки с крупным золотым тузом.",icon:"🂡",preview:["A♠","K♥","Q♦"],previewKind:"cards",accent:"#e5c36b"},
          {id:"neon_deck21",name:"Неоновая колода",type:"cards",price:30,description:"Яркие бирюзовые и фиолетовые акценты на картах.",icon:"🌈",preview:["A♠","10♥","J♦"],previewKind:"cards",accent:"#52e5dc"},
          {id:"gold_chips21",name:"Золотые жетоны",type:"chips",price:15,description:"Набор золотых фишек для атмосферы казино.",icon:"🪙",preview:["★","21","♛"],previewKind:"chips",accent:"#e6bd58"},
          {id:"lucky_stickers21",name:"Удача на 21",type:"stickers",price:10,description:"Реакции: джекпот, перебор, удача и туз в рукаве.",icon:"🍀",preview:["🍀","💥","🤑","🂡"],accent:"#72d69b"}
        ],
        poker: [
          {id:"emerald",name:"Изумрудный стол",type:"table",price:0,description:"Классическое зелёное сукно покерного клуба.",icon:"🟩",preview:["♠","♦","♣"],accent:"#50d6a0"},
          {id:"black_chip",name:"Чёрная фишка",type:"table",price:35,description:"Тёмный стол с контрастными неоновыми акцентами.",icon:"⚫",preview:["♠","⚫","✨"],accent:"#50d6a0"},
          {id:"royal_poker",name:"VIP-казино",type:"table",price:50,description:"Бордовый VIP-зал с золотой отделкой.",icon:"👑",preview:["👑","♦","♠"],accent:"#e5bd69"},
          {id:"royal_cards",name:"Колода Royal",type:"cards",price:25,description:"Карты с королевскими индексами и золотой рубашкой.",icon:"🂡",preview:["A♠","K♥","Q♦","J♣"],previewKind:"cards",accent:"#d9b65e"},
          {id:"neon_cards",name:"Неоновые масти",type:"cards",price:40,description:"Светящиеся масти и яркая лицевая сторона карт.",icon:"💠",preview:["A♠","K♥","Q♦","J♣"],previewKind:"cards",accent:"#5be4df"},
          {id:"ruby_chips",name:"Рубиновые фишки",type:"chips",price:15,description:"Красно-золотые фишки для ставок и банка.",icon:"🔴",preview:["5","25","100"],previewKind:"chips",accent:"#e45b76"},
          {id:"casino_chips",name:"Казино Deluxe",type:"chips",price:30,description:"Коллекция синих, чёрных и золотых фишек.",icon:"🎰",preview:["10","50","100"],previewKind:"chips",accent:"#e5bd69"},
          {id:"poker_emotes",name:"Покерфейс",type:"stickers",price:10,description:"Стикеры: блеф, ва-банк, фулл-хаус и невозмутимый покерфейс.",icon:"😎",preview:["😎","🤑","🃏","🔥"],accent:"#50d6a0"}
        ],
        tictactoe: [
          {id:"blue_grid",name:"Синяя сетка",type:"board",price:0,description:"Чистое игровое поле в холодной синей гамме.",icon:"🔷",preview:["✕","○","","","✕","","○","","✕"],previewKind:"board",accent:"#7da8ff"},
          {id:"cyber_grid",name:"Киберпанк",type:"board",price:35,description:"Тёмное поле с неоновыми линиями и подсветкой клеток.",icon:"🌃",preview:["✕","○","✕","","○","","✕","","○"],previewKind:"board",accent:"#59e4e9"},
          {id:"sunset_grid",name:"Закат",type:"board",price:50,description:"Тёплый градиент и мягкое свечение поля.",icon:"🌅",preview:["○","","✕","✕","○","","","✕","○"],previewKind:"board",accent:"#ff9b76"},
          {id:"neon_cross",name:"Неоновые крестики",type:"symbols",price:15,description:"Светящийся X с электрическим контуром.",icon:"✖️",preview:["✖️","✖️","✖️"],accent:"#69d9ff"},
          {id:"gold_circle",name:"Золотые нолики",type:"symbols",price:15,description:"Золотые кольца вместо обычных ноликов.",icon:"⭕",preview:["⭕","⭕","⭕"],accent:"#e7c56d"},
          {id:"victory_burst",name:"Победный взрыв",type:"effects",price:30,description:"Праздничный эффект при победной линии.",icon:"🎆",preview:["✨","🎆","🏆"],accent:"#c28aff"},
          {id:"ttt_stickers",name:"Тактик",type:"stickers",price:10,description:"Реакции для партии: ход, блок, почти и победа.",icon:"🧠",preview:["🧠","🎯","😏","🏆"],accent:"#7da8ff"}
        ],
        battleship: [
          {id:"ocean",name:"Тихий океан",type:"ocean",price:0,description:"Базовая морская карта с глубокими синими водами.",icon:"🌊",preview:["🌊","🚢","⚓"],accent:"#58d7ef"},
          {id:"arctic",name:"Арктика",type:"ocean",price:35,description:"Ледяная вода, снежные отметки и холодная сталь.",icon:"🧊",preview:["🧊","❄️","🚢"],accent:"#9cecff"},
          {id:"navy",name:"Военно-морская карта",type:"ocean",price:50,description:"Тактическая карта флота в тёмно-синих тонах.",icon:"🗺️",preview:["🗺️","⚓","📡"],accent:"#58a9d8"},
          {id:"stealth_fleet",name:"Стелс-флот",type:"fleet",price:25,description:"Чёрно-графитовые силуэты кораблей.",icon:"🚢",preview:["🚢","🛥️","⚓"],accent:"#8aa6b8"},
          {id:"gold_fleet",name:"Золотая эскадра",type:"fleet",price:40,description:"Премиальные золотые значки кораблей.",icon:"🚤",preview:["🚢","🚤","👑"],accent:"#e6c36a"},
          {id:"depth_charge",name:"Глубинный удар",type:"effects",price:20,description:"Эффект попадания с волной и всплеском.",icon:"💥",preview:["💥","🌊","🎯"],accent:"#59d9ef"},
          {id:"captain_stickers",name:"Капитанский набор",type:"stickers",price:10,description:"Сигналы капитана: попадание, мимо, тревога и победа.",icon:"🫡",preview:["🫡","🎯","🚨","🏆"],accent:"#58d7ef"}
        ],
        reaction: [
          {id:"violet",name:"Фиолетовый импульс",type:"arena",price:0,description:"Базовая арена с мягким фиолетовым свечением.",icon:"🟣",preview:["🟣","⚡","✦"],accent:"#d39aff"},
          {id:"laser",name:"Лазерная арена",type:"arena",price:35,description:"Яркие лазерные линии и контрастный сигнал.",icon:"🔦",preview:["🔴","⚡","🔵"],accent:"#ff5c9a"},
          {id:"toxic",name:"Токсичный импульс",type:"arena",price:50,description:"Кислотно-зелёная арена с яркой подсветкой.",icon:"☢️",preview:["☢️","⚡","🟢"],accent:"#a8ef4f"},
          {id:"countdown",name:"Кибер-сигнал",type:"signals",price:15,description:"Цифровой отсчёт и яркий стартовый сигнал.",icon:"⏱️",preview:["3️⃣","2️⃣","1️⃣","⚡"],accent:"#6be7ff"},
          {id:"plasma",name:"Плазменный всплеск",type:"effects",price:30,description:"Эффект яркой плазменной вспышки.",icon:"💫",preview:["💫","⚡","✨"],accent:"#c18bff"},
          {id:"speed_stickers",name:"На пределе",type:"stickers",price:10,description:"Реакции: быстрее, слишком рано, идеально и победа.",icon:"🏁",preview:["🏁","😱","🔥","🏆"],accent:"#d39aff"}
        ]
      };
      const titles = {"21":"21",poker:"Покер",tictactoe:"Крестики-нолики",battleship:"Морской бой",reaction:"Реакция"};
      const catalog = catalogs[gameType];
      if (!catalog) return jsonResponse({error:"Для этого режима нет отдельного магазина"},404);
      await env.DB.prepare("INSERT OR IGNORE INTO users (user_id, username, first_name, referrer_id, stars_balance, coins) VALUES (?, ?, ?, 0, 0, 0)").bind(tgUser.id,tgUser.username||"",tgUser.first_name||"Игрок").run();
      if (action === "list") {
        const owned = await env.DB.prepare("SELECT cosmetic_id FROM game_cosmetics WHERE user_id=? AND game_type=?").bind(tgUser.id,gameType).all();
        const ownedIds=(owned.results||[]).map(x=>x.cosmetic_id);
        const ownedRows=await env.DB.prepare("SELECT cosmetic_id,purchased_at FROM game_cosmetics WHERE user_id=? AND game_type=?").bind(tgUser.id,gameType).all();
        const activeByType={};
        for(const type of [...new Set(catalog.map(x=>x.type))]){
          const candidates=(ownedRows.results||[]).filter(row=>catalog.some(item=>item.id===row.cosmetic_id&&item.type===type)).sort((a,b)=>(Number(b.purchased_at)||0)-(Number(a.purchased_at)||0));
          const fallback=catalog.find(item=>item.type===type&&item.price===0);
          activeByType[type]=candidates[0]?.cosmetic_id||fallback?.id||"";
        }
        const latest=(ownedRows.results||[]).slice().sort((a,b)=>(Number(b.purchased_at)||0)-(Number(a.purchased_at)||0))[0];
        const user = await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id=?").bind(tgUser.id).first();
        return jsonResponse({items:catalog,owned:ownedIds,active:latest?.cosmetic_id||catalog[0].id,activeByType,balance:user?.stars_balance||0,title:titles[gameType]});
      }
      const item = catalog.find(x=>x.id===cosmeticId);
      if (!item) return jsonResponse({error:"Предмет не найден"},404);
      if (action === "equip") {
        const has = item.price===0 || await env.DB.prepare("SELECT 1 AS ok FROM game_cosmetics WHERE user_id=? AND game_type=? AND cosmetic_id=?").bind(tgUser.id,gameType,item.id).first();
        if (!has) return jsonResponse({error:"Сначала купи оформление"},403);
        await env.DB.prepare("INSERT OR REPLACE INTO game_cosmetics(user_id,game_type,cosmetic_id,purchased_at) VALUES(?,?,?,?)").bind(tgUser.id,gameType,item.id,Date.now()).run();
        return jsonResponse({ok:true,active:item.id});
      }
      if (action === "buy") {
        const owned = await env.DB.prepare("SELECT 1 AS ok FROM game_cosmetics WHERE user_id=? AND game_type=? AND cosmetic_id=?").bind(tgUser.id,gameType,item.id).first();
        if (owned || item.price===0) return jsonResponse({ok:true,alreadyOwned:true});
        const debit = await env.DB.prepare("UPDATE users SET stars_balance=stars_balance-? WHERE user_id=? AND stars_balance>=? AND NOT EXISTS (SELECT 1 FROM game_cosmetics WHERE user_id=? AND game_type=? AND cosmetic_id=?)").bind(item.price,tgUser.id,item.price,tgUser.id,gameType,item.id).run();
        if (!debit.meta?.changes) return jsonResponse({error:"Недостаточно Stars на игровом балансе"},400);
        await env.DB.prepare("INSERT OR IGNORE INTO game_cosmetics(user_id,game_type,cosmetic_id,purchased_at) VALUES(?,?,?,?)").bind(tgUser.id,gameType,item.id,Date.now()).run();
        const fresh=await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id=?").bind(tgUser.id).first();
        return jsonResponse({ok:true,owned:true,balance:fresh?.stars_balance||0});
      }
      return jsonResponse({error:"Неизвестное действие"},400);
    }

    if (url.pathname.startsWith("/api/cards") || url.pathname === "/api/durak/shop") {
      const now = Math.floor(Date.now() / 1000);
      await env.DB.prepare("DELETE FROM card_rooms WHERE created_at < ?").bind(now - 1800).run();

      function buildDeck(is36) {
        const suits = ["♠", "♥", "♦", "♣"];
                const ranks = [];
        for (let r = (is36 ? 6 : 2); r <= 14; r++) ranks.push(r);
        const deck = [];
        for (const s of suits) for (const r of ranks) deck.push({ r, s });
        for (let i = deck.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
      }

      function card21Score(hand) {
        let sum = 0, aces = 0;
        for (const c of hand) {
          if (c.r === 14) { sum += 11; aces++; }
          else if (c.r >= 11) sum += 10;
          else sum += c.r;
        }
        while (sum > 21 && aces > 0) { sum -= 10; aces--; }
        return sum;
      }

      function evalPoker5(cards) {
        const vals=cards.map(c=>Number(c.r)).sort((a,b)=>b-a);
        const suits=cards.map(c=>c.s),flush=suits.every(s=>s===suits[0]);
        const unique=[...new Set(vals)];
        let straightHigh=0;
        if(unique.length===5){
          if(vals[0]-vals[4]===4)straightHigh=vals[0];
          else if(vals[0]===14&&vals[1]===5&&vals[2]===4&&vals[3]===3&&vals[4]===2)straightHigh=5;
        }
        const counts={};vals.forEach(v=>counts[v]=(counts[v]||0)+1);
        const groups=Object.entries(counts).map(([v,n])=>({v:Number(v),n})).sort((a,b)=>b.n-a.n||b.v-a.v);
        let rank=1,kickers=vals;
        if(flush&&straightHigh===14) {rank=10;kickers=[14];}
        else if(flush&&straightHigh) {rank=9;kickers=[straightHigh];}
        else if(groups[0].n===4) {rank=8;kickers=[groups[0].v,groups[1].v];}
        else if(groups[0].n===3&&groups[1].n===2) {rank=7;kickers=[groups[0].v,groups[1].v];}
        else if(flush) {rank=6;kickers=vals;}
        else if(straightHigh) {rank=5;kickers=[straightHigh];}
        else if(groups[0].n===3) {rank=4;kickers=[groups[0].v,...groups.slice(1).map(g=>g.v).sort((a,b)=>b-a)];}
        else if(groups[0].n===2&&groups[1].n===2) {rank=3;kickers=[Math.max(groups[0].v,groups[1].v),Math.min(groups[0].v,groups[1].v),groups[2].v];}
        else if(groups[0].n===2) {rank=2;kickers=[groups[0].v,...groups.slice(1).map(g=>g.v).sort((a,b)=>b-a)];}
        return rank*1e10+kickers.reduce((score,v)=>score*15+v,0);
      }

      async function payoutCardWinner(room, winnerUserId, winnerName, loserUserId, playerCount = 2) {
        const totalPot = (room.bet || 0) * Math.max(2, Number(playerCount) || 2);
        const queries = [
          env.DB.prepare("UPDATE card_rooms SET status = 'finished', winner_name = ?, updated_at = ? WHERE id = ?")
            .bind(winnerName, now, room.id),
          ...settlePot(env.DB, { currency: room.currency, totalPot, winnerId: winnerUserId })
        ];
        if (loserUserId) queries.push(loseStat(env.DB, loserUserId));
        await env.DB.batch(queries);
      }

      function sanitizeCardState(st, myId, isFinished) {
        const safePlayers = (st.players || []).map((p) => {
          const isMe = Number(p.id) === Number(myId);
          return {
            id: p.id,
            name: p.name,
            handCount: (p.hand || []).length,
            isDefender: Number(p.id) === Number(st.defenderId),
            hand: isMe || isFinished ? p.hand : [],
            stand: !!p.stand,
            score21: isMe || isFinished ? card21Score(p.hand || []) : null
          };
        });
        const opponent = (st.players || []).find((p) => Number(p.id) !== Number(myId));
        return {
          gameType: st.gameType,
          turnId: st.turnId,
          poker: st.gameType === "poker" ? {
            stage: st.stage || "preflop",
            pot: Number(st.pot)||0,
            currentBet: Number(st.currentBet)||0,
            minRaise: Number(st.minRaise)||20,
            players: (st.players||[]).map(p=>({id:p.id,stack:Number(p.stack)||0,roundBet:Number(p.roundBet)||0,checked:!!p.checked,folded:!!p.folded})),
            handName: st.handNames?.[myId] || "",
            showdown: isFinished ? (st.showdown || null) : null
          } : null,
          attackerId: st.attackerId,
          trump: st.trump,
          deckCount: (st.deck || []).length,
          table: st.table || [],
          community: st.community || [],
          players: safePlayers,
          log: st.log || "",
          board: st.board || null,
          ships: st.ships ? Object.fromEntries(Object.entries(st.ships).map(([k, v]) => [k, Number(k) === Number(myId) || isFinished ? v : [] ])) : null,
          shots: st.shots || null,
          hits: (st.hits && st.hits[myId]) || [],
          receivedHits: (st.hits && opponent && st.hits[opponent.id]) || [],
          goAt: st.gameType === "reaction" ? (st.goAt || 0) : null,
          reaction: st.reaction || null,
          ready: st.ready || null, lastSticker: st.lastSticker || null, maxPlayers: st.maxPlayers || 2, defenderId: st.defenderId || null, passedIds: st.passedIds || [], discardCount: (st.discardPile || []).length
        };
      }

      if (url.pathname === "/api/durak/shop" && request.method === "POST") {
        const {initData,action,cosmeticId}=await request.json();
        const tgUser=await verifyTelegramInitData(initData,env.BOT_TOKEN);
        if(!tgUser)return jsonResponse({error:"Auth error"},401);
        const catalog=[
          {id:"classic",name:"Классика 36",type:"back",price:0,pattern:"blue",description:"Традиционная колода с чистой типографикой"},
          {id:"royal",name:"Имперский двор",type:"back",price:25,pattern:"gold",description:"Золото, гербы и королевские орнаменты"},
          {id:"neon",name:"Неоновый клуб",type:"back",price:25,pattern:"neon",description:"Холодное свечение и геометрия кибер-клуба"},
          {id:"ruby",name:"Рубиновый бархат",type:"back",price:25,pattern:"ruby",description:"Бордовый лак, тонкая филигрань и розовое золото"},
          {id:"baroque",name:"Барочная гравюра",type:"back",price:25,pattern:"baroque",description:"Винтажная гравюра, кремовая бумага и медь"},
          {id:"mogayushaya",name:"могающая колода",type:"back",price:50,pattern:"mogayushaya",description:"Особая колода с фиолетово-золотым узором"},
          {id:"emoji",name:"Мемы и эмоции",type:"stickers",price:25,emojis:["😂","🔥","😎","👏","😭","🤡"]},
          {id:"party",name:"Вечеринка",type:"stickers",price:25,emojis:["🎉","🥳","💎","❤️","💀","👑"]},
          {id:"animals",name:"Зверский набор",type:"stickers",price:25,emojis:["🐸","🦊","🐼","🐵","🐱","🐺"]},
          {id:"chaos",name:"Полный хаос",type:"stickers",price:25,emojis:["💣","👀","🫠","🤯","🗿","💸"]}
        ];
        if(action==="list"){
          const owned=await env.DB.prepare("SELECT cosmetic_id FROM durak_cosmetics WHERE user_id=?").bind(tgUser.id).all();
          const user=await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id=?").bind(tgUser.id).first();
          await env.DB.prepare("INSERT OR IGNORE INTO durak_user_settings(user_id,card_style,sticker_pack) VALUES(?, ?, ?)").bind(tgUser.id,"classic","emoji").run();
          const settings=await env.DB.prepare("SELECT card_style,sticker_pack FROM durak_user_settings WHERE user_id=?").bind(tgUser.id).first();
          return jsonResponse({items:catalog,owned:(owned.results||[]).map(x=>x.cosmetic_id),balance:user?.stars_balance||0,settings:settings||{card_style:"classic",sticker_pack:"emoji"}});
        }
        if(action==="equip"){
          const allowed=["classic","royal","neon","ruby","baroque","mogayushaya","emoji","party","animals","chaos"];
          if(!allowed.includes(cosmeticId))return jsonResponse({error:"Стиль не найден"},400);
          if(["emoji","party","animals","chaos"].includes(cosmeticId)){const ownedPack=await env.DB.prepare("SELECT cosmetic_id FROM durak_cosmetics WHERE user_id=? AND cosmetic_id=?").bind(tgUser.id,cosmeticId).first();if(!ownedPack)return jsonResponse({error:"Сначала купи этот набор"},403);await env.DB.prepare("INSERT OR IGNORE INTO durak_user_settings(user_id,card_style,sticker_pack) VALUES(?,?,?)").bind(tgUser.id,"classic","emoji").run();await env.DB.prepare("UPDATE durak_user_settings SET sticker_pack=? WHERE user_id=?").bind(cosmeticId,tgUser.id).run();return jsonResponse({ok:true,stickerPack:cosmeticId});}
          if(cosmeticId!=="classic"){
            const ownedStyle=await env.DB.prepare("SELECT cosmetic_id FROM durak_cosmetics WHERE user_id=? AND cosmetic_id=?").bind(tgUser.id,cosmeticId).first();
            if(!ownedStyle)return jsonResponse({error:"Сначала купи это оформление"},403);
          }
          await env.DB.prepare("INSERT OR IGNORE INTO durak_user_settings(user_id,card_style,sticker_pack) VALUES(?, ?, ?)").bind(tgUser.id,"classic","emoji").run();
          await env.DB.prepare("UPDATE durak_user_settings SET card_style=? WHERE user_id=?").bind(cosmeticId,tgUser.id).run();
          return jsonResponse({ok:true,style:cosmeticId});
        }
        const item=catalog.find(x=>x.id===cosmeticId);
        if(!item||item.price<=0)return jsonResponse({error:"Набор не найден"},404);
        const owned=await env.DB.prepare("SELECT cosmetic_id FROM durak_cosmetics WHERE user_id=? AND cosmetic_id=?").bind(tgUser.id,item.id).first();
        if(owned)return jsonResponse({ok:true,alreadyOwned:true});
        const user=await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id=?").bind(tgUser.id).first();
        if(!user||Number(user.stars_balance)<item.price)return jsonResponse({error:"Недостаточно Stars на игровом балансе"},400);
        const purchase=await env.DB.batch([
          env.DB.prepare("UPDATE users SET stars_balance=stars_balance-? WHERE user_id=? AND stars_balance>=? AND NOT EXISTS (SELECT 1 FROM durak_cosmetics WHERE user_id=? AND cosmetic_id=?)").bind(item.price,tgUser.id,item.price,tgUser.id,item.id),
          env.DB.prepare("INSERT OR IGNORE INTO durak_cosmetics(user_id,cosmetic_id,purchased_at) VALUES(?,?,?)").bind(tgUser.id,item.id,Date.now())
        ]);
        if(!purchase[0]?.meta?.changes)return jsonResponse({error:"Недостаточно Stars или предмет уже куплен"},400);
        const fresh=await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id=?").bind(tgUser.id).first();
        return jsonResponse({ok:true,balance:fresh?.stars_balance||0,owned:true});
      }
      if (url.pathname === "/api/cards/list" && request.method === "GET") {
        // В список попадают только свежие столы, где ещё действительно есть свободные места.
        // Зависшие комнаты старше 30 минут удаляются, заполненные/некорректные закрываются.
        await env.DB.prepare("DELETE FROM card_rooms WHERE created_at < ?").bind(now - 1800).run();
        const rows = await env.DB.prepare("SELECT id, game_type, host_name, currency, bet, status, state_json, created_at FROM card_rooms WHERE status = 'waiting' AND created_at >= ? ORDER BY created_at DESC LIMIT 50").bind(now - 1800).all();
        const rooms = [];
        const closeIds = [];
        for (const r of (rows.results || [])) {
          let st = {};
          try { st = JSON.parse(r.state_json || "{}"); } catch (e) { closeIds.push(r.id); continue; }
          const players = Array.isArray(st.players) ? st.players.length : 0;
          const maxPlayers = r.game_type === "durak" ? Math.max(2, Math.min(4, Number(st.maxPlayers) || 2)) : 2;
          if (players >= maxPlayers || players < 1) { closeIds.push(r.id); continue; }
          rooms.push({ id:r.id, game_type:r.game_type, host_name:r.host_name, currency:r.currency, bet:r.bet, status:r.status, players, max_players:maxPlayers, created_at:r.created_at });
        }
        if (closeIds.length) {
          const statements = closeIds.map(id => env.DB.prepare("UPDATE card_rooms SET status = 'closed', updated_at = ? WHERE id = ? AND status = 'waiting'").bind(now, id));
          await env.DB.batch(statements);
        }
        return jsonResponse({ rooms });
      }

      if (url.pathname === "/api/cards/create" && request.method === "POST") {
        try {
        const { initData, gameType, currency, bet, maxPlayers } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const cur = currency === "stars" ? "stars" : "coins";
        const safeBet = Math.floor(Number(bet) || 0);
        if (!Number.isSafeInteger(safeBet) || safeBet < 0 || (currency === "stars" && safeBet > 0 && safeBet < 20)) {
          return jsonResponse({ error: "Минимальная ставка — 20. Укажи целое число." }, 400);
        }
        let user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
        if (!user) {
          const hostName = tgUser.first_name || tgUser.username || "Игрок";
          await env.DB.prepare("INSERT INTO users (user_id, username, first_name, referrer_id, stars_balance, coins) VALUES (?, ?, ?, 0, 0, 0)")
            .bind(tgUser.id, tgUser.username || "", hostName)
            .run();
          user = { selected_car: "priora" };
        }

        if (safeBet > 0) {
          const okDebit = await debitBet(env.DB, tgUser.id, cur, safeBet);
          if (!okDebit) return jsonResponse({ error: cur === "stars" ? "Недостаточно Stars ⭐" : "Недостаточно монет 🪙" }, 400);
        }

        const roomId = String(Math.floor(1000 + Math.random() * 9000));
        const hostName = tgUser.first_name || tgUser.username || "Игрок";
        const ALL_GAMES = ["durak", "21", "poker", "tictactoe", "battleship", "reaction"];
        const gType = ALL_GAMES.includes(gameType) ? gameType : "durak";
        const seats = gType === "durak" ? Math.max(2, Math.min(4, Number(maxPlayers) || 2)) : 2;
        const initState = { gameType: gType, maxPlayers: seats, players: [{ id: tgUser.id, name: hostName, hand: [] }], log: `Ожидание игроков: 1/${seats}` };

        await env.DB.prepare(
          "INSERT INTO card_rooms (id, game_type, host_id, host_name, currency, bet, status, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?)"
        )
          .bind(roomId, gType, tgUser.id, hostName, cur, safeBet, JSON.stringify(initState), now, now)
          .run();

        return jsonResponse({ ok: true, roomId });
        } catch (e) {
          return jsonResponse({ error: "Ошибка создания стола: " + String(e?.message || e) }, 500);
        }
      }
      if (url.pathname === "/api/cards/join" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);
        const room = await env.DB.prepare("SELECT * FROM card_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Стол не найден или закрыт" }, 404);
        const st = JSON.parse(room.state_json || "{}");
        const existing = (st.players || []).find(p => Number(p.id) === Number(tgUser.id));
        if (existing) return jsonResponse({ok:true,room:{id:room.id,game_type:room.game_type,currency:room.currency,bet:room.bet,status:room.status,winner_name:room.winner_name},state:sanitizeCardState(st,tgUser.id,room.status==="finished"),myId:tgUser.id});
        const maxPlayers = room.game_type === "durak" ? Math.max(2,Math.min(4,Number(st.maxPlayers)||2)) : 2;
        if (room.status !== "waiting" || (st.players||[]).length >= maxPlayers) return jsonResponse({error:"За столом уже нет свободных мест"},400);
        const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
        if (!user) return jsonResponse({error:"Профиль не найден"},400);
        if (room.bet > 0) {
          const okDebit = await debitBet(env.DB,tgUser.id,room.currency,room.bet);
          if (!okDebit) return jsonResponse({error:`Для входа нужно ${room.bet} ${room.currency==="stars"?"⭐":"🪙"}`},400);
        }
        st.players.push({id:tgUser.id,name:tgUser.first_name||tgUser.username||"Игрок",hand:[]});
        let status="waiting";
        if(st.players.length===maxPlayers){
          if(room.game_type==="poker"){
            const deck=buildDeck(false);
            for(const p of st.players){p.hand=deck.splice(0,2);p.stack=1000;p.roundBet=0;p.checked=false;p.folded=false;}
            st.deck=deck;st.community=[];st.stage="preflop";st.pot=0;st.currentBet=0;st.minRaise=20;
            st.turnId=st.players[0].id;st.handNames={};
            st.log="Раздача готова. Сделай чек или открой ставку";
          }else{
            const deck=buildDeck(true);
            for(const p of st.players)p.hand=deck.splice(0,6);
            st.trump=deck[deck.length-1];st.deck=deck;st.table=[];st.discardPile=[];
            st.attackerId=st.players[0].id;st.defenderId=st.players[1].id;
            st.defenderStartHandCount=st.players[1].hand.length;
            st.turnId=st.attackerId;st.passedIds=[];st.lastAttackerId=st.attackerId;
            st.log=`Козырь ${st.trump.s}. ${st.players[0].name} атакует, ${st.players[1].name} защищается`;
          }
          status="playing";
        } else {
          st.log=`Игроков за столом: ${st.players.length}/${maxPlayers}. Ждём остальных`;
        }
        await env.DB.prepare("UPDATE card_rooms SET status=?,state_json=?,updated_at=? WHERE id=?").bind(status,JSON.stringify(st),now,room.id).run();
        return jsonResponse({ok:true,room:{id:room.id,game_type:room.game_type,currency:room.currency,bet:room.bet,status,winner_name:room.winner_name},state:sanitizeCardState(st,tgUser.id,false),myId:tgUser.id});
      }
      if (url.pathname === "/api/cards/state" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM card_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Стол закрыт" }, 404);

        const st = JSON.parse(room.state_json || "{}");
        return jsonResponse({
          ok: true,
          room: { id: room.id, game_type: room.game_type, currency: room.currency, bet: room.bet, status: room.status, winner_name: room.winner_name },
          state: sanitizeCardState(st, tgUser.id, room.status === "finished"),
          myId: tgUser.id
        });
      }

      // Расстановка кораблей в морском бою
      if (url.pathname === "/api/cards/ships" && request.method === "POST") {
        const { initData, roomId, ships } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM card_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room || room.status !== "playing") return jsonResponse({ error: "Игра не активна" }, 400);

        const st = JSON.parse(room.state_json || "{}");
        if (!st.ships) st.ships = {};
        if (!Array.isArray(ships) || !ships.length) return jsonResponse({ error: "Некорректная расстановка" }, 400);

        const clean = ships.map((s) => (Array.isArray(s) ? s.map(Number).filter((n) => n >= 0 && n <= 24) : [])).filter((s) => s.length > 0);
        if (!clean.length) return jsonResponse({ error: "Нет кораблей" }, 400);
        st.ships[tgUser.id] = clean;

        const opp = st.players.find((p) => Number(p.id) !== Number(tgUser.id));
        const bothReady = opp && st.ships[opp.id] && st.ships[opp.id].length;
        st.log = bothReady ? "Оба флота готовы! Начинайте обстрел" : `${st.players.find((p) => Number(p.id) === Number(tgUser.id))?.name || "Игрок"} расставил флот. Ждём соперника`;

        await env.DB.prepare("UPDATE card_rooms SET state_json = ?, updated_at = ? WHERE id = ?")
          .bind(JSON.stringify(st), now, room.id)
          .run();

        return jsonResponse({
          ok: true,
          room: { id: room.id, game_type: room.game_type, currency: room.currency, bet: room.bet, status: room.status, winner_name: room.winner_name },
          state: sanitizeCardState(st, tgUser.id, false),
          myId: tgUser.id
        });
      }

      if (url.pathname === "/api/cards/action" && request.method === "POST") {
        const { initData, roomId, move, cardIndex, cardIndices, sticker, targetPairIndex, amount } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM card_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room || room.status !== "playing") return jsonResponse({ error: "Игра не активна" }, 400);

        const st = JSON.parse(room.state_json || "{}");
        const me = st.players.find((p) => Number(p.id) === Number(tgUser.id));
        const opp = st.players.find((p) => Number(p.id) !== Number(tgUser.id));
        if (!me || !opp) return jsonResponse({ error: "Игрок не за столом" }, 403);

        if (move === "surrender") {
          st.log = `${me.name} сдался! Победил ${opp.name}`;
          await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
          await payoutCardWinner(room, opp.id, opp.name, me.id, room.game_type === "durak" ? st.players.length : 2);
          return jsonResponse({
            ok: true,
            room: { ...room, status: "finished", winner_name: opp.name },
            state: sanitizeCardState(st, tgUser.id, true),
            myId: tgUser.id
          });
        }

        if (move === "sticker") {
          const prefs = room.game_type === "durak" ? await env.DB.prepare("SELECT sticker_pack FROM durak_user_settings WHERE user_id = ?").bind(tgUser.id).first() : null;
          const allowed = prefs?.sticker_pack === "party" ? ["🎉","🥳","💎","❤️","💀","👑"] : ["😂","🔥","😎","👏","😭","🤡","❤️","💀","🎉","🥳","👑","💸"];
          if (!allowed.includes(sticker)) return jsonResponse({ error: "Стикер недоступен" }, 400);
          st.lastSticker = { emoji: sticker, userId: me.id, at: Date.now() };
          await env.DB.prepare("UPDATE card_rooms SET state_json = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(st), now, room.id).run();
          return jsonResponse({ ok: true, room: { id: room.id, game_type: room.game_type, currency: room.currency, bet: room.bet, status: room.status, winner_name: room.winner_name }, state: sanitizeCardState(st, tgUser.id, room.status === "finished"), myId: tgUser.id });
        }
        if (room.game_type !== "durak" && Number(st.turnId) !== Number(me.id)) {
          return jsonResponse({ error: "Сейчас ход соперника" }, 400);
        }

        // --- ИГРА 21 ---
        if (room.game_type === "21") {
          if (move === "hit") {
            const card = st.deck.shift();
            if (card) me.hand.push(card);
            const myScore = card21Score(me.hand);
            if (myScore > 21) {
              st.log = `${me.name} перебрал (${myScore})! Победил ${opp.name}`;
              await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
              await payoutCardWinner(room, opp.id, opp.name, me.id);
              return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: opp.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
            }
            st.log = `${me.name} взял карту`;
            if (!opp.stand) st.turnId = opp.id;
          } else if (move === "stand") {
            me.stand = true;
            st.log = `${me.name} остановился`;
            if (opp.stand) {
              const s1 = card21Score(me.hand);
              const s2 = card21Score(opp.hand);
              const winner = s1 >= s2 ? me : opp;
              st.log = `Вскрытие! ${me.name}: ${s1}, ${opp.name}: ${s2}. Победил ${winner.name}!`;
              await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
              await payoutCardWinner(room, winner.id, winner.name, winner.id === me.id ? opp.id : me.id);
              return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: winner.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
            }
            st.turnId = opp.id;
          }
        }

        // --- TEXAS HOLD'EM ---
        if (room.game_type === "poker") {
          const players=st.players||[];
          const other=players.find(p=>Number(p.id)!==Number(me.id));
          if(!Array.isArray(st.community))st.community=[];
          if(!Array.isArray(st.deck))st.deck=[];
          if(!Number.isFinite(Number(st.pot)))st.pot=0;
          if(!Number.isFinite(Number(st.currentBet)))st.currentBet=0;
          if(!Number.isFinite(Number(me.stack)))me.stack=1000;
          if(!Number.isFinite(Number(other.stack)))other.stack=1000;
          if(!Number.isFinite(Number(me.roundBet)))me.roundBet=0;
          if(!Number.isFinite(Number(other.roundBet)))other.roundBet=0;
          const describeHand=(cards)=>{
            const vals=cards.map(c=>Number(c.r)).sort((a,b)=>b-a),suits=cards.map(c=>c.s),flush=suits.every(v=>v===suits[0]),unique=[...new Set(vals)];
            let straight=unique.length===5&&(vals[0]-vals[4]===4?vals[0]:(vals[0]===14&&vals[1]===5&&vals[2]===4&&vals[3]===3&&vals[4]===2?5:0));
            const counts={};vals.forEach(v=>counts[v]=(counts[v]||0)+1);
            const groups=Object.values(counts).sort((a,b)=>b-a);
            if(flush&&straight===14)return "Роял-флеш";
            if(flush&&straight)return "Стрит-флеш";
            if(groups[0]===4)return "Каре";
            if(groups[0]===3&&groups[1]===2)return "Фулл-хаус";
            if(flush)return "Флеш";
            if(straight)return "Стрит";
            if(groups[0]===3)return "Тройка";
            if(groups[0]===2&&groups[1]===2)return "Две пары";
            if(groups[0]===2)return "Пара";
            return "Старшая карта";
          };
          const getBestHand=(cards)=>{
            let best=-1,bestCards=[];
            for(let a=0;a<cards.length-4;a++)for(let b=a+1;b<cards.length-3;b++)for(let c=b+1;c<cards.length-2;c++)for(let d=c+1;d<cards.length-1;d++)for(let e=d+1;e<cards.length;e++){
              const five=[cards[a],cards[b],cards[c],cards[d],cards[e]],score=evalPoker5(five);
              if(score>best){best=score;bestCards=five;}
            }
            return {score:best,name:describeHand(bestCards),cards:bestCards};
          };
          const finishShowdown=async()=>{
            const a=getBestHand([...me.hand,...st.community]),b=getBestHand([...other.hand,...st.community]);
            const draw=a.score===b.score,winner=a.score>=b.score?me:other;
            st.showdown={winnerId:draw?null:winner.id,winnerName:draw?"Ничья":winner.name,players:[
              {id:me.id,name:me.name,combination:a.name,cards:me.hand,bestCards:a.cards},
              {id:other.id,name:other.name,combination:b.name,cards:other.hand,bestCards:b.cards}
            ]};
            st.handNames={[me.id]:a.name,[other.id]:b.name};
            st.log=draw?"Шоудаун! Ничья":`Шоудаун! ${winner.name} победил с комбинацией «${winner.id===me.id?a.name:b.name}»`;
            await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st),room.id).run();
            await payoutCardWinner(room,draw?me.id:winner.id,draw?"Ничья":winner.name,draw?null:(winner.id===me.id?other.id:me.id));
            return true;
          };
          const closeStreet=async()=>{
            me.checked=false;other.checked=false;me.roundBet=0;other.roundBet=0;st.currentBet=0;
            if(Number(me.stack)===0||Number(other.stack)===0){
              while(st.community.length<5&&st.deck.length)st.community.push(st.deck.shift());
              st.stage="showdown";return finishShowdown();
            }
            if(st.stage==="preflop"){st.community.push(...st.deck.splice(0,3));st.stage="flop";st.log="Флоп открыт — три общие карты";}
            else if(st.stage==="flop"){st.community.push(st.deck.shift());st.stage="turn";st.log="Тёрн открыт";}
            else if(st.stage==="turn"){st.community.push(st.deck.shift());st.stage="river";st.log="Ривер открыт — последняя улица";}
            else return finishShowdown();
            st.turnId=players[0].id;return false;
          };
          const current=Number(st.currentBet)||0, mine=Number(me.roundBet)||0, theirs=Number(other.roundBet)||0;
          if(move==="sticker"){
            const allowed=["😂","🔥","😎","👏","😭","🤡","❤️","💀","🎉","🥳","👑","💸"];
            if(!allowed.includes(sticker))return jsonResponse({error:"Стикер недоступен"},400);
            st.lastSticker={emoji:sticker,userId:me.id,at:Date.now()};
          }else if(move==="fold"){
            st.showdown={winnerId:other.id,winnerName:other.name,reason:"Соперник сбросил карты",players:[{id:me.id,name:me.name,combination:"Сброс",cards:me.hand},{id:other.id,name:other.name,combination:"Победа без вскрытия",cards:[]}]};
            st.log=`${me.name} сбросил карты. Победил ${other.name}`;
            await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st),room.id).run();
            await payoutCardWinner(room,other.id,other.name,me.id);
            return jsonResponse({ok:true,room:{...room,status:"finished",winner_name:other.name},state:sanitizeCardState(st,tgUser.id,true),myId:tgUser.id});
          }else if(move==="check"){
            if(mine!==current)return jsonResponse({error:"Нужно уравнять ставку или сбросить карты"},400);
            me.checked=true;
            if(other.checked&&theirs===current){if(await closeStreet())return jsonResponse({ok:true,room:{...room,status:"finished",winner_name:other.name},state:sanitizeCardState(st,tgUser.id,true),myId:tgUser.id});}
            else st.turnId=other.id;
          }else if(move==="call"){
            const due=current-mine;if(due<0)return jsonResponse({error:"Ставка уже перекрыта"},400);
            if(due>Number(me.stack))return jsonResponse({error:"Недостаточно фишек"},400);
            me.stack-=due;me.roundBet+=due;st.pot+=due;
            st.log=due? `${me.name} уравнял ${due}` : `${me.name} уравнял ставку`;
            if(Number(me.roundBet)===Number(other.roundBet)){if(await closeStreet())return jsonResponse({ok:true,room:{...room,status:"finished",winner_name:st.showdown?.winnerName||other.name},state:sanitizeCardState(st,tgUser.id,true),myId:tgUser.id});}
            else st.turnId=other.id;
          }else if(move==="allin"){
            const due=Number(me.stack)||0;
            if(due<=0)return jsonResponse({error:"У тебя не осталось фишек"},400);
            me.stack=0;me.roundBet+=due;st.pot+=due;
            if(me.roundBet>current){st.currentBet=me.roundBet;me.checked=false;other.checked=false;st.turnId=other.id;st.log=`${me.name} идёт ALL IN на ${me.roundBet} фишек`;}
            else if(Number(other.roundBet)>=Number(me.roundBet)){st.log=`${me.name} идёт ALL IN`;if(await closeStreet())return jsonResponse({ok:true,room:{...room,status:"finished",winner_name:st.showdown?.winnerName},state:sanitizeCardState(st,tgUser.id,true),myId:tgUser.id});}
            else {st.log=`${me.name} идёт ALL IN. Сопернику нужно ответить`;st.turnId=other.id;}
          }else if(move==="bet"||move==="raise"){
            const raiseBy=Math.max(5,Math.floor((Number(amount)||5)/5)*5);
            if(raiseBy>Number(me.stack))return jsonResponse({error:"Недостаточно фишек"},400);
            const target=current+raiseBy,due=target-mine;
            if(due>Number(me.stack))return jsonResponse({error:"Слишком высокая ставка"},400);
            me.stack-=due;me.roundBet=target;st.pot+=due;st.currentBet=target;me.checked=false;other.checked=false;st.turnId=other.id;
            st.log=`${me.name} ${current>0?"повысил":"поставил"} до ${target}`;
          }else return jsonResponse({error:"Неизвестное действие покера"},400);
        }
        // --- ПОДКИДНОЙ ДУРАК: 2-4 ИГРОКА ---
        if (room.game_type === "durak") {
          const players = st.players || [];
          const defenderId = Number(st.defenderId || players[1]?.id);
          const defender = players.find(p => Number(p.id) === defenderId);
          const attackers = players.filter(p => Number(p.id) !== defenderId);
          if (!defender || attackers.length < 1) return jsonResponse({ error: "Некорректный состав стола" }, 400);
          if (!Array.isArray(st.passedIds)) st.passedIds = [];
          st.passedIds = [...new Set(st.passedIds.map(Number))];
          if (!Array.isArray(st.table)) st.table = [];
          if (!Array.isArray(st.discardPile)) st.discardPile = [];
          const isDefender = Number(me.id) === defenderId;
          const activeAttackers = () => attackers.filter(p => (p.hand || []).length > 0);
          const allPassed = () => activeAttackers().every(p => st.passedIds.includes(Number(p.id)));
          const nextAttacker = (fromId) => {
            const idx = players.findIndex(p => Number(p.id) === Number(fromId));
            if (idx < 0) return null;
            for (let step = 1; step <= players.length; step++) {
              const p = players[(idx + step) % players.length];
              if (Number(p.id) !== defenderId && p.hand.length > 0 && !st.passedIds.includes(Number(p.id))) return p;
            }
            return null;
          };
          const refillHands = () => {
            const startIdx = players.findIndex(p => Number(p.id) === Number(st.attackerId));
            const order = [];
            for (let i = 0; i < players.length; i++) order.push(players[(Math.max(0, startIdx) + i) % players.length]);
            for (const p of order) while (p.hand.length < 6 && st.deck.length) p.hand.push(st.deck.shift());
          };
          const nextPlayerWithCards = (afterId, excludedId = null) => {
            const idx = players.findIndex(p => Number(p.id) === Number(afterId));
            for (let step = 1; step <= players.length; step++) {
              const p = players[(Math.max(0, idx) + step) % players.length];
              if (Number(p.id) !== Number(excludedId) && p.hand.length > 0) return p;
            }
            return null;
          };
          const allCovered = () => st.table.length > 0 && st.table.every(p => !!p.defense);
          const hasOpenAttack = () => st.table.some(p => !p.defense);

          if (move === "sticker") {
            const allowed = ["😂", "🔥", "😎", "👏", "😭", "🤡", "❤️", "💀"];
            if (!allowed.includes(sticker)) return jsonResponse({ error: "Стикер недоступен" }, 400);
            st.lastSticker = { emoji: sticker, userId: me.id, at: Date.now() };
          } else if (move === "playMany") {
            if (isDefender || Number(me.id) !== Number(st.attackerId) || st.passedIds.includes(Number(me.id))) return jsonResponse({ error: "Сейчас нельзя подкидывать карты" }, 400);
            if (!Array.isArray(cardIndices) || cardIndices.length < 2) return jsonResponse({ error: "Выбери минимум две карты" }, 400);
            const indices = [...new Set(cardIndices.map(Number))].sort((a,b)=>b-a);
            if (indices.length !== cardIndices.length || indices.some(i=>!Number.isInteger(i) || i<0 || i>=me.hand.length)) return jsonResponse({ error: "Выбраны неверные карты" }, 400);
            const selected = indices.map(i=>me.hand[i]);
            const maxThrow = Math.min(6, Number(st.defenderStartHandCount) || defender.hand.length);
            if (st.table.length + selected.length > maxThrow) return jsonResponse({ error: "Нельзя подкинуть больше карт, чем у защищающегося было на руках" }, 400);
            const allowedRanks = new Set(st.table.flatMap(p=>[p.attack.r,p.defense?.r].filter(Boolean)));
            if (allowedRanks.size && selected.some(c=>!allowedRanks.has(c.r))) return jsonResponse({ error: "Можно подкидывать только карты совпадающего достоинства" }, 400);
            if (!allowedRanks.size && selected.some(c=>c.r!==selected[0].r)) return jsonResponse({ error: "В первой атаке несколько карт должны быть одного достоинства" }, 400);
            for (const i of indices) me.hand.splice(i,1);
            for (const card of selected) st.table.push({attack:card,defense:null});
            st.lastAttackerId = me.id;
            st.turnId = defenderId;
            st.log = `${me.name} выложил ${selected.length} карты. Ход защиты`;
          } else if (move === "play") {
            const idx = Number(cardIndex), card = me.hand[idx];
            if (!card) return jsonResponse({ error: "Неверная карта" }, 400);
            if (isDefender) {
              const requestedPairIndex = targetPairIndex === null || targetPairIndex === undefined ? -1 : Number(targetPairIndex);
              const pair = Number.isInteger(requestedPairIndex) && requestedPairIndex >= 0
                ? st.table[requestedPairIndex]
                : st.table.find(p => !p.defense);
              if (!pair || pair.defense) return jsonResponse({ error: "Выбери непобитую карту, которую хочешь отбить" }, 400);
              const beats = card.s === pair.attack.s && card.r > pair.attack.r;
              const trumpBeats = card.s === st.trump?.s && pair.attack.s !== st.trump?.s;
              if (!beats && !trumpBeats) return jsonResponse({ error: "Эта карта не бьёт атакующую" }, 400);
              me.hand.splice(idx, 1);
              pair.defense = card;
              const maxThrow = Math.min(6, Number(st.defenderStartHandCount) || defender.hand.length);
              const canThrow = (p) => st.table.length < maxThrow && (p.hand || []).some(c =>
                st.table.some(pair => pair.attack.r === c.r || pair.defense?.r === c.r)
              );
              let next = nextAttacker(st.lastAttackerId ?? defenderId);
              while (next && !canThrow(next)) {
                if (!st.passedIds.includes(Number(next.id))) st.passedIds.push(Number(next.id));
                next = nextAttacker(next.id);
              }
              st.turnId = next ? next.id : (allCovered() ? st.attackerId : defenderId);
              st.log = next
                ? `${me.name} отбился. Подкидывает ${next.name}`
                : (allCovered() ? "Все карты побиты. Можно нажать «Бито»" : `${me.name} отбился`);
            } else {
              if (st.passedIds.includes(Number(me.id))) return jsonResponse({ error: "Вы уже пропустили подкидывание в этом раунде" }, 400);
              if (st.table.length === 0 && Number(me.id) !== Number(st.attackerId)) return jsonResponse({ error: "Первую карту раунда кладёт атакующий" }, 400);
              if (st.table.length && !st.table.some(p => p.attack.r === card.r || p.defense?.r === card.r)) return jsonResponse({ error: "Можно подкидывать только карту совпадающего достоинства" }, 400);
              const maxThrow = Math.min(6, Number(st.defenderStartHandCount) || defender.hand.length);
              if (st.table.length >= maxThrow) return jsonResponse({ error: "Нельзя подкинуть больше карт, чем было у защищающегося на руках в начале раунда" }, 400);
              me.hand.splice(idx, 1);
              st.table.push({ attack: card, defense: null });
              st.lastAttackerId = me.id;
              st.turnId = defenderId;
              st.log = `${me.name} подкинул ${card.r}${card.s}. Можно продолжать атаку или отбиваться`;
            }
          } else if (move === "take" && isDefender && hasOpenAttack()) {
            for (const pair of st.table) {
              defender.hand.push(pair.attack);
              if (pair.defense) defender.hand.push(pair.defense);
            }
            st.table = [];
            st.passedIds = [];
            refillHands();
            const newAttacker = nextPlayerWithCards(defenderId);
            if (newAttacker) {
              const newDefender = nextPlayerWithCards(newAttacker.id, newAttacker.id);
              st.attackerId = newAttacker.id;
              st.defenderId = newDefender?.id ?? newAttacker.id;
              st.defenderStartHandCount = newDefender?.hand.length || 0;
              st.turnId = st.attackerId;
            }
            st.lastAttackerId = st.attackerId;
            st.log = `${defender.name} забрал карты. Начинается новый круг`;
          } else if (move === "bito" && !isDefender && Number(me.id) === Number(st.attackerId) && allCovered() && (allPassed() || players.length === 2)) {
            st.discardPile.push(...st.table.flatMap(p => [p.attack, p.defense].filter(Boolean)));
            st.table = [];
            st.passedIds = [];
            refillHands();
            const newAttacker = defender;
            const newDefender = nextPlayerWithCards(newAttacker.id, newAttacker.id);
            st.attackerId = newAttacker.id;
            st.defenderId = newDefender?.id ?? newAttacker.id;
            st.defenderStartHandCount = newDefender?.hand.length || 0;
            st.turnId = st.attackerId;
            st.lastAttackerId = st.attackerId;
            st.log = `Бито! Теперь атакует ${newAttacker.name}`;
          } else {
            return jsonResponse({ error: "Сейчас это действие недоступно" }, 400);
          }

          if (st.deck.length === 0) {
            const alive = players.filter(p => p.hand.length > 0);
            if (alive.length <= 1) {
              const loser = alive[0] || null;
              const winner = players.find(p => !loser || Number(p.id) !== Number(loser.id)) || me;
              st.log = loser ? `${loser.name} остался с картами — дурак! Победил ${winner.name}` : `${winner.name} победил!`;
              await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
              await payoutCardWinner(room, winner.id, winner.name, loser?.id || me.id, players.length);
              return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: winner.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
            }
          }
        }

        // --- КРЕСТИКИ-НОЛИКИ 3×3 ---
        if (room.game_type === "tictactoe") {
          const cell = Number(cardIndex);
          if (!st.board) st.board = Array(9).fill("");
          if (cell < 0 || cell > 8 || st.board[cell]) return jsonResponse({ error: "Клетка занята" }, 400);
          const sym = Number(me.id) === Number(st.players[0].id) ? "X" : "O";
          st.board[cell] = sym;
          const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
          const winLine = lines.find(([a,b,c]) => st.board[a] && st.board[a] === st.board[b] && st.board[a] === st.board[c]);
          if (winLine) {
            st.log = `${me.name} собрал линию ${sym}! Победа!`;
            await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
            await payoutCardWinner(room, me.id, me.name, opp.id);
            return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: me.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
          }
          if (st.board.every((c) => c)) {
            st.log = "Ничья! Клетки кончились — ставки возвращены";
            st.turnId = 0;
            const balanceColumn = room.currency === "stars" ? "stars_balance" : "coins";
            await env.DB.batch([
              env.DB.prepare("UPDATE card_rooms SET status = 'finished', winner_name = 'Ничья', state_json = ?, updated_at = ? WHERE id = ?")
                .bind(JSON.stringify(st), now, room.id),
              env.DB.prepare(`UPDATE users SET ${balanceColumn} = COALESCE(${balanceColumn}, 0) + ? WHERE user_id = ?`)
                .bind(room.bet || 0, st.players[0].id),
              env.DB.prepare(`UPDATE users SET ${balanceColumn} = COALESCE(${balanceColumn}, 0) + ? WHERE user_id = ?`)
                .bind(room.bet || 0, st.players[1].id)
            ]);
            return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: "Ничья" }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
          }
          st.turnId = opp.id;
          st.log = `${me.name} поставил ${sym}. Ход ${opp.name}`;
        }

        // --- МОРСКОЙ БОЙ 5×5 ---
        if (room.game_type === "battleship") {
          const idx = Number(cardIndex);
          if (idx < 0 || idx > 24) return jsonResponse({ error: "Неверная клетка" }, 400);
          if (!st.ships) st.ships = {};
          if (!st.ships[me.id]) return jsonResponse({ error: "Сначала расставь корабли" }, 400);
          const key = String(opp.id);
          if (!st.ships[key] || !st.ships[key].length) {
            // соперник ещё не расставил
            return jsonResponse({ error: "Соперник ещё расставляет корабли" }, 400);
          }
          if (!st.shots) st.shots = {};
          if (!st.shots[me.id]) st.shots[me.id] = [];
          if (st.shots[me.id].includes(idx)) return jsonResponse({ error: "Уже стрелял сюда" }, 400);
          st.shots[me.id].push(idx);

          const oppShips = st.ships[key];
          const hitShip = oppShips.find((s) => s.includes(idx));
          if (hitShip) {
            if (!st.hits) st.hits = {};
            if (!st.hits[me.id]) st.hits[me.id] = [];
            st.hits[me.id].push(idx);
            const sunk = hitShip.every((c) => st.shots[me.id].includes(c));
            st.log = sunk ? `${me.name} ПОДБИЛ корабль ${opp.name}!` : `${me.name} попал!`;
            if (oppShips.every((s) => s.every((c) => st.shots[me.id].includes(c)))) {
              st.log = `${me.name} потопил весь флот! Победа!`;
              await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
              await payoutCardWinner(room, me.id, me.name, opp.id);
              return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: me.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
            }
            st.turnId = me.id; // попал — стреляешь снова
          } else {
            st.log = `${me.name} промахнулся`;
            st.turnId = opp.id;
          }
        }

        // --- РЕАКЦИЯ ---
        if (room.game_type === "reaction") {
          if (move === "react") {
            if (!st.goAt || Date.now() < st.goAt) return jsonResponse({ error: "Рано! Жди сигнала" }, 400);
            const rt = Date.now() - st.goAt;
            st.reaction = st.reaction || {};
            st.reaction[me.id] = rt;
            st.log = `${me.name} среагировал за ${rt} мс`;
            if (st.reaction[opp.id] !== undefined) {
              const winner = st.reaction[me.id] <= st.reaction[opp.id] ? me : opp;
              st.log = `⏱ ${me.name}: ${st.reaction[me.id]} мс • ${opp.name}: ${st.reaction[opp.id]} мс. Победа ${winner.name}!`;
              await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
              await payoutCardWinner(room, winner.id, winner.name, winner.id === me.id ? opp.id : me.id);
              return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: winner.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
            }
            st.turnId = opp.id;
          }
        }

        await env.DB.prepare("UPDATE card_rooms SET state_json = ?, updated_at = ? WHERE id = ?")
          .bind(JSON.stringify(st), now, room.id)
          .run();

        return jsonResponse({
          ok: true,
          room: { id: room.id, game_type: room.game_type, currency: room.currency, bet: room.bet, status: room.status, winner_name: "" },
          state: sanitizeCardState(st, tgUser.id, false),
          myId: tgUser.id
        });
      }
    }
    // === ВЫВОД ЗВЁЗД ПОДАРКАМИ TELEGRAM (БЕЗ ХОЛДА) ===
    if (url.pathname === "/api/gifts/list" && request.method === "GET") {
      const resp = await tgApi(env.BOT_TOKEN, "getAvailableGifts", {});
      if (!resp.ok) return jsonResponse({ error: "Не удалось загрузить подарки" }, 500);

      const gifts = (resp.result?.gifts || [])
        .filter((g) => !g.total_count || g.remaining_count > 0)
        .map((g) => ({
          id: g.id,
          emoji: g.sticker?.emoji || "🎁",
          star_count: g.star_count,
          remaining: g.remaining_count ?? null
        }))
        .sort((a, b) => a.star_count - b.star_count);

      return jsonResponse({ ok: true, gifts });
    }

    if (url.pathname === "/api/gifts/withdraw" && request.method === "POST") {
      const { initData, giftId } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);
      if (!giftId) return jsonResponse({ error: "Не выбран подарок" }, 400);

      const available = await tgApi(env.BOT_TOKEN, "getAvailableGifts", {});
      if (!available.ok) return jsonResponse({ error: "Не удалось проверить цену подарка" }, 502);
      const gift = (available.result?.gifts || []).find((g) => String(g.id) === String(giftId));
      if (!gift || (gift.total_count && Number(gift.remaining_count) <= 0)) {
        return jsonResponse({ error: "Подарок закончился или больше недоступен" }, 400);
      }
      const cost = Math.floor(Number(gift.star_count) || 0);
      if (cost < 1) return jsonResponse({ error: "У подарка некорректная цена" }, 400);

      const debit = await env.DB.prepare(
        "UPDATE users SET stars_balance = stars_balance - ? WHERE user_id = ? AND COALESCE(stars_balance, 0) >= ?"
      ).bind(cost, tgUser.id, cost).run();
      if (!(debit.meta?.changes > 0)) {
        return jsonResponse({ error: "Недостаточно доступных Stars ⭐ для этого подарка" }, 400);
      }

      const sendRes = await tgApi(env.BOT_TOKEN, "sendGift", {
        user_id: tgUser.id,
        gift_id: String(giftId),
        text: "🎁 Вывод выигрыша из PRE×GAME!"
      });
      if (!sendRes.ok) {
        await env.DB.prepare("UPDATE users SET stars_balance = stars_balance + ? WHERE user_id = ?")
          .bind(cost, tgUser.id).run();
        return jsonResponse({
          error: "Telegram не отправил подарок. Списанные Stars возвращены на игровой баланс."
        }, 400);
      }

      const user = await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id = ?").bind(tgUser.id).first();
      return jsonResponse({ ok: true, newStars: user?.stars_balance || 0, spentStars: cost });
    }

    if (env.ASSETS) {
      let assetResponse = await env.ASSETS.fetch(request);

      // Некоторые варианты публикации Workers Assets не подставляют index.html
      // автоматически для корневого URL. В таком случае явно запрашиваем файл.
      if (request.method === "GET" && url.pathname === "/" && !assetResponse.ok) {
        const indexUrl = new URL(request.url);
        indexUrl.pathname = "/index.html";
        assetResponse = await env.ASSETS.fetch(new Request(indexUrl.toString(), request));
      }

      // Главный HTML не должен оставаться в кеше Telegram WebView/браузера.
      if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        headers.set("CDN-Cache-Control", "no-store");
        headers.set("Cloudflare-CDN-Cache-Control", "no-store");
        headers.set("Pragma", "no-cache");
        headers.set("Expires", "0");
        headers.set("X-PreGame-Build", "startup-root-fallback-2027-01-02");
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers
        });
      }
      return assetResponse;
    }

    return new Response("Not Found", { status: 404 });
  }
};
