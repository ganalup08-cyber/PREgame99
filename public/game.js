const H = "https:" + "//";
let tg = window.Telegram?.WebApp || null;

let state = {
  user: null,
  ownedCars: [],
  carsCatalog: [],
  subscription: { allSubscribed: false, channels: [] },
  casinoUrl: H + "t.me/Lar_O4kabot",
  refLink: "",
  raceResult: { score: 0, coins: 0, distance: 0, risked: false }
};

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
  const { user, ownedCars, carsCatalog, subscription } = state;
  if (!user) return;

  document.getElementById("user-name").textContent = user.first_name || "Гонщик";
  document.getElementById("user-coins").textContent = user.coins.toLocaleString("ru-RU");
  document.getElementById("ref-count").textContent = user.referrals_count || 0;

  const activeCar = carsCatalog.find((c) => c.id === user.selected_car) || carsCatalog[0];
  if (activeCar) {
    document.getElementById("hub-car-name").textContent = activeCar.name;
    document.getElementById("hub-car-mult").textContent = "x" + activeCar.multiplier;
  }

  // Экран обязательной подписки на 2 канала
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

// === ДЕТАЛИЗИРОВАННАЯ ОТРИСОВКА РЕАЛЬНЫХ АВТО ===
function drawDetailedCar(c, x, y, w, h, color, carId, tilt, isPlayer) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt || 0);

  if (isPlayer) {
    const beam = c.createLinearGradient(0, -h * 0.45, 0, -h * 2.3);
    beam.addColorStop(0, "rgba(254, 249, 195, 0.34)");
    beam.addColorStop(1, "rgba(254, 249, 195, 0)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(-w * 0.36, -h * 0.45);
    c.lineTo(-w * 0.95, -h * 2.3);
    c.lineTo(w * 0.95, -h * 2.3);
    c.lineTo(w * 0.36, -h * 0.45);
    c.closePath();
    c.fill();

    c.shadowColor = color;
    c.shadowBlur = 16;
  }

  c.fillStyle = "rgba(0, 0, 0, 0.55)";
  c.beginPath();
  c.roundRect(-w * 0.52, -h * 0.48, w * 1.04, h * 0.98, w * 0.25);
  c.fill();
  c.shadowBlur = 0;

  c.fillStyle = "#090d16";
  const wheelW = w * 0.14;
  const wheelH = h * 0.21;
  c.fillRect(-w * 0.53, -h * 0.34, wheelW, wheelH);
  c.fillRect(w * 0.39, -h * 0.34, wheelW, wheelH);
  c.fillRect(-w * 0.53, h * 0.14, wheelW, wheelH);
  c.fillRect(w * 0.39, h * 0.14, wheelW, wheelH);

  c.fillStyle = color;
  c.beginPath();
  c.ellipse(-w * 0.53, -h * 0.13, w * 0.08, h * 0.03, -0.3, 0, Math.PI * 2);
  c.ellipse(w * 0.53, -h * 0.13, w * 0.08, h * 0.03, 0.3, 0, Math.PI * 2);
  c.fill();

  const bodyGrad = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  bodyGrad.addColorStop(0, shadeColor(color, -35));
  bodyGrad.addColorStop(0.35, color);
  bodyGrad.addColorStop(0.5, shadeColor(color, 25));
  bodyGrad.addColorStop(0.65, color);
  bodyGrad.addColorStop(1, shadeColor(color, -35));
  c.fillStyle = bodyGrad;

  const isHyper = ["gt3rs", "svj", "chiron"].includes(carId);

  c.beginPath();
  if (isHyper) {
    c.moveTo(0, -h * 0.51);
    c.quadraticCurveTo(w * 0.46, -h * 0.45, w * 0.49, -h * 0.15);
    c.lineTo(w * 0.51, h * 0.35);
    c.quadraticCurveTo(w * 0.45, h * 0.5, 0, h * 0.5);
    c.quadraticCurveTo(-w * 0.45, h * 0.5, -w * 0.51, h * 0.35);
    c.lineTo(-w * 0.49, -h * 0.15);
    c.quadraticCurveTo(-w * 0.46, -h * 0.45, 0, -h * 0.51);
  } else {
    c.roundRect(-w * 0.47, -h * 0.5, w * 0.94, h, [w * 0.26, w * 0.26, w * 0.18, w * 0.18]);
  }
  c.fill();

  c.strokeStyle = "rgba(0, 0, 0, 0.35)";
  c.lineWidth = 1.3;
  c.beginPath();
  c.moveTo(-w * 0.24, -h * 0.42);
  c.lineTo(-w * 0.18, -h * 0.18);
  c.moveTo(w * 0.24, -h * 0.42);
  c.lineTo(w * 0.18, -h * 0.18);
  c.stroke();

  if (carId === "chiron") {
    c.strokeStyle = "rgba(255,255,255,0.45)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -h * 0.48);
    c.lineTo(0, h * 0.48);
    c.stroke();
  }

  const glassGrad = c.createLinearGradient(0, -h * 0.25, 0, h * 0.25);
  glassGrad.addColorStop(0, "#090d16");
  glassGrad.addColorStop(0.5, "#1e293b");
  glassGrad.addColorStop(1, "#090d16");
  c.fillStyle = glassGrad;

  c.beginPath();
  c.moveTo(-w * 0.36, -h * 0.22);
  c.lineTo(w * 0.36, -h * 0.22);
  c.lineTo(w * 0.31, -h * 0.04);
  c.lineTo(-w * 0.31, -h * 0.04);
  c.closePath();
  c.fill();

  if (isHyper) {
    c.fillStyle = "#0f172a";
    c.fillRect(-w * 0.24, h * 0.04, w * 0.48, h * 0.28);
    c.strokeStyle = "rgba(255,255,255,0.18)";
    c.strokeRect(-w * 0.24, h * 0.04, w * 0.48, h * 0.28);
  } else {
    c.beginPath();
    c.moveTo(-w * 0.3, h * 0.16);
    c.lineTo(w * 0.3, h * 0.16);
    c.lineTo(w * 0.35, h * 0.31);
    c.lineTo(-w * 0.35, h * 0.31);
    c.closePath();
    c.fill();
  }

  if (["supra", "gtr35", "gt3rs", "svj"].includes(carId)) {
    c.fillStyle = "#090d16";
    c.fillRect(-w * 0.48, h * 0.41, w * 0.96, h * 0.06);
    c.fillStyle = color;
    c.fillRect(-w * 0.5, h * 0.4, w * 0.05, h * 0.08);
    c.fillRect(w * 0.45, h * 0.4, w * 0.05, h * 0.08);
  }

  c.fillStyle = isPlayer ? "#fef9c3" : "#e2e8f0";
  c.beginPath();
  c.ellipse(-w * 0.31, -h * 0.45, w * 0.11, h * 0.028, -0.25, 0, Math.PI * 2);
  c.ellipse(w * 0.31, -h * 0.45, w * 0.11, h * 0.028, 0.25, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = "#ef4444";
  c.shadowColor = "#ef4444";
  c.shadowBlur = 8;
  c.fillRect(-w * 0.38, h * 0.46, w * 0.26, h * 0.03);
  c.fillRect(w * 0.12, h * 0.46, w * 0.26, h * 0.03);
  c.shadowBlur = 0;

  c.restore();
}

function shadeColor(hex, percent) {
  const num = parseInt(hex.replace("#", ""), 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.max(0, Math.min(255, (num >> 16) + amt));
  const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt));
  const B = Math.max(0, Math.min(255, (num & 0x0000ff) + amt));
  return "#" + ((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1);
}

function renderGarage() {
  const container = document.getElementById("cars-list");
  const { user, ownedCars, carsCatalog } = state;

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
            <canvas id="preview-${car.id}" class="car-preview-canvas" width="220" height="130"></canvas>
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
      drawDetailedCar(pCtx, pCanvas.width / 2, pCanvas.height / 2 + 4, 52, 98, car.color, car.id, -0.35, false);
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
        if (status === "paid") {
          await initApp();
        }
      });
    } else {
      window.open(res.invoiceUrl, "_blank");
    }
    return;
  }

  await initApp();
};

