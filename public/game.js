const H = "https:" + "//";
let tg = window.Telegram?.WebApp || null;

let state = {
  user: null,
  ownedCars: [],
  carsCatalog: [],
  subscription: { allSubscribed: false, channels: [] },
  casinoUrl: H + "t.me/Lar_O4kabot",
  refLink: "",
  raceResult: { score: 0, coins: 0, distance: 0, risked: false },
  selectedMode: "traffic"
};

const CAR_IDS = ["priora", "m5f90", "e63s", "supra", "gtr35", "gt3rs", "svj", "chiron"];
const carSprites = {};

function preloadCarSprites() {
  CAR_IDS.forEach((id) => {
    const img = new Image();
    img.src = "/cars/" + id + ".png";
    img.onload = () => {
      carSprites[id] = img;
      if (state.carsCatalog.length > 0) renderGarage();
    };
  });
}
preloadCarSprites();

async function api(path, body = null) {
  tg = window.Telegram?.WebApp || tg;
  const opts = body
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: tg?.initData || "", ...body })
      }
    : { method: "GET" };
  const res = await fetch(path, opts);
  return res.json();
}

async function initApp() {
  tg = window.Telegram?.WebApp || tg;
  if (tg) {
    tg.ready();
    tg.expand();
  }
  const startParam = tg?.initDataUnsafe?.start_param || "";
  const refId = startParam.startsWith("ref_") ? startParam.replace("ref_", "") : null;

  const data = await api("/api/init", { refId });
  if (data.error) {
    document.getElementById("user-name").textContent = "Открой в Telegram";
    return;
  }

  state = { ...state, ...data };
  renderUI();
  loadLeaderboard();
}

function renderUI() {
  const { user, carsCatalog, subscription } = state;
  if (!user) return;

  document.getElementById("user-name").textContent = user.first_name || "Гонщик";
  document.getElementById("user-coins").textContent = user.coins.toLocaleString("ru-RU");
  document.getElementById("ref-count").textContent = user.referrals_count || 0;

  const activeCar = carsCatalog.find((c) => c.id === user.selected_car) || carsCatalog[0];
  if (activeCar) {
    document.getElementById("hub-car-name").textContent = activeCar.name;
    document.getElementById("hub-car-mult").textContent = "x" + activeCar.multiplier;
  }

  const subGate = document.getElementById("sub-gate");
  if (!subscription.allSubscribed) {
    subGate.classList.remove("hidden");
    const list = document.getElementById("channels-list");
    list.innerHTML = subscription.channels
      .map(
        (ch) => `
        <div class="ch-item" style="cursor:pointer" onclick="openChannel('${ch.url}')">
          <span>${ch.title}</span>
          <span>${ch.subscribed ? "✅ Подписан" : "➕ Подписаться"}</span>
        </div>`
      )
      .join("");
  } else {
    subGate.classList.add("hidden");
  }

  renderGarage();
}

window.openChannel = function (url) {
  if (tg && tg.openTelegramLink) {
    tg.openTelegramLink(url);
  } else {
    window.open(url, "_blank");
  }
};
function shadeColor(hex, percent) {
  const clean = (hex || "#38bdf8").replace("#", "");
  const num = parseInt(clean, 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.max(0, Math.min(255, (num >> 16) + amt));
  const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt));
  const B = Math.max(0, Math.min(255, (num & 0x0000ff) + amt));
  return "#" + ((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1);
}

function drawWheel(c, wx, wy, ww, wh, steerAngle) {
  c.save();
  c.translate(wx, wy);
  if (steerAngle) c.rotate(steerAngle);
  c.fillStyle = "#09090b";
  c.beginPath();
  c.roundRect(-ww / 2, -wh / 2, ww, wh, 2);
  c.fill();
  c.strokeStyle = "#52525b";
  c.lineWidth = 1;
  c.strokeRect(-ww / 2 + 1, -wh / 2 + 1, ww - 2, wh - 2);
  c.restore();
}

