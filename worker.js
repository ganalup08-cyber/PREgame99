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
          const car = CARS_CATALOG.find((c) => c.id === payload.carId);

          if (car && user) {
            const exists = await env.DB.prepare("SELECT charge_id FROM star_payments WHERE charge_id = ?")
              .bind(payment.telegram_payment_charge_id)
              .first();

            if (!exists) {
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
          return jsonResponse({ ok: true });
        }

        if (msg.text && msg.text.startsWith("/start")) {
          const parts = msg.text.split(" ");
          const refParam = parts[1] && parts[1].startsWith("ref_") ? parseInt(parts[1].replace("ref_", ""), 10) : null;
          const existing = await env.DB.prepare("SELECT user_id FROM users WHERE user_id = ?").bind(user.id).first();

          if (!existing) {
            const validRef = refParam && refParam !== user.id ? refParam : null;
            await env.DB.batch([
              env.DB.prepare("INSERT INTO users (user_id, username, first_name, referrer_id) VALUES (?, ?, ?, ?)")
                .bind(user.id, user.username || "", user.first_name || "Гонщик", validRef),
              env.DB.prepare("INSERT OR IGNORE INTO user_cars (user_id, car_id) VALUES (?, 'priora')").bind(user.id)
            ]);

            if (validRef) {
              await env.DB.prepare("UPDATE users SET referrals_count = referrals_count + 1, coins = coins + 500 WHERE user_id = ?")
                .bind(validRef)
                .run();
            }
          }

          const webAppUrl = `${url.origin}/`;
          await tgApi(env.BOT_TOKEN, "sendMessage", {
            chat_id: user.id,
            text: `🏎 <b>Добро пожаловать в PRE×app×game!</b>\n\nГоняй в ночном трафике, делай опасные обгоны на скорости, открывай реальные тачки и забирай призы в топе недели!\n\n👇 Жми кнопку ниже, чтобы открыть гараж и выехать на трассу:`,
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [[{ text: "🎮 Запустить игру", web_app: { url: webAppUrl } }]]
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
          env.DB.prepare("INSERT INTO users (user_id, username, first_name, referrer_id) VALUES (?, ?, ?, ?)")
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
        user: { ...user, is_subscribed: subStatus.allSubscribed ? 1 : 0 },
        ownedCars,
        carsCatalog: CARS_CATALOG,
        subscription: subStatus,
        casinoUrl: CASINO_BOT_URL,
        refLink: "https://t.me" + botUsername + "?start=ref_" + tgUser.id
      });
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
            description: `Открытие авто ${car.name} (${car.class}, множитель x${car.multiplier}) в PRE×app×game`,
            payload: JSON.stringify({ userId: tgUser.id, carId: car.id }),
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

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Frontend assets not bound", { status: 404 });
  }
};