window.shareInvite = function () {
  const text = "🏎 Залетай в ночной трафик PRE×app×game! Обгоняй поток, открывай тачки и забирай призы в топе недели:";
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
              <div class="lb-car">${row.car_name || "Lada Priora"}</div>
            </div>
          </div>
          <div class="lb-score">${Number(row.score).toLocaleString("ru-RU")}</div>
        </div>`;
    })
    .join("");
}

// Навигация между вкладками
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
document.getElementById("btn-casino-bonus").addEventListener("click", () => {
  const url = H + "t.me/Lar_O4kabot";
  tg?.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, "_blank");
});

// === ДВИЖОК ИГРЫ: НОЧНОЙ ДРИФТ / ТРАФИК ===
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

let gameLoopId = null;
let race = null;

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

  const lanes = 4;
  const roadW = Math.min(canvas.width * 0.92, 380);
  const roadX = (canvas.width - roadW) / 2;
  const laneW = roadW / lanes;

  race = {
    running: true,
    car,
    lanes,
    roadX,
    roadW,
    laneW,
    player: {
      lane: 1,
      x: roadX + laneW * 1.5,
      y: canvas.height - 130,
      w: laneW * 0.56,
      h: 82,
      tilt: 0
    },
        baseSpeed: 3.2 + (car.speed / 100) * 3.5,
    speed: 3.5,
    nitro: 100,
    nitroActive: false,
    score: 0,
    coins: 0,
    distance: 0,
    combo: 1,
    comboTimer: 0,
    roadOffset: 0,
    traffic: [],
    pickups: [],
    sparks: [],
    spawnTimer: 0
  };

  if (gameLoopId) cancelAnimationFrame(gameLoopId);
  gameLoop();
}
function moveLane(dir) {
  if (!race || !race.running) return;
  const nextLane = Math.max(0, Math.min(race.lanes - 1, race.player.lane + dir));
  if (nextLane !== race.player.lane) {
    race.player.lane = nextLane;
    race.player.tilt = dir * 0.28;
    tg?.HapticFeedback?.impactOccurred("light");
  }
}

document.getElementById("btn-start-race").addEventListener("click", startRace);
document.getElementById("ctrl-left").addEventListener("touchstart", (e) => { e.preventDefault(); moveLane(-1); });
document.getElementById("ctrl-left").addEventListener("click", () => moveLane(-1));
document.getElementById("ctrl-right").addEventListener("touchstart", (e) => { e.preventDefault(); moveLane(1); });
document.getElementById("ctrl-right").addEventListener("click", () => moveLane(1));

const nitroBtn = document.getElementById("ctrl-nitro");
nitroBtn.addEventListener("touchstart", (e) => { e.preventDefault(); if (race) race.nitroActive = true; });
nitroBtn.addEventListener("touchend", () => { if (race) race.nitroActive = false; });
nitroBtn.addEventListener("mousedown", () => { if (race) race.nitroActive = true; });
nitroBtn.addEventListener("mouseup", () => { if (race) race.nitroActive = false; });

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a") moveLane(-1);
  if (e.key === "ArrowRight" || e.key === "d") moveLane(1);
  if (e.key === " " && race) race.nitroActive = true;
});
document.addEventListener("keyup", (e) => {
  if (e.key === " " && race) race.nitroActive = false;
});

document.getElementById("btn-exit-race").addEventListener("click", () => {
  if (race) race.running = false;
  document.getElementById("race-screen").classList.add("hidden");
});
function spawnEntities() {
  const lane = Math.floor(Math.random() * race.lanes);
  const colors = ["#64748b", "#94a3b8", "#facc15", "#e2e8f0", "#475569"];
  race.traffic.push({
    lane,
    x: race.roadX + race.laneW * (lane + 0.5),
    y: -100,
    w: race.laneW * 0.55,
    h: 78,
    speed: 2.2 + Math.random() * 2.2,
    color: colors[Math.floor(Math.random() * colors.length)],
    passed: false
  });

  if (Math.random() < 0.55) {
    const coinLane = (lane + 1 + Math.floor(Math.random() * 2)) % race.lanes;
    race.pickups.push({
      x: race.roadX + race.laneW * (coinLane + 0.5),
      y: -140,
      r: 12
    });
  }
}

function drawCar(x, y, w, h, color, tilt, isPlayer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  if (isPlayer) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 8);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(-w * 0.36, -h * 0.22, w * 0.72, h * 0.22);
  ctx.fillRect(-w * 0.34, h * 0.14, w * 0.68, h * 0.15);

  ctx.fillStyle = isPlayer ? "#fef08a" : "#ffffff";
  ctx.fillRect(-w * 0.4, -h / 2, w * 0.2, 5);
  ctx.fillRect(w * 0.2, -h / 2, w * 0.2, 5);

  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-w * 0.4, h / 2 - 4, w * 0.22, 4);
  ctx.fillRect(w * 0.18, h / 2 - 4, w * 0.22, 4);

  ctx.restore();
}

function gameLoop() {
  if (!race || !race.running) return;

  const targetSpeed = race.baseSpeed + Math.min(8, race.distance / 2500);
  if (race.nitroActive && race.nitro > 0) {
    race.speed = targetSpeed * 1.55;
    race.nitro = Math.max(0, race.nitro - 0.8);
  } else {
    race.speed += (targetSpeed - race.speed) * 0.08;
    race.nitro = Math.min(100, race.nitro + 0.18);
  }

  const targetX = race.roadX + race.laneW * (race.player.lane + 0.5);
  const steerSpeed = 0.14 + (race.car.handling / 100) * 0.12;
  race.player.x += (targetX - race.player.x) * steerSpeed;
  race.player.tilt *= 0.85;

  if (Math.abs(targetX - race.player.x) > 4 || race.nitroActive) {
    race.sparks.push({
      x: race.player.x + (Math.random() - 0.5) * 20,
      y: race.player.y + 35,
      alpha: 0.8,
      color: race.nitroActive ? "#38bdf8" : "#94a3b8"
    });
  }

  ctx.fillStyle = "#050811";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(race.roadX, 0, race.roadW, canvas.height);

  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(race.roadX - 4, 0, 4, canvas.height);
  ctx.fillRect(race.roadX + race.roadW, 0, 4, canvas.height);

  race.roadOffset = (race.roadOffset + race.speed * 1.4) % 60;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
  ctx.lineWidth = 2;
  ctx.setLineDash([30, 30]);
  ctx.lineDashOffset = -race.roadOffset;
  for (let i = 1; i < race.lanes; i++) {
    const lx = race.roadX + race.laneW * i;
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, canvas.height);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  race.sparks.forEach((s) => {
    ctx.fillStyle = s.color;
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
    ctx.fill();
    s.y += race.speed * 0.6;
    s.alpha -= 0.04;
  });
  ctx.globalAlpha = 1;
  race.sparks = race.sparks.filter((s) => s.alpha > 0);

  race.spawnTimer += race.speed;
  if (race.spawnTimer > 195) {
    race.spawnTimer = 0;
    spawnEntities();
  }

  race.pickups.forEach((p) => {
    p.y += race.speed;
    ctx.fillStyle = "#eab308";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef08a";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("🪙", p.x, p.y + 4);

    if (Math.abs(p.x - race.player.x) < 32 && Math.abs(p.y - race.player.y) < 48) {
      p.collected = true;
      race.coins += Math.round(5 * race.car.multiplier);
      tg?.HapticFeedback?.impactOccurred("soft");
    }
  });
  race.pickups = race.pickups.filter((p) => !p.collected && p.y < canvas.height + 50);

  for (const t of race.traffic) {
    t.y += race.speed - t.speed;
    drawCar(t.x, t.y, t.w, t.h, t.color, 0, false);

    const dx = Math.abs(t.x - race.player.x);
    const dy = Math.abs(t.y - race.player.y);

    if (dx < (t.w + race.player.w) * 0.42 && dy < (t.h + race.player.h) * 0.44) {
      endRace();
      return;
    }

    if (!t.passed && t.y > race.player.y + 40) {
      t.passed = true;
      if (dx < race.laneW * 1.25) {
        race.combo = Math.min(10, race.combo + 1);
        race.comboTimer = 140;
        race.score += Math.round(50 * race.combo * race.car.multiplier);
        race.nitro = Math.min(100, race.nitro + 12);
      }
    }
  }
  race.traffic = race.traffic.filter((t) => t.y < canvas.height + 120);

  drawCar(race.player.x, race.player.y, race.player.w, race.player.h, race.car.color, race.player.tilt, true);

  race.distance += race.speed * 0.35;
  race.score += Math.round(race.speed * 0.25 * race.combo * race.car.multiplier);

  if (race.comboTimer > 0) {
    race.comboTimer--;
  } else {
    race.combo = 1;
  }

  document.getElementById("hud-score").textContent = Math.floor(race.score).toLocaleString("ru-RU");
  document.getElementById("hud-combo").textContent = "x" + race.combo;
  document.getElementById("hud-coins").textContent = race.coins;
  document.getElementById("nitro-fill").style.width = race.nitro + "%";

  gameLoopId = requestAnimationFrame(gameLoop);
}

function endRace() {
  race.running = false;
  tg?.HapticFeedback?.notificationOccurred("error");

  const finalScore = Math.floor(race.score);
  const finalCoins = Math.max(10, race.coins + Math.floor(race.distance / 50));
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