function drawRealCar(c, x, y, w, h, color, carId, angle, opts = {}) {
  const { isPlayer = false, wheelAngle = 0, braking = false, showLights = false } = opts;
  c.save();
  c.translate(x, y);
  c.rotate(angle || 0);

  // Реалистичная тень под днищем
  c.fillStyle = "rgba(0, 0, 0, 0.52)";
  c.beginPath();
  c.roundRect(-w * 0.54, -h * 0.51, w * 1.08, h * 1.04, w * 0.25);
  c.fill();

  // Дальний свет фар
  if (showLights || isPlayer) {
    const beam = c.createLinearGradient(0, -h * 0.45, 0, -h * 2.4);
    beam.addColorStop(0, "rgba(254, 249, 195, 0.42)");
    beam.addColorStop(1, "rgba(254, 249, 195, 0)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(-w * 0.32, -h * 0.44);
    c.lineTo(-w * 1.15, -h * 2.4);
    c.lineTo(w * 1.15, -h * 2.4);
    c.lineTo(w * 0.32, -h * 0.44);
    c.closePath();
    c.fill();
  }

  // Поворачивающиеся передние и задние колёса
  const ww = w * 0.16;
  const wh = h * 0.21;
  drawWheel(c, -w * 0.48, -h * 0.28, ww, wh, wheelAngle);
  drawWheel(c, w * 0.48, -h * 0.28, ww, wh, wheelAngle);
  drawWheel(c, -w * 0.48, h * 0.28, ww, wh, 0);
  drawWheel(c, w * 0.48, h * 0.28, ww, wh, 0);

  // Если загружен реальный PNG-спрайт вид сверху — рисуем 1 в 1
  const sprite = carSprites[carId];
  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    c.drawImage(sprite, -w * 0.54, -h * 0.52, w * 1.08, h * 1.04);
  } else {
    // Детализированный металлик-кузов (резерв, пока не добавлены PNG)
    const bodyGrad = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    bodyGrad.addColorStop(0, shadeColor(color, -38));
    bodyGrad.addColorStop(0.3, shadeColor(color, 18));
    bodyGrad.addColorStop(0.5, shadeColor(color, 34));
    bodyGrad.addColorStop(0.7, shadeColor(color, 12));
    bodyGrad.addColorStop(1, shadeColor(color, -42));
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.roundRect(-w * 0.46, -h * 0.49, w * 0.92, h * 0.98, [w * 0.24, w * 0.24, w * 0.16, w * 0.16]);
    c.fill();

    // Зеркала заднего вида
    c.fillStyle = shadeColor(color, -15);
    c.fillRect(-w * 0.56, -h * 0.16, w * 0.11, h * 0.05);
    c.fillRect(w * 0.45, -h * 0.16, w * 0.11, h * 0.05);

    // Лобовое и заднее стёкла с бликом
    const glass = c.createLinearGradient(-w * 0.3, -h * 0.25, w * 0.3, h * 0.15);
    glass.addColorStop(0, "#020617");
    glass.addColorStop(0.5, "#1e293b");
    glass.addColorStop(1, "#020617");
    c.fillStyle = glass;
    c.beginPath();
    c.moveTo(-w * 0.36, -h * 0.22);
    c.lineTo(w * 0.36, -h * 0.22);
    c.lineTo(w * 0.31, -h * 0.03);
    c.lineTo(-w * 0.31, -h * 0.03);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(-w * 0.31, h * 0.14);
    c.lineTo(w * 0.31, h * 0.14);
    c.lineTo(w * 0.35, h * 0.31);
    c.lineTo(-w * 0.35, h * 0.31);
    c.closePath();
    c.fill();

    // Антикрыло для спорткаров
    if (["supra", "gtr35", "gt3rs", "svj"].includes(carId)) {
      c.fillStyle = "#09090b";
      c.fillRect(-w * 0.48, h * 0.41, w * 0.96, h * 0.06);
    }

    // Передние LED-фары
    c.fillStyle = "#fef9c3";
    c.fillRect(-w * 0.38, -h * 0.47, w * 0.22, h * 0.03);
    c.fillRect(w * 0.16, -h * 0.47, w * 0.22, h * 0.03);
  }

  // Яркие стоп-сигналы при нажатии на педаль тормоза / ручника
  c.fillStyle = braking ? "#ff1e1e" : "#b91c1c";
  if (braking) {
    c.shadowColor = "#ff1e1e";
    c.shadowBlur = 14;
  }
  c.fillRect(-w * 0.38, h * 0.46, w * 0.24, h * 0.035);
  c.fillRect(w * 0.14, h * 0.46, w * 0.24, h * 0.035);
  c.shadowBlur = 0;

  c.restore();
}
function renderGarage() {
  const container = document.getElementById("cars-list");
  const { user, ownedCars, carsCatalog } = state;
  if (!container) return;

  container.innerHTML = carsCatalog
    .map((car) => {
      const isOwned = ownedCars.includes(car.id);
      const isSelected = user.selected_car === car.id;
      let btnHtml = "";

      if (isSelected) {
        btnHtml = `<button class="car-btn active" disabled>✅ Выбрана для заезда</button>`;
      } else if (isOwned) {
        btnHtml = `<button class="car-btn select" onclick="handleCarAction('${car.id}', 'select')">Выбрать авто</button>`;
      } else if (car.unlockType === "sub") {
        btnHtml = `<button class="car-btn locked" onclick="document.getElementById('sub-gate').classList.remove('hidden')">🔒 За подписку на 2 канала</button>`;
      } else if (car.unlockType === "ref") {
        btnHtml = `<button class="car-btn locked" onclick="shareInvite()">🔒 Пригласи 3 друзей (${user.referrals_count || 0}/3)</button>`;
      } else if (car.unlockType === "coins") {
        btnHtml = `<button class="car-btn buy-coins" onclick="handleCarAction('${car.id}', 'buy')">Купить за ${car.price.toLocaleString("ru-RU")} 🪙</button>`;
      } else if (car.unlockType === "stars") {
        btnHtml = `<button class="car-btn buy-stars" onclick="handleCarAction('${car.id}', 'buy')">Купить за ${car.price} ⭐</button>`;
      }

      return `
        <div class="car-card ${isSelected ? "selected" : ""}">
          <div class="car-top">
            <span class="car-title" style="color:${car.color}">${car.name}</span>
            <span class="car-class">${car.class}</span>
          </div>
          <div class="car-preview-box">
            <canvas id="preview-${car.id}" class="car-preview-canvas" width="240" height="130"></canvas>
          </div>
          <div class="car-stats">
            <div>⚡ Скорость<br><b>${car.speed}</b></div>
            <div>🎯 Рулёжка<br><b>${car.handling}</b></div>
            <div>💰 Множитель<br><b>x${car.multiplier}</b></div>
          </div>
          ${btnHtml}
        </div>`;
    })
    .join("");

  carsCatalog.forEach((car) => {
    const pCanvas = document.getElementById("preview-" + car.id);
    if (pCanvas) {
      const pCtx = pCanvas.getContext("2d");
      pCtx.clearRect(0, 0, pCanvas.width, pCanvas.height);
      drawRealCar(pCtx, pCanvas.width / 2, pCanvas.height / 2 + 4, 54, 106, car.color, car.id, -0.45, {
        showLights: true,
        wheelAngle: 0.25
      });
    }
  });
}

