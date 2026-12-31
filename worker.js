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
async function ensureSchema(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS bot_treasury (
      id INTEGER PRIMARY KEY,
      stars_earned INTEGER DEFAULT 0
    )`),
    db.prepare(`INSERT OR IGNORE INTO bot_treasury (id, stars_earned) VALUES (1, 0)`),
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
  ]);
  try {
    await db.prepare("ALTER TABLE users ADD COLUMN stars_balance INTEGER DEFAULT 0").run();
  } catch (e) {}
    try { await db.prepare("ALTER TABLE mp_rooms ADD COLUMN currency TEXT DEFAULT 'coins'").run(); } catch (e) {}
  try { await db.prepare("ALTER TABLE mp_rooms ADD COLUMN bet INTEGER DEFAULT 0").run(); } catch (e) {}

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

    if (request.method === "OPTIONS") {
      return jsonResponse({ ok: true });
    }

    if (url.pathname === "/webhook" && request.method === "POST") {
      await ensureSchema(env.DB);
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
              const starsAmount = Number(payload.stars) || payment.total_amount;
              await env.DB.batch([
                env.DB.prepare("INSERT INTO star_payments (charge_id, user_id, car_id, amount) VALUES (?, ?, 'topup', ?)")
                  .bind(payment.telegram_payment_charge_id, user.id, starsAmount),
                env.DB.prepare("UPDATE users SET stars_balance = COALESCE(stars_balance, 0) + ? WHERE user_id = ?")
                  .bind(starsAmount, user.id)
              ]);

              await tgApi(env.BOT_TOKEN, "sendMessage", {
                chat_id: user.id,
                text: `⭐ Баланс пополнен на <b>+${starsAmount} Stars</b>! Теперь можно играть в онлайн-гонки и карты на звёзды.`,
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

          let webAppUrl = `${url.origin}/`;
          let btnText = "🎮 Открыть PRE×GAME";
          let inviteMsg = `🏎🃏 <b>Добро пожаловать в портал PRE×GAME!</b>\n\nГоняй в ночном трафике и дрифте, играй в Дурака, 21 и Покер с друзьями бесплатно или на <b>Telegram Stars ⭐</b>!\n\n👇 Жми кнопку ниже, чтобы выбрать игру:`;

          if (roomParam) {
            webAppUrl = `${url.origin}/?room=${encodeURIComponent(roomParam)}`;
            btnText = `🏎 Войти в заезд #${roomParam}`;
            inviteMsg = `🔥 Тебя вызвали на онлайн-заезд в <b>PRE×GAME</b> (Комната <b>#${roomParam}</b>)!\n\n👇 Жми кнопку ниже:`;
          } else if (cardParam) {
            webAppUrl = `${url.origin}/?card=${encodeURIComponent(cardParam)}`;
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
      await ensureSchema(env.DB);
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

    // === ОНЛАЙН ГОНКИ (ЦАРЬ ГОРЫ, ТОЛКУЧКИ, ДРАГ) НА МОНЕТЫ И STARS (10% КОМИССИЯ БОТА) ===
    if (url.pathname.startsWith("/api/rooms")) {
      await ensureSchema(env.DB);
      const now = Math.floor(Date.now() / 1000);
      await env.DB.prepare("DELETE FROM mp_rooms WHERE created_at < ?").bind(now - 1800).run();
      await env.DB.prepare("DELETE FROM mp_players WHERE updated_at < ?").bind(now - 1800).run();

      if (url.pathname === "/api/rooms/list" && request.method === "GET") {
        const rooms = await env.DB.prepare(
          `SELECT r.*, (SELECT COUNT(*) FROM mp_players p WHERE p.room_id = r.id) as player_count
           FROM mp_rooms r WHERE r.status = 'waiting' ORDER BY r.created_at DESC LIMIT 20`
        ).all();
        return jsonResponse({ rooms: rooms.results || [] });
      }

      if (url.pathname === "/api/rooms/create" && request.method === "POST") {
        const { initData, mode, currency, bet } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const cur = currency === "stars" ? "stars" : "coins";
        const safeBet = Math.max(0, Math.min(Math.floor(Number(bet) || 0), 5000));
        const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();

        if (safeBet > 0) {
          const bal = cur === "stars" ? (user.stars_balance || 0) : (user.coins || 0);
          if (bal < safeBet) {
            return jsonResponse({ error: cur === "stars" ? "Недостаточно Stars ⭐. Пополни баланс сверху!" : "Недостаточно монет 🪙" }, 400);
          }
          const col = cur === "stars" ? "stars_balance" : "coins";
          await env.DB.prepare(`UPDATE users SET ${col} = ${col} - ? WHERE user_id = ?`).bind(safeBet, tgUser.id).run();
        }

        const car = CARS_CATALOG.find((c) => c.id === user.selected_car) || CARS_CATALOG[0];
        const roomId = String(Math.floor(1000 + Math.random() * 9000));
        const hostName = tgUser.first_name || tgUser.username || "Гонщик";

        await env.DB.batch([
          env.DB.prepare("INSERT INTO mp_rooms (id, host_id, host_name, mode, currency, bet, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?)")
            .bind(roomId, tgUser.id, hostName, mode || "koth", cur, safeBet, now),
          env.DB.prepare("INSERT INTO mp_players (room_id, user_id, name, car_id, car_color, x, y, angle, score, alive, updated_at) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, 1, ?)")
            .bind(roomId, tgUser.id, hostName, car.id, car.color, now)
        ]);

        return jsonResponse({ ok: true, roomId });
      }

      if (url.pathname === "/api/rooms/join" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Комната не найдена или закрыта" }, 404);

        const existing = await env.DB.prepare("SELECT * FROM mp_players WHERE room_id = ? AND user_id = ?")
          .bind(room.id, tgUser.id)
          .first();

        if (!existing) {
          if (room.status !== "waiting") return jsonResponse({ error: "Матч уже идёт" }, 400);
          const countRow = await env.DB.prepare("SELECT COUNT(*) as cnt FROM mp_players WHERE room_id = ?").bind(room.id).first();
          if ((countRow?.cnt || 0) >= 4) return jsonResponse({ error: "Комната заполнена (макс. 4)" }, 400);

          const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
          if (room.bet > 0) {
            const bal = room.currency === "stars" ? (user.stars_balance || 0) : (user.coins || 0);
            if (bal < room.bet) {
              return jsonResponse({ error: `Для входа нужно ${room.bet} ${room.currency === "stars" ? "⭐" : "🪙"}` }, 400);
            }
            const col = room.currency === "stars" ? "stars_balance" : "coins";
            await env.DB.prepare(`UPDATE users SET ${col} = ${col} - ? WHERE user_id = ?`).bind(room.bet, tgUser.id).run();
          }

          const car = CARS_CATALOG.find((c) => c.id === user.selected_car) || CARS_CATALOG[0];
          const pName = tgUser.first_name || tgUser.username || "Гонщик";
          await env.DB.prepare("INSERT INTO mp_players (room_id, user_id, name, car_id, car_color, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
            .bind(room.id, tgUser.id, pName, car.id, car.color, now)
            .run();
        }

        return jsonResponse({ ok: true, room });
      }

      if (url.pathname === "/api/rooms/start" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        await env.DB.prepare("UPDATE mp_rooms SET status = 'playing', started_at = ? WHERE id = ? AND host_id = ?")
          .bind(now, String(roomId), tgUser.id)
          .run();
        return jsonResponse({ ok: true });
      }

      if (url.pathname === "/api/rooms/sync" && request.method === "POST") {
        const { initData, roomId, x, y, angle, score, alive, finished } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM mp_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Room closed" }, 404);

        await env.DB.prepare(
          "UPDATE mp_players SET x = ?, y = ?, angle = ?, score = ?, alive = ?, updated_at = ? WHERE room_id = ? AND user_id = ?"
        )
          .bind(Number(x) || 0, Number(y) || 0, Number(angle) || 0, Number(score) || 0, alive ? 1 : 0, now, room.id, tgUser.id)
          .run();

        const playersRes = await env.DB.prepare("SELECT * FROM mp_players WHERE room_id = ?").bind(room.id).all();
        const players = playersRes.results || [];

        if (finished && room.status === "playing") {
          const sorted = [...players].sort((a, b) => b.alive - a.alive || b.score - a.score);
          const winner = sorted[0];
          const totalPot = (room.bet || 0) * players.length;

          if (winner) {
            const queries = [
              env.DB.prepare("UPDATE mp_rooms SET status = 'finished', winner_name = ? WHERE id = ?").bind(winner.name, room.id)
            ];
            if (room.currency === "stars" && totalPot > 0) {
              const botFee = Math.floor(totalPot * 0.10);
              const prize = totalPot - botFee;
              queries.push(
                env.DB.prepare("UPDATE bot_treasury SET stars_earned = stars_earned + ? WHERE id = 1").bind(botFee),
                env.DB.prepare("UPDATE users SET stars_balance = COALESCE(stars_balance, 0) + ? WHERE user_id = ?").bind(prize, winner.user_id)
              );
            } else {
              const coinPrize = totalPot + 150;
              queries.push(
                env.DB.prepare("UPDATE users SET coins = coins + ?, best_score = MAX(best_score, ?) WHERE user_id = ?")
                  .bind(coinPrize, Math.floor(winner.score), winner.user_id)
              );
            }
            await env.DB.batch(queries);
            room.status = "finished";
            room.winner_name = winner.name;
          }
        }

        return jsonResponse({ room, players, myId: tgUser.id });
      }
    }

    // === КАРТОЧНЫЙ КЛУБ (ДУРАК, 21, ПОКЕР) С СЕРВЕРНОЙ КОЛОДОЙ И 10% КОМИССИЕЙ БОТА ===
    if (url.pathname.startsWith("/api/cards")) {
      await ensureSchema(env.DB);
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
        const vals = cards.map((c) => c.r).sort((a, b) => b - a);
        const suits = cards.map((c) => c.s);
        const isFlush = suits.every((s) => s === suits[0]);
        const unique = [...new Set(vals)];
        const isStraight = unique.length === 5 && (vals[0] - vals[4] === 4 || (vals[0] === 14 && vals[1] === 5));
        const counts = {};
        vals.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
        const freq = Object.values(counts).sort((a, b) => b - a);
        let rank = 1;
        if (isFlush && isStraight) rank = 9;
        else if (freq[0] === 4) rank = 8;
        else if (freq[0] === 3 && freq[1] === 2) rank = 7;
        else if (isFlush) rank = 6;
        else if (isStraight) rank = 5;
        else if (freq[0] === 3) rank = 4;
        else if (freq[0] === 2 && freq[1] === 2) rank = 3;
        else if (freq[0] === 2) rank = 2;
        return rank * 100000 + vals[0] * 100 + vals[1];
      }

      async function payoutCardWinner(room, winnerUserId, winnerName) {
        const totalPot = (room.bet || 0) * 2;
        const queries = [
          env.DB.prepare("UPDATE card_rooms SET status = 'finished', winner_name = ?, updated_at = ? WHERE id = ?")
            .bind(winnerName, now, room.id)
        ];
        if (room.currency === "stars" && totalPot > 0) {
          const botFee = Math.floor(totalPot * 0.10);
          const prize = totalPot - botFee;
          queries.push(
            env.DB.prepare("UPDATE bot_treasury SET stars_earned = stars_earned + ? WHERE id = 1").bind(botFee),
            env.DB.prepare("UPDATE users SET stars_balance = COALESCE(stars_balance, 0) + ? WHERE user_id = ?").bind(prize, winnerUserId)
          );
        } else {
          queries.push(
            env.DB.prepare("UPDATE users SET coins = coins + ? WHERE user_id = ?").bind(totalPot + 120, winnerUserId)
          );
        }
        await env.DB.batch(queries);
      }

      function sanitizeCardState(st, myId, isFinished) {
        const safePlayers = (st.players || []).map((p) => {
          const isMe = Number(p.id) === Number(myId);
          return {
            id: p.id,
            name: p.name,
            handCount: (p.hand || []).length,
            hand: isMe || isFinished ? p.hand : [],
            stand: !!p.stand,
            score21: isMe || isFinished ? card21Score(p.hand || []) : null
          };
        });
        return {
          gameType: st.gameType,
          turnId: st.turnId,
          attackerId: st.attackerId,
          trump: st.trump,
          deckCount: (st.deck || []).length,
          table: st.table || [],
          community: st.community || [],
          players: safePlayers,
          log: st.log || ""
        };
      }

      if (url.pathname === "/api/cards/list" && request.method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT id, game_type, host_name, currency, bet, status FROM card_rooms WHERE status = 'waiting' ORDER BY created_at DESC LIMIT 20"
        ).all();
        return jsonResponse({ rooms: rows.results || [] });
      }

      if (url.pathname === "/api/cards/create" && request.method === "POST") {
        const { initData, gameType, currency, bet } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const cur = currency === "stars" ? "stars" : "coins";
        const safeBet = Math.max(0, Math.min(Math.floor(Number(bet) || 0), 5000));
        const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();

        if (safeBet > 0) {
          const bal = cur === "stars" ? (user.stars_balance || 0) : (user.coins || 0);
          if (bal < safeBet) return jsonResponse({ error: cur === "stars" ? "Недостаточно Stars ⭐" : "Недостаточно монет 🪙" }, 400);
          const col = cur === "stars" ? "stars_balance" : "coins";
          await env.DB.prepare(`UPDATE users SET ${col} = ${col} - ? WHERE user_id = ?`).bind(safeBet, tgUser.id).run();
        }

        const roomId = String(Math.floor(1000 + Math.random() * 9000));
        const hostName = tgUser.first_name || tgUser.username || "Игрок";
        const gType = ["durak", "21", "poker"].includes(gameType) ? gameType : "durak";
        const initState = { gameType: gType, players: [{ id: tgUser.id, name: hostName, hand: [] }], log: "Ожидание соперника..." };

        await env.DB.prepare(
          "INSERT INTO card_rooms (id, game_type, host_id, host_name, currency, bet, status, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?)"
        )
          .bind(roomId, gType, tgUser.id, hostName, cur, safeBet, JSON.stringify(initState), now, now)
          .run();

        return jsonResponse({ ok: true, roomId });
      }
      if (url.pathname === "/api/cards/join" && request.method === "POST") {
        const { initData, roomId } = await request.json();
        const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
        if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

        const room = await env.DB.prepare("SELECT * FROM card_rooms WHERE id = ?").bind(String(roomId)).first();
        if (!room) return jsonResponse({ error: "Стол не найден или закрыт" }, 404);

        const st = JSON.parse(room.state_json || "{}");
        const alreadyIn = (st.players || []).some((p) => Number(p.id) === Number(tgUser.id));

        if (alreadyIn) {
          return jsonResponse({
            ok: true,
            room: { id: room.id, game_type: room.game_type, currency: room.currency, bet: room.bet, status: room.status, winner_name: room.winner_name },
            state: sanitizeCardState(st, tgUser.id, room.status === "finished"),
            myId: tgUser.id
          });
        }

        if (room.status !== "waiting" || (st.players || []).length >= 2) {
          return jsonResponse({ error: "За столом уже идёт игра" }, 400);
        }

        const user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(tgUser.id).first();
        if (room.bet > 0) {
          const bal = room.currency === "stars" ? (user.stars_balance || 0) : (user.coins || 0);
          if (bal < room.bet) {
            return jsonResponse({ error: `Для входа нужно ${room.bet} ${room.currency === "stars" ? "⭐" : "🪙"}` }, 400);
          }
          const col = room.currency === "stars" ? "stars_balance" : "coins";
          await env.DB.prepare(`UPDATE users SET ${col} = ${col} - ? WHERE user_id = ?`).bind(room.bet, tgUser.id).run();
        }

        const guestName = tgUser.first_name || tgUser.username || "Игрок 2";
        const host = st.players[0];
        const guest = { id: tgUser.id, name: guestName, hand: [] };
        st.players = [host, guest];

        if (room.game_type === "durak") {
          const deck = buildDeck(true);
          host.hand = deck.splice(0, 6);
          guest.hand = deck.splice(0, 6);
          const trumpCard = deck[deck.length - 1];
          st.deck = deck;
          st.trump = trumpCard;
          st.table = [];
          st.attackerId = host.id;
          st.turnId = host.id;
          st.log = `Козырь ${trumpCard.s}. Ходит ${host.name}`;
        } else if (room.game_type === "21") {
          const deck = buildDeck(false);
          host.hand = deck.splice(0, 2);
          guest.hand = deck.splice(0, 2);
          host.stand = false;
          guest.stand = false;
          st.deck = deck;
          st.turnId = host.id;
          st.log = `Карты сданы! Ход игрока ${host.name}`;
        } else if (room.game_type === "poker") {
          const deck = buildDeck(false);
          host.hand = deck.splice(0, 2);
          guest.hand = deck.splice(0, 2);
          host.checked = false;
          guest.checked = false;
          st.deck = deck;
          st.community = deck.splice(0, 3);
          st.stage = "flop";
          st.turnId = host.id;
          st.log = `Флоп на столе! Слово за ${host.name}`;
        }

        await env.DB.prepare("UPDATE card_rooms SET status = 'playing', state_json = ?, updated_at = ? WHERE id = ?")
          .bind(JSON.stringify(st), now, room.id)
          .run();

        return jsonResponse({
          ok: true,
          room: { id: room.id, game_type: room.game_type, currency: room.currency, bet: room.bet, status: "playing", winner_name: "" },
          state: sanitizeCardState(st, tgUser.id, false),
          myId: tgUser.id
        });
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

      if (url.pathname === "/api/cards/action" && request.method === "POST") {
        const { initData, roomId, move, cardIndex } = await request.json();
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
          await payoutCardWinner(room, opp.id, opp.name);
          return jsonResponse({
            ok: true,
            room: { ...room, status: "finished", winner_name: opp.name },
            state: sanitizeCardState(st, tgUser.id, true),
            myId: tgUser.id
          });
        }

        if (Number(st.turnId) !== Number(me.id)) {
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
              await payoutCardWinner(room, opp.id, opp.name);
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
              await payoutCardWinner(room, winner.id, winner.name);
              return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: winner.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
            }
            st.turnId = opp.id;
          }
        }

        // --- ИГРА ПОКЕР ---
        if (room.game_type === "poker") {
          if (move === "check") {
            me.checked = true;
            if (opp.checked) {
              me.checked = false;
              opp.checked = false;
              if (st.stage === "flop") {
                st.community.push(st.deck.shift());
                st.stage = "turn";
                st.turnId = st.players[0].id;
                st.log = "Открыт Тёрн! Ваш ход";
              } else if (st.stage === "turn") {
                st.community.push(st.deck.shift());
                st.stage = "river";
                st.turnId = st.players[0].id;
                st.log = "Открыт Ривер! Финальный круг";
              } else {
                function best5(cards7) {
                  let best = 0;
                  for (let i = 0; i < cards7.length; i++) {
                    for (let j = i + 1; j < cards7.length; j++) {
                      const five = cards7.filter((_, idx) => idx !== i && idx !== j);
                      best = Math.max(best, evalPoker5(five));
                    }
                  }
                  return best;
                }
                const p1Score = best5([...me.hand, ...st.community]);
                const p2Score = best5([...opp.hand, ...st.community]);
                const winner = p1Score >= p2Score ? me : opp;
                st.log = `Шоудаун! Победил ${winner.name}`;
                await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
                await payoutCardWinner(room, winner.id, winner.name);
                return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: winner.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
              }
            } else {
              st.turnId = opp.id;
              st.log = `${me.name} сказал Чек`;
            }
          }
        }
        // --- ИГРА ДУРАК ---
        if (room.game_type === "durak") {
          const trumpSuit = st.trump.s;
          const isAttacker = Number(st.attackerId) === Number(me.id);

          if (move === "play") {
            const idx = Number(cardIndex);
            const card = me.hand[idx];
            if (!card) return jsonResponse({ error: "Неверная карта" }, 400);

            if (isAttacker) {
              if (st.table.length > 0) {
                const tableRanks = new Set();
                st.table.forEach((pair) => {
                  tableRanks.add(pair.attack.r);
                  if (pair.defense) tableRanks.add(pair.defense.r);
                });
                if (!tableRanks.has(card.r)) {
                  return jsonResponse({ error: "Можно подкинуть только карту такого же номинала" }, 400);
                }
              }
              me.hand.splice(idx, 1);
              st.table.push({ attack: card, defense: null });
              st.turnId = opp.id;
              st.log = `${me.name} походил ${card.r}${card.s}`;
            } else {
              const openPair = st.table.find((p) => !p.defense);
              if (!openPair) return jsonResponse({ error: "Нечего бить" }, 400);
              const atk = openPair.attack;
              const beatsSameSuit = card.s === atk.s && card.r > atk.r;
              const beatsTrump = card.s === trumpSuit && atk.s !== trumpSuit;
              if (!beatsSameSuit && !beatsTrump) {
                return jsonResponse({ error: "Эта карта не бьёт карту соперника" }, 400);
              }
              me.hand.splice(idx, 1);
              openPair.defense = card;
              st.turnId = opp.id;
              st.log = `${me.name} отбился ${card.r}${card.s}`;
            }
          } else if (move === "bito" && isAttacker && st.table.length > 0 && st.table.every((p) => p.defense)) {
            st.table = [];
            while (me.hand.length < 6 && st.deck.length > 0) me.hand.push(st.deck.shift());
            while (opp.hand.length < 6 && st.deck.length > 0) opp.hand.push(st.deck.shift());
            st.attackerId = opp.id;
            st.turnId = opp.id;
            st.log = `Бито! Теперь атакует ${opp.name}`;
          } else if (move === "take" && !isAttacker && st.table.length > 0) {
            st.table.forEach((p) => {
              me.hand.push(p.attack);
              if (p.defense) me.hand.push(p.defense);
            });
            st.table = [];
            while (opp.hand.length < 6 && st.deck.length > 0) opp.hand.push(st.deck.shift());
            st.turnId = opp.id;
            st.log = `${me.name} забрал карты. Снова ходит ${opp.name}`;
          }

          if (st.deck.length === 0 && (me.hand.length === 0 || opp.hand.length === 0)) {
            const winner = me.hand.length === 0 ? me : opp;
            st.log = `Победа! ${winner.name} вышел из игры!`;
            await env.DB.prepare("UPDATE card_rooms SET state_json = ? WHERE id = ?").bind(JSON.stringify(st), room.id).run();
            await payoutCardWinner(room, winner.id, winner.name);
            return jsonResponse({ ok: true, room: { ...room, status: "finished", winner_name: winner.name }, state: sanitizeCardState(st, tgUser.id, true), myId: tgUser.id });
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
      await ensureSchema(env.DB);
      const { initData, giftId, starCost } = await request.json();
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (!tgUser) return jsonResponse({ error: "Auth error" }, 401);

      const cost = Math.floor(Number(starCost) || 0);
      if (!giftId || cost < 15) return jsonResponse({ error: "Неверный подарок" }, 400);

      const user = await env.DB.prepare("SELECT stars_balance FROM users WHERE user_id = ?").bind(tgUser.id).first();
      if (!user || (user.stars_balance || 0) < cost) {
        return jsonResponse({ error: "Недостаточно Stars ⭐ для вывода этого подарка" }, 400);
      }

      // 1. Списываем Stars с баланса игрока перед отправкой
      await env.DB.prepare("UPDATE users SET stars_balance = stars_balance - ? WHERE user_id = ?")
        .bind(cost, tgUser.id)
        .run();

      // 2. Отправляем подарок со счёта бота
      const sendRes = await tgApi(env.BOT_TOKEN, "sendGift", {
        user_id: tgUser.id,
        gift_id: String(giftId),
        text: "🎁 Вывод выигрыша из PRE×GAME!"
      });

      if (!sendRes.ok) {
        // Если подарок раскупили или не хватило звёзд на балансе бота — возвращаем баланс игроку
        await env.DB.prepare("UPDATE users SET stars_balance = stars_balance + ? WHERE user_id = ?")
          .bind(cost, tgUser.id)
          .run();
        return jsonResponse({
          error: "Подарок временно недоступен или пополняется резерв бота. Звёзды возвращены на баланс!"
        }, 400);
      }

      return jsonResponse({
        ok: true,
        newStars: (user.stars_balance || 0) - cost
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  }
};