window.handleCarAction = async function (carId, action) {
  const res = await api("/api/car/action", { carId, action });
  if (res.error) {
    tg?.showAlert ? tg.showAlert(res.error) : alert(res.error);
    return;
  }

  if (res.invoiceUrl) {
    if (tg?.openInvoice) {
      tg.openInvoice(res.invoiceUrl, async (status) => {
        if (status === "paid") await initApp();
      });
    } else {
      window.open(res.invoiceUrl, "_blank");
    }
    return;
  }

  await initApp();
};

window.shareInvite = function () {
  const text = "🏎 Залетай в ночной трафик и FR-дрифт PRE×app×game! Обгоняй поток и наваливай боком:";
  const link = state.refLink || (H + "t.me/PREbibbot");
  const shareUrl = H + "t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(text);
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, "_blank");
  }
};

async function loadLeaderboard() {
  const res = await api("/api/leaderboard");
  const listEl = document.getElementById("leaderboard-list");
  if (!res.leaderboard || res.leaderboard.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Пока рекордов нет — стань первым на трассе!</div>`;
    return;
  }

  listEl.innerHTML = res.leaderboard
    .map((row, idx) => {
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
      const name = row.first_name || row.username || "Гонщик";
      return `
        <div class="lb-row">
          <div class="lb-left">
            <span class="lb-rank">${medal}</span>
            <div>
              <div class="lb-name">${name}</div>
              <div class="lb-car">${row.car_name || "Lada Priora Black"}</div>
            </div>
          </div>
          <div class="lb-score">${Number(row.score).toLocaleString("ru-RU")}</div>
        </div>`;
    })
    .join("");
}
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((t) => t.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "tab-top") loadLeaderboard();
  });
});

document.getElementById("btn-check-sub").addEventListener("click", async () => {
  const btn = document.getElementById("btn-check-sub");
  btn.textContent = "Проверяю...";
  btn.disabled = true;
  await initApp();
  btn.textContent = "Проверить подписку";
  btn.disabled = false;
  if (!state.subscription.allSubscribed) {
    const bad = state.subscription.channels.filter((c) => !c.subscribed).map((c) => c.username).join(", ");
    const msg = "Не найдена подписка на: " + (bad || "оба канала") + ". Подпишись и нажми снова!";
    tg?.showAlert ? tg.showAlert(msg) : alert(msg);
  }
});

document.getElementById("btn-invite").addEventListener("click", () => window.shareInvite());
document.getElementById("btn-casino-bonus").addEventListener("click", () => openChannel(state.casinoUrl));

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.selectedMode = btn.dataset.mode;
  });
});

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
let gameLoopId = null;
let race = null;

const keys = {
  left: false,
  right: false,
  gas: false,
  brake: false,
  handbrake: false,
  nitro: false
};

function bindHoldControl(id, keyName, onPress) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (e) => {
    e.preventDefault();
    keys[keyName] = true;
    el.classList.add("pressed");
    if (onPress) onPress();
  };
  const up = (e) => {
    if (e) e.preventDefault();
    keys[keyName] = false;
    el.classList.remove("pressed");
  };
  el.addEventListener("touchstart", down, { passive: false });
  el.addEventListener("touchend", up);
  el.addEventListener("touchcancel", up);
  el.addEventListener("mousedown", down);
  el.addEventListener("mouseup", up);
  el.addEventListener("mouseleave", up);
}

bindHoldControl("ctrl-left", "left", () => moveLane(-1));
bindHoldControl("ctrl-right", "right", () => moveLane(1));
bindHoldControl("ctrl-nitro", "nitro");

bindHoldControl("ctrl-steer-left", "left");
bindHoldControl("ctrl-steer-right", "right");
bindHoldControl("ctrl-gas", "gas");
bindHoldControl("ctrl-brake", "brake");
bindHoldControl("ctrl-handbrake", "handbrake");

window.addEventListener("keydown", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") { keys.left = true; moveLane(-1); }
  if (e.code === "ArrowRight" || e.code === "KeyD") { keys.right = true; moveLane(1); }
  if (e.code === "ArrowUp" || e.code === "KeyW") keys.gas = true;
  if (e.code === "ArrowDown" || e.code === "KeyS") keys.brake = true;
  if (e.code === "Space") keys.handbrake = true;
  if (e.code === "ShiftLeft") keys.nitro = true;
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
  if (e.code === "ArrowUp" || e.code === "KeyW") keys.gas = false;
  if (e.code === "ArrowDown" || e.code === "KeyS") keys.brake = false;
  if (e.code === "Space") keys.handbrake = false;
  if (e.code === "ShiftLeft") keys.nitro = false;
});

document.getElementById("btn-start-race").addEventListener("click", startRace);
document.getElementById("btn-exit-race").addEventListener("click", () => {
  if (race) race.running = false;
  document.getElementById("race-screen").classList.add("hidden");
});

function startRace() {
  if (!state.subscription.allSubscribed) {
    document.getElementById("sub-gate").classList.remove("hidden");
    return;
  }

  const car = state.carsCatalog.find((c) => c.id === state.user.selected_car) || state.carsCatalog[0];
  document.getElementById("race-screen").classList.remove("hidden");
  document.getElementById("gameover-modal").classList.add("hidden");

  canvas.width = canvas.offsetWidth;
  canvas.height = canvas.offsetHeight;

  const isDrift = state.selectedMode === "drift";
  document.getElementById("mode-label").textContent = isDrift ? "FR ДРИФТ • ПАРКОВКА" : "ШАШКИ / ТРАФИК";
  document.getElementById("controls-traffic").classList.toggle("hidden", isDrift);
  document.getElementById("controls-drift").classList.toggle("hidden", !isDrift);

  if (isDrift) initDriftRace(car);
  else initTrafficRace(car);

  if (gameLoopId) cancelAnimationFrame(gameLoopId);
  gameLoop();
}

function initTrafficRace(car) {
  const lanes = 4;
  const roadW = Math.min(canvas.width * 0.92, 400);
  const roadX = (canvas.width - roadW) / 2;
  const laneW = roadW / lanes;

  race = {
    mode: "traffic",
    running: true,
    car,
    lanes,
    roadX,
    roadW,
    laneW,
    player: { lane: 1, x: roadX + laneW * 1.5, y: canvas.height - 140, w: laneW * 0.56, h: 86, tilt: 0 },
    baseSpeed: 3.0 + (car.speed / 100) * 3.2,
    speed: 3.2,
    nitro: 100,
    score: 0,
    coins: 0,
    distance: 0,
    combo: 1,
    comboTimer: 0,
    roadOffset: 0,
    traffic: [],
    pickups: [],
    spawnTimer: 0
  };
}

function moveLane(dir) {
  if (!race || !race.running || race.mode !== "traffic") return;
  const next = Math.max(0, Math.min(race.lanes - 1, race.player.lane + dir));
  if (next !== race.player.lane) {
    race.player.lane = next;
    race.player.tilt = dir * 0.28;
    tg?.HapticFeedback?.impactOccurred("light");
  }
}

function updateTraffic() {
  const progress = Math.min(1, race.distance / 8000);
  const targetSpeed = race.baseSpeed + progress * 7.5;
  if (keys.nitro && race.nitro > 0) {
    race.speed = targetSpeed * 1.5;
    race.nitro = Math.max(0, race.nitro - 0.75);
  } else {
    race.speed += (targetSpeed - race.speed) * 0.07;
    race.nitro = Math.min(100, race.nitro + 0.16);
  }

  const targetX = race.roadX + race.laneW * (race.player.lane + 0.5);
  const steerSpeed = 0.14 + (race.car.handling / 100) * 0.12;
  race.player.x += (targetX - race.player.x) * steerSpeed;
  race.player.tilt *= 0.82;

  ctx.fillStyle = "#050811";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(race.roadX, 0, race.roadW, canvas.height);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(race.roadX - 4, 0, 4, canvas.height);
  ctx.fillRect(race.roadX + race.roadW, 0, 4, canvas.height);

  race.roadOffset = (race.roadOffset + race.speed * 1.45) % 55;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([28, 28]);
  ctx.lineDashOffset = -race.roadOffset;
  for (let i = 1; i < race.lanes; i++) {
    const lx = race.roadX + race.laneW * i;
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, canvas.height);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  race.spawnTimer += race.speed;
  if (race.spawnTimer > 170 - progress * 40) {
    race.spawnTimer = 0;
    const lane = Math.floor(Math.random() * race.lanes);
    const colors = ["#64748b", "#94a3b8", "#facc15", "#e2e8f0", "#a78bfa", "#f472b6"];
    race.traffic.push({
      x: race.roadX + race.laneW * (lane + 0.5),
      y: -110,
      w: race.laneW * 0.54,
      h: 82,
      speed: 2.0 + Math.min(4.5, race.distance / 1800) + Math.random() * 1.5,
      color: colors[Math.floor(Math.random() * colors.length)],
      carId: CAR_IDS[Math.floor(Math.random() * CAR_IDS.length)],
      passed: false
    });
    if (Math.random() < 0.5) {
      const coinLane = (lane + 1) % race.lanes;
      race.pickups.push({ x: race.roadX + race.laneW * (coinLane + 0.5), y: -150, r: 13 });
    }
  }

  race.pickups.forEach((p) => {
    p.y += race.speed;
    ctx.fillStyle = "#eab308";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    if (Math.abs(p.x - race.player.x) < 34 && Math.abs(p.y - race.player.y) < 50) {
      p.collected = true;
      race.coins += Math.round(5 * race.car.multiplier);
    }
  });
  race.pickups = race.pickups.filter((p) => !p.collected && p.y < canvas.height + 60);

  for (const t of race.traffic) {
    t.y += race.speed - t.speed;
    drawRealCar(ctx, t.x, t.y, t.w, t.h, t.color, t.carId, 0, { showLights: true });

    if (Math.abs(t.x - race.player.x) < (t.w + race.player.w) * 0.36 && Math.abs(t.y - race.player.y) < (t.h + race.player.h) * 0.42) {
      endRace();
      return;
    }

    if (!t.passed && t.y > race.player.y + 45) {
      t.passed = true;
      race.combo = Math.min(12, race.combo + 1);
      race.comboTimer = 150;
      race.score += Math.round(55 * race.combo * race.car.multiplier);
      race.nitro = Math.min(100, race.nitro + 14);
    }
  }
  race.traffic = race.traffic.filter((t) => t.y < canvas.height + 130);

  drawRealCar(ctx, race.player.x, race.player.y, race.player.w, race.player.h, race.car.color, race.car.id, race.player.tilt, {
    isPlayer: true,
    wheelAngle: race.player.tilt * 0.6,
    showLights: true
  });

  race.distance += race.speed * 0.38;
  race.score += Math.round(race.speed * 0.22 * race.combo * race.car.multiplier);
  if (race.comboTimer > 0) race.comboTimer--;
  else race.combo = 1;

  updateHud();
}
function initDriftRace(car) {
  const parkedCars = [];
  const colors = ["#94a3b8", "#e2e8f0", "#f87171", "#60a5fa", "#fbbf24", "#a78bfa"];

  // Ряды припаркованных авто на большой парковке (масштаб как в FR Legends)
  for (let row = 0; row < 3; row++) {
    const py = 580 + row * 620;
    for (let col = 0; col < 7; col++) {
      if (col === 3) continue; // проезд по центру
      const px = 480 + col * 240;
      parkedCars.push({
        x: px,
        y: py,
        w: 34,
        h: 70,
        angle: col % 2 === 0 ? 0 : Math.PI,
        color: colors[(row + col) % colors.length],
        carId: CAR_IDS[(row * 3 + col) % CAR_IDS.length]
      });
    }
  }

  // Клиппинг-зоны для наваливания боком
  const zones = [
    { x: 1200, y: 890, r: 75, active: false },
    { x: 1650, y: 1200, r: 75, active: false },
    { x: 1200, y: 1510, r: 75, active: false },
    { x: 750, y: 1200, r: 75, active: false }
  ];

  race = {
    mode: "drift",
    running: true,
    car,
    mapSize: 2400,
    player: {
      x: 1200,
      y: 1200,
      w: 34,
      h: 70,
      angle: -Math.PI / 2,
      wheelAngle: 0,
      driftAngle: 0,
      speed: 0,
      wheelBase: 46
    },
    nitro: 100,
    score: 0,
    coins: 0,
    distance: 0,
    combo: 1,
    comboTimer: 0,
    driftBuffer: 0,
    skidMarks: [],
    smoke: [],
    parkedCars,
    zones
  };
}

function updateDrift() {
  const p = race.player;
  const handling = (race.car.handling || 60) / 100;
  const maxSpeed = 8.5 + ((race.car.speed || 60) / 100) * 5.0;
  const maxSteer = 0.62; // угол выворота для перекладок как в FR Legends

  // 1. Выворот передних колёс (стрелки влево/вправо + самовозврат кастора)
  const steerDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (steerDir !== 0) {
    p.wheelAngle += (steerDir * maxSteer - p.wheelAngle) * (0.16 + handling * 0.08);
  } else {
    p.wheelAngle *= 0.82;
  }

  // 2. Педали Газ и Тормоз / Задний ход
  let braking = false;
  if (keys.gas) {
    p.speed += 0.24 + handling * 0.06;
    if (p.speed > maxSpeed) p.speed = maxSpeed;
  } else if (keys.brake) {
    if (p.speed > 0.35) {
      p.speed -= 0.42;
      braking = true;
    } else {
      // Задний ход при зажатом тормозе на месте
      p.speed = Math.max(-3.6, p.speed - 0.16);
      braking = true;
    }
  } else {
    p.speed *= 0.975;
    if (Math.abs(p.speed) < 0.04) p.speed = 0;
  }

  if (keys.handbrake) {
    braking = true;
    p.speed *= 0.965;
  }

  // 3. Кинематика Аккермана + занос (FR Legends)
  if (Math.abs(p.speed) > 0.08) {
    const angularVel = (p.speed / p.wheelBase) * Math.tan(p.wheelAngle);
    p.angle += angularVel;

    const lateralForce = Math.abs(p.speed * p.wheelAngle);
    const initiatingDrift = keys.handbrake || (keys.gas && lateralForce > 1.7);

    if (initiatingDrift && p.speed > 2.2 && Math.abs(p.wheelAngle) > 0.08) {
      const targetSlip = p.wheelAngle * (keys.handbrake ? 1.35 : 0.95);
      p.driftAngle += (targetSlip - p.driftAngle) * 0.14;
      p.angle += p.driftAngle * 0.032;
    } else {
      // Плавный выход из заноса при отпускании газа / контррулении
      p.driftAngle *= 0.88;
    }
  } else {
    p.driftAngle = 0;
  }

  // 4. Вектор движения с учётом угла скольжения
  const moveAngle = p.angle - p.driftAngle * 0.65;
  p.x += Math.cos(moveAngle) * p.speed;
  p.y += Math.sin(moveAngle) * p.speed;

  // Границы большой парковки
  const pad = 140;
  if (p.x < pad) { p.x = pad; p.speed *= -0.3; }
  if (p.x > race.mapSize - pad) { p.x = race.mapSize - pad; p.speed *= -0.3; }
  if (p.y < pad) { p.y = pad; p.speed *= -0.3; }
  if (p.y > race.mapSize - pad) { p.y = race.mapSize - pad; p.speed *= -0.3; }

  // Столкновения с припаркованными авто (мягкий отскок без мгновенного геймовера)
  for (const pc of race.parkedCars) {
    const dx = p.x - pc.x;
    const dy = p.y - pc.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 44) {
      const nx = dx / (dist || 1);
      const ny = dy / (dist || 1);
      p.x += nx * (44 - dist);
      p.y += ny * (44 - dist);
      p.speed *= 0.55;
      race.combo = 1;
      race.driftBuffer = 0;
      tg?.HapticFeedback?.impactOccurred("medium");
    }
  }

  // 5. Начисление очков за угол дрифта и следы шин
  const slipAbs = Math.abs(p.driftAngle);
  if (slipAbs > 0.18 && p.speed > 3.0) {
    race.driftBuffer += slipAbs * p.speed * 0.45;
    race.combo = Math.min(15, 1 + Math.floor(race.driftBuffer / 65));
    race.comboTimer = 110;
    race.score += Math.round(slipAbs * p.speed * 1.4 * race.combo * race.car.multiplier);

    const cosA = Math.cos(p.angle);
    const sinA = Math.sin(p.angle);
    const rx = p.x - cosA * 22;
    const ry = p.y - sinA * 22;
    race.skidMarks.push({ x: rx - sinA * 12, y: ry + cosA * 12, alpha: 0.55 });
    race.skidMarks.push({ x: rx + sinA * 12, y: ry - cosA * 12, alpha: 0.55 });
    if (race.skidMarks.length > 360) race.skidMarks.splice(0, 2);

    if (Math.random() < 0.65) {
      race.smoke.push({
        x: rx + (Math.random() - 0.5) * 18,
        y: ry + (Math.random() - 0.5) * 18,
        r: 6 + Math.random() * 6,
        alpha: 0.45
      });
    }
  }

  if (race.comboTimer > 0) race.comboTimer--;
  else {
    race.combo = 1;
    race.driftBuffer *= 0.94;
  }

  // Клиппинг-зоны
  race.zones.forEach((z) => {
    const d = Math.hypot(p.x - z.x, p.y - z.y);
    if (d < z.r && slipAbs > 0.18) {
      if (!z.active) {
        z.active = true;
        race.score += Math.round(350 * race.combo * race.car.multiplier);
        race.coins += Math.round(3 * race.car.multiplier);
        tg?.HapticFeedback?.impactOccurred("light");
      }
    } else if (d > z.r + 40) {
      z.active = false;
    }
  });

  race.distance += Math.abs(p.speed) * 0.25;

  // === ОТРИСОВКА КАРТЫ ПАРКОВКИ И КАМЕРЫ ===
  ctx.fillStyle = "#060911";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2 - p.x, canvas.height / 2 - p.y);

  // Асфальт парковки
  ctx.fillStyle = "#131b2e";
  ctx.fillRect(100, 100, race.mapSize - 200, race.mapSize - 200);

  // Разметка парковочных мест
  ctx.strokeStyle = "rgba(226, 232, 240, 0.22)";
  ctx.lineWidth = 2;
  for (let row = 0; row < 3; row++) {
    const py = 580 + row * 620;
    for (let col = 0; col < 7; col++) {
      if (col === 3) continue;
      const px = 480 + col * 240;
      ctx.strokeRect(px - 34, py - 52, 68, 104);
    }
  }

  // Внешний бордюр парковки
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 5;
  ctx.strokeRect(100, 100, race.mapSize - 200, race.mapSize - 200);

  // Клиппинг-зоны
  race.zones.forEach((z) => {
    ctx.strokeStyle = z.active ? "#4ade80" : "rgba(249, 115, 22, 0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Следы резины
  race.skidMarks.forEach((m) => {
    ctx.fillStyle = `rgba(5, 7, 12, ${m.alpha})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
    m.alpha -= 0.0012;
  });
  race.skidMarks = race.skidMarks.filter((m) => m.alpha > 0.02);

  // Дым от шин
  race.smoke.forEach((s) => {
    ctx.fillStyle = `rgba(203, 213, 225, ${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    s.r += 0.45;
    s.alpha -= 0.02;
  });
  race.smoke = race.smoke.filter((s) => s.alpha > 0);

  // Припаркованные автомобили
  race.parkedCars.forEach((pc) => {
    drawRealCar(ctx, pc.x, pc.y, pc.w, pc.h, pc.color, pc.carId, pc.angle, { showLights: false });
  });

  // Авто игрока (с выворотом передних колёс и стопами)
  drawRealCar(ctx, p.x, p.y, p.w, p.h, race.car.color, race.car.id, p.angle + Math.PI / 2, {
    isPlayer: true,
    wheelAngle: p.wheelAngle,
    braking,
    showLights: true
  });

  ctx.restore();
  updateHud();
}

function updateHud() {
  document.getElementById("hud-score").textContent = Math.floor(race.score).toLocaleString("ru-RU");
  document.getElementById("hud-combo").textContent = "x" + race.combo;
  document.getElementById("hud-coins").textContent = race.coins;
  document.getElementById("nitro-fill").style.width = race.nitro + "%";
}

function gameLoop() {
  if (!race || !race.running) return;
  if (race.mode === "drift") updateDrift();
  else updateTraffic();
  gameLoopId = requestAnimationFrame(gameLoop);
}

function endRace() {
  race.running = false;
  tg?.HapticFeedback?.notificationOccurred("error");

  const finalScore = Math.floor(race.score);
  const finalCoins = Math.max(10, race.coins + Math.floor(race.distance / 45));
  const finalDist = Math.floor(race.distance);

  state.raceResult = { score: finalScore, coins: finalCoins, distance: finalDist, risked: false };

  document.getElementById("res-score").textContent = finalScore.toLocaleString("ru-RU");
  document.getElementById("res-dist").textContent = finalDist + " м";
  document.getElementById("res-coins").textContent = finalCoins;
  document.getElementById("risk-box").classList.remove("hidden");
  document.getElementById("gameover-modal").classList.remove("hidden");
}

document.getElementById("btn-risk-double").addEventListener("click", () => {
  if (state.raceResult.risked) return;
  state.raceResult.risked = true;
  document.getElementById("risk-box").classList.add("hidden");

  if (Math.random() < 0.5) {
    state.raceResult.coins *= 2;
    tg?.HapticFeedback?.notificationOccurred("success");
  } else {
    state.raceResult.coins = Math.floor(state.raceResult.coins * 0.5);
    tg?.HapticFeedback?.notificationOccurred("warning");
  }
  document.getElementById("res-coins").textContent = state.raceResult.coins;
});

document.getElementById("btn-claim-race").addEventListener("click", async () => {
  const { score, coins, distance } = state.raceResult;
  document.getElementById("gameover-modal").classList.add("hidden");
  document.getElementById("race-screen").classList.add("hidden");

  await api("/api/race/finish", { score, coinsEarned: coins, distance });
  await initApp();
});

initApp();
