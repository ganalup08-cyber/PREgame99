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
  selectedMode: "traffic" // traffic | drift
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

// === УЛУЧШЕННАЯ 3D-ПОДОБНАЯ ОТРИСОВКА РЕАЛЬНЫХ АВТО ===
function shadeColor(hex, percent) {
  const num = parseInt(hex.replace("#", ""), 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.max(0, Math.min(255, (num >> 16) + amt));
  const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt));
  const B = Math.max(0, Math.min(255, (num & 0x0000ff) + amt));
  return "#" + ((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1);
}

function drawDetailedCar(c, x, y, w, h, color, carId, tilt, isPlayer, angle = 0) {
  c.save();
  c.translate(x, y);
  if (angle) c.rotate(angle);
  else c.rotate(tilt || 0);

  // Тень под машиной
  c.fillStyle = "rgba(0,0,0,0.45)";
  c.beginPath();
  c.ellipse(0, h * 0.48, w * 0.55, h * 0.12, 0, 0, Math.PI * 2);
  c.fill();

  if (isPlayer) {
    // Фары-луч
    const beam = c.createLinearGradient(0, -h * 0.45, 0, -h * 2.1);
    beam.addColorStop(0, "rgba(254, 249, 195, 0.38)");
    beam.addColorStop(1, "rgba(254, 249, 195, 0)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(-w * 0.32, -h * 0.42);
    c.lineTo(-w * 0.9, -h * 2.1);
    c.lineTo(w * 0.9, -h * 2.1);
    c.lineTo(w * 0.32, -h * 0.42);
    c.closePath();
    c.fill();
    c.shadowColor = color;
    c.shadowBlur = 18;
  }

  // Колёса (чёрные с дисками)
  const wheelW = w * 0.145;
  const wheelH = h * 0.22;
  c.fillStyle = "#0a0a0f";
  c.fillRect(-w * 0.54, -h * 0.36, wheelW, wheelH);
  c.fillRect(w * 0.395, -h * 0.36, wheelW, wheelH);
  c.fillRect(-w * 0.54, h * 0.12, wheelW, wheelH);
  c.fillRect(w * 0.395, h * 0.12, wheelW, wheelH);

  // Диски
  c.fillStyle = "#c0c0c8";
  c.beginPath();
  c.arc(-w * 0.47, -h * 0.25, w * 0.045, 0, Math.PI * 2);
  c.arc(w * 0.47, -h * 0.25, w * 0.045, 0, Math.PI * 2);
  c.arc(-w * 0.47, h * 0.23, w * 0.045, 0, Math.PI * 2);
  c.arc(w * 0.47, h * 0.23, w * 0.045, 0, Math.PI * 2);
  c.fill();

  // Кузов с градиентом (объём)
  const bodyGrad = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  bodyGrad.addColorStop(0, shadeColor(color, -42));
  bodyGrad.addColorStop(0.22, shadeColor(color, -12));
  bodyGrad.addColorStop(0.5, shadeColor(color, 28));
  bodyGrad.addColorStop(0.78, shadeColor(color, -12));
  bodyGrad.addColorStop(1, shadeColor(color, -42));
  c.fillStyle = bodyGrad;

  const isHyper = ["gt3rs", "svj", "chiron"].includes(carId);
  const isSport = ["m5f90", "e63s", "gtr35", "supra"].includes(carId);

  c.beginPath();
  if (carId === "chiron") {
    // Bugatti — низкий и широкий
    c.moveTo(0, -h * 0.52);
    c.quadraticCurveTo(w * 0.48, -h * 0.48, w * 0.52, -h * 0.12);
    c.lineTo(w * 0.53, h * 0.32);
    c.quadraticCurveTo(w * 0.46, h * 0.52, 0, h * 0.52);
    c.quadraticCurveTo(-w * 0.46, h * 0.52, -w * 0.53, h * 0.32);
    c.lineTo(-w * 0.52, -h * 0.12);
    c.quadraticCurveTo(-w * 0.48, -h * 0.48, 0, -h * 0.52);
  } else if (carId === "svj" || carId === "gt3rs") {
    // Lamborghini / Porsche — агрессивный профиль
    c.moveTo(0, -h * 0.53);
    c.quadraticCurveTo(w * 0.44, -h * 0.46, w * 0.5, -h * 0.18);
    c.lineTo(w * 0.52, h * 0.28);
    c.quadraticCurveTo(w * 0.42, h * 0.52, 0, h * 0.5);
    c.quadraticCurveTo(-w * 0.42, h * 0.52, -w * 0.52, h * 0.28);
    c.lineTo(-w * 0.5, -h * 0.18);
    c.quadraticCurveTo(-w * 0.44, -h * 0.46, 0, -h * 0.53);
  } else if (carId === "gtr35") {
    // GT-R — широкий, мускулистый
    c.roundRect(-w * 0.5, -h * 0.48, w, h * 0.96, [w * 0.18, w * 0.18, w * 0.14, w * 0.14]);
  } else if (carId === "supra") {
    // Supra A80 — классический силуэт
    c.moveTo(-w * 0.42, -h * 0.42);
    c.quadraticCurveTo(0, -h * 0.55, w * 0.42, -h * 0.42);
    c.lineTo(w * 0.5, -h * 0.1);
    c.lineTo(w * 0.48, h * 0.4);
    c.quadraticCurveTo(0, h * 0.52, -w * 0.48, h * 0.4);
    c.lineTo(-w * 0.5, -h * 0.1);
    c.closePath();
  } else if (carId === "m5f90" || carId === "e63s") {
    // BMW / Mercedes седаны
    c.roundRect(-w * 0.48, -h * 0.48, w * 0.96, h * 0.96, [w * 0.22, w * 0.22, w * 0.16, w * 0.16]);
  } else {
    // Priora и остальные
    c.roundRect(-w * 0.47, -h * 0.5, w * 0.94, h, [w * 0.26, w * 0.26, w * 0.18, w * 0.18]);
  }
  c.fill();
  c.shadowBlur = 0;

  // Контуры / разъёмы
  c.strokeStyle = "rgba(0,0,0,0.4)";
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(-w * 0.22, -h * 0.4);
  c.lineTo(-w * 0.16, -h * 0.15);
  c.moveTo(w * 0.22, -h * 0.4);
  c.lineTo(w * 0.16, -h * 0.15);
  c.stroke();

  // Спец-детали
  if (carId === "chiron") {
    c.strokeStyle = "rgba(255,255,255,0.5)";
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(0, -h * 0.5);
    c.lineTo(0, h * 0.48);
    c.stroke();
  }

  if (["supra", "gtr35", "gt3rs", "svj"].includes(carId)) {
    // Спойлер
    c.fillStyle = "#0a0a12";
    c.fillRect(-w * 0.46, h * 0.38, w * 0.92, h * 0.07);
    c.fillStyle = color;
    c.fillRect(-w * 0.5, h * 0.37, w * 0.06, h * 0.09);
    c.fillRect(w * 0.44, h * 0.37, w * 0.06, h * 0.09);
  }

  // Стекло
  const glassGrad = c.createLinearGradient(0, -h * 0.28, 0, h * 0.1);
  glassGrad.addColorStop(0, "#0c1220");
  glassGrad.addColorStop(0.45, "#1e293b");
  glassGrad.addColorStop(1, "#0c1220");
  c.fillStyle = glassGrad;

  c.beginPath();
  c.moveTo(-w * 0.34, -h * 0.24);
  c.lineTo(w * 0.34, -h * 0.24);
  c.lineTo(w * 0.29, -h * 0.02);
  c.lineTo(-w * 0.29, -h * 0.02);
  c.closePath();
  c.fill();

  // Заднее стекло / кабина
  if (isHyper) {
    c.fillStyle = "#0f172a";
    c.fillRect(-w * 0.26, h * 0.02, w * 0.52, h * 0.26);
    c.strokeStyle = "rgba(255,255,255,0.15)";
    c.strokeRect(-w * 0.26, h * 0.02, w * 0.52, h * 0.26);
  } else {
    c.beginPath();
    c.moveTo(-w * 0.28, h * 0.12);
    c.lineTo(w * 0.28, h * 0.12);
    c.lineTo(w * 0.33, h * 0.28);
    c.lineTo(-w * 0.33, h * 0.28);
    c.closePath();
    c.fill();
  }

  // Фары
  c.fillStyle = isPlayer ? "#fef9c3" : "#e2e8f0";
  c.shadowColor = isPlayer ? "#fef9c3" : "#94a3b8";
  c.shadowBlur = isPlayer ? 10 : 4;
  c.beginPath();
  c.ellipse(-w * 0.3, -h * 0.44, w * 0.12, h * 0.03, -0.28, 0, Math.PI * 2);
  c.ellipse(w * 0.3, -h * 0.44, w * 0.12, h * 0.03, 0.28, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;

  // Задние фонари
  c.fillStyle = "#ef4444";
  c.shadowColor = "#ef4444";
  c.shadowBlur = 10;
  c.fillRect(-w * 0.36, h * 0.44, w * 0.24, h * 0.035);
  c.fillRect(w * 0.12, h * 0.44, w * 0.24, h * 0.035);
  c.shadowBlur = 0;

  // Лёгкий блик сверху
  c.fillStyle = "rgba(255,255,255,0.12)";
  c.beginPath();
  c.ellipse(0, -h * 0.28, w * 0.28, h * 0.08, 0, 0, Math.PI * 2);
  c.fill();

  c.restore();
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
            <canvas id="preview-${car.id}" class="car-preview-canvas" width="240" height="140"></canvas>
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

  // Рисуем улучшенные превью (более "фото-подобные" ракурсы)
  carsCatalog.forEach((car) => {
    const pCanvas = document.getElementById("preview-" + car.id);
    if (pCanvas) {
      const pCtx = pCanvas.getContext("2d");
      pCtx.clearRect(0, 0, pCanvas.width, pCanvas.height);
      // Лёгкий фон-отражение
      pCtx.fillStyle = "rgba(255,255,255,0.03)";
      pCtx.fillRect(0, 0, pCanvas.width, pCanvas.height);
      drawDetailedCar(pCtx, pCanvas.width / 2, pCanvas.height / 2 + 8, 58, 105, car.color, car.id, -0.42, false);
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

// Навигация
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

// Выбор режима
document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.selectedMode = btn.dataset.mode;
  });
});

// === ИГРОВОЙ ДВИЖОК ===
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

  const mode = state.selectedMode || "traffic";
  document.getElementById("mode-label").textContent = mode === "drift" ? "ДРИФТ" : "ТРАФИК / ШАШКИ";

  // Показать правильные контролы
  document.getElementById("controls-traffic").classList.toggle("hidden", mode === "drift");
  document.getElementById("controls-drift").classList.toggle("hidden", mode !== "drift");

  if (mode === "drift") {
    initDriftRace(car);
  } else {
    initTrafficRace(car);
  }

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
    player: {
      lane: 1,
      x: roadX + laneW * 1.5,
      y: canvas.height - 140,
      w: laneW * 0.58,
      h: 88,
      tilt: 0,
      vx: 0
    },
    baseSpeed: 3.0 + (car.speed / 100) * 3.2,
    speed: 3.2,
    trafficBaseSpeed: 1.8,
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
    spawnTimer: 0,
    time: 0
  };
}

function initDriftRace(car) {
  race = {
    mode: "drift",
    running: true,
    car,
    player: {
      x: canvas.width / 2,
      y: canvas.height / 2 + 40,
      w: 48,
      h: 90,
      angle: -Math.PI / 2, // смотрит вверх
      vx: 0,
      vy: 0,
      angularVel: 0,
      speed: 0
    },
    nitro: 100,
    nitroActive: false,
    gas: false,
    brake: false,
    steer: 0, // -1 left, 1 right
    score: 0,
    coins: 0,
    distance: 0,
    combo: 1,
    comboTimer: 0,
    driftScore: 0,
    sparks: [],
    smoke: [],
    time: 0,
    // Парковка
    lotW: canvas.width * 0.92,
    lotH: canvas.height * 0.75,
    lotX: canvas.width * 0.04,
    lotY: canvas.height * 0.08
  };
}

// === TRAFFIC CONTROLS ===
function moveLane(dir) {
  if (!race || !race.running || race.mode !== "traffic") return;
  const nextLane = Math.max(0, Math.min(race.lanes - 1, race.player.lane + dir));
  if (nextLane !== race.player.lane) {
    race.player.lane = nextLane;
    race.player.tilt = dir * 0.32;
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

// === DRIFT CONTROLS ===
function setSteer(dir) {
  if (race && race.mode === "drift") race.steer = dir;
}
function setGas(on) {
  if (race && race.mode === "drift") race.gas = on;
}
function setBrake(on) {
  if (race && race.mode === "drift") race.brake = on;
}

const sLeft = document.getElementById("ctrl-steer-left");
const sRight = document.getElementById("ctrl-steer-right");
const gasBtn = document.getElementById("ctrl-gas");
const brakeBtn = document.getElementById("ctrl-brake");
const nitroDrift = document.getElementById("ctrl-nitro-drift");

["touchstart", "mousedown"].forEach(ev => {
  sLeft.addEventListener(ev, (e) => { e.preventDefault(); setSteer(-1); });
  sRight.addEventListener(ev, (e) => { e.preventDefault(); setSteer(1); });
  gasBtn.addEventListener(ev, (e) => { e.preventDefault(); setGas(true); });
  brakeBtn.addEventListener(ev, (e) => { e.preventDefault(); setBrake(true); });
  nitroDrift.addEventListener(ev, (e) => { e.preventDefault(); if (race) race.nitroActive = true; });
});
["touchend", "mouseup", "mouseleave"].forEach(ev => {
  sLeft.addEventListener(ev, () => setSteer(0));
  sRight.addEventListener(ev, () => setSteer(0));
  gasBtn.addEventListener(ev, () => setGas(false));
  brakeBtn.addEventListener(ev, () => setBrake(false));
  nitroDrift.addEventListener(ev, () => { if (race) race.nitroActive = false; });
});

document.addEventListener("keydown", (e) => {
  if (!race) return;
  if (race.mode === "traffic") {
    if (e.key === "ArrowLeft" || e.key === "a") moveLane(-1);
    if (e.key === "ArrowRight" || e.key === "d") moveLane(1);
    if (e.key === " ") race.nitroActive = true;
  } else {
    if (e.key === "ArrowLeft" || e.key === "a") setSteer(-1);
    if (e.key === "ArrowRight" || e.key === "d") setSteer(1);
    if (e.key === "ArrowUp" || e.key === "w") setGas(true);
    if (e.key === "ArrowDown" || e.key === "s") setBrake(true);
    if (e.key === " ") race.nitroActive = true;
  }
});
document.addEventListener("keyup", (e) => {
  if (!race) return;
  if (race.mode === "traffic") {
    if (e.key === " ") race.nitroActive = false;
  } else {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "ArrowRight" || e.key === "d") setSteer(0);
    if (e.key === "ArrowUp" || e.key === "w") setGas(false);
    if (e.key === "ArrowDown" || e.key === "s") setBrake(false);
    if (e.key === " ") race.nitroActive = false;
  }
});

document.getElementById("btn-exit-race").addEventListener("click", () => {
  if (race) race.running = false;
  document.getElementById("race-screen").classList.add("hidden");
});

// === TRAFFIC LOGIC ===
function spawnEntities() {
  const lane = Math.floor(Math.random() * race.lanes);
  const colors = ["#64748b", "#94a3b8", "#facc15", "#e2e8f0", "#475569", "#a78bfa", "#f472b6"];
  // Постепенное ускорение трафика
  const trafficSpeed = race.trafficBaseSpeed + Math.min(4.5, race.distance / 1800) + Math.random() * 1.8;

  race.traffic.push({
    lane,
    x: race.roadX + race.laneW * (lane + 0.5),
    y: -110,
    w: race.laneW * 0.56,
    h: 82,
    speed: trafficSpeed,
    color: colors[Math.floor(Math.random() * colors.length)],
    passed: false,
    vx: 0 // для пуша
  });

  if (Math.random() < 0.5) {
    const coinLane = (lane + 1 + Math.floor(Math.random() * 2)) % race.lanes;
    race.pickups.push({
      x: race.roadX + race.laneW * (coinLane + 0.5),
      y: -150,
      r: 13
    });
  }
}

function resolveTrafficCollision(t) {
  const dx = t.x - race.player.x;
  const dy = t.y - race.player.y;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  const overlapX = (t.w + race.player.w) * 0.42 - absDx;
  const overlapY = (t.h + race.player.h) * 0.44 - absDy;

  if (overlapX <= 0 || overlapY <= 0) return false;

  // Глубина пересечения по X относительно ширины
  const depthRatio = overlapX / ((t.w + race.player.w) * 0.42);

  // Если пересечение сильное и почти по центру (глубина > 0.55) — краш
  if (depthRatio > 0.55 && absDx < race.laneW * 0.35) {
    return true; // game over
  }

  // Иначе — расталкиваем
  const pushForce = 2.8 + race.speed * 0.15;
  const side = dx > 0 ? 1 : -1;

  // Игрок немного отталкивается
  race.player.x -= side * pushForce * 0.35;
  // Трафик улетает в сторону
  t.vx = side * pushForce * 1.6;
  t.x += t.vx;

  // Искры
  for (let i = 0; i < 4; i++) {
    race.sparks.push({
      x: (race.player.x + t.x) / 2 + (Math.random() - 0.5) * 20,
      y: (race.player.y + t.y) / 2,
      alpha: 0.9,
      color: "#fbbf24"
    });
  }

  // Бонус за удачный пуш
  if (!t.pushed) {
    t.pushed = true;
    race.score += Math.round(30 * race.combo * race.car.multiplier);
    race.nitro = Math.min(100, race.nitro + 8);
    tg?.HapticFeedback?.impactOccurred("medium");
  }

  return false;
}

function updateTraffic() {
  race.time++;

  // Постепенное ускорение общей скорости + трафика
  const progress = Math.min(1, race.distance / 8000);
  const targetSpeed = race.baseSpeed + progress * 7.5;
  if (race.nitroActive && race.nitro > 0) {
    race.speed = targetSpeed * 1.55;
    race.nitro = Math.max(0, race.nitro - 0.75);
  } else {
    race.speed += (targetSpeed - race.speed) * 0.07;
    race.nitro = Math.min(100, race.nitro + 0.16);
  }

  // Плавное перестроение
  const targetX = race.roadX + race.laneW * (race.player.lane + 0.5);
  const steerSpeed = 0.13 + (race.car.handling / 100) * 0.13;
  race.player.x += (targetX - race.player.x) * steerSpeed;
  race.player.tilt *= 0.82;

  // Искры от колёс
  if (Math.abs(targetX - race.player.x) > 5 || race.nitroActive) {
    race.sparks.push({
      x: race.player.x + (Math.random() - 0.5) * 22,
      y: race.player.y + 38,
      alpha: 0.75,
      color: race.nitroActive ? "#38bdf8" : "#94a3b8"
    });
  }

  // Фон
  ctx.fillStyle = "#050811";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Дорога
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(race.roadX, 0, race.roadW, canvas.height);

  // Бордюры
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(race.roadX - 5, 0, 5, canvas.height);
  ctx.fillRect(race.roadX + race.roadW, 0, 5, canvas.height);

  // Разметка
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

  // Искры
  race.sparks.forEach((s) => {
    ctx.fillStyle = s.color;
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    s.y += race.speed * 0.55;
    s.alpha -= 0.035;
  });
  ctx.globalAlpha = 1;
  race.sparks = race.sparks.filter((s) => s.alpha > 0);

  // Спавн
  race.spawnTimer += race.speed;
  if (race.spawnTimer > 170 - progress * 40) {
    race.spawnTimer = 0;
    spawnEntities();
  }

  // Монеты
  race.pickups.forEach((p) => {
    p.y += race.speed;
    ctx.fillStyle = "#eab308";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef08a";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("🪙", p.x, p.y + 4);

    if (Math.abs(p.x - race.player.x) < 34 && Math.abs(p.y - race.player.y) < 50) {
      p.collected = true;
      race.coins += Math.round(5 * race.car.multiplier);
      tg?.HapticFeedback?.impactOccurred("soft");
    }
  });
  race.pickups = race.pickups.filter((p) => !p.collected && p.y < canvas.height + 60);

  // Трафик
  for (const t of race.traffic) {
    t.y += race.speed - t.speed;
    t.x += t.vx || 0;
    t.vx *= 0.92; // затухание пуша

    // Ограничиваем по дороге
    t.x = Math.max(race.roadX + t.w * 0.5, Math.min(race.roadX + race.roadW - t.w * 0.5, t.x));

    drawDetailedCar(ctx, t.x, t.y, t.w, t.h, t.color, "priora", 0, false);

    // Коллизия с пушем
    if (resolveTrafficCollision(t)) {
      endRace();
      return;
    }

    if (!t.passed && t.y > race.player.y + 45) {
      t.passed = true;
      if (Math.abs(t.x - race.player.x) < race.laneW * 1.3) {
        race.combo = Math.min(12, race.combo + 1);
        race.comboTimer = 150;
        race.score += Math.round(55 * race.combo * race.car.multiplier);
        race.nitro = Math.min(100, race.nitro + 14);
      }
    }
  }
  race.traffic = race.traffic.filter((t) => t.y < canvas.height + 130 && t.x > -50 && t.x < canvas.width + 50);

  // Игрок
  drawDetailedCar(ctx, race.player.x, race.player.y, race.player.w, race.player.h, race.car.color, race.car.id, race.player.tilt, true);

  race.distance += race.speed * 0.38;
  race.score += Math.round(race.speed * 0.22 * race.combo * race.car.multiplier);

  if (race.comboTimer > 0) race.comboTimer--;
  else race.combo = 1;

  document.getElementById("hud-score").textContent = Math.floor(race.score).toLocaleString("ru-RU");
  document.getElementById("hud-combo").textContent = "x" + race.combo;
  document.getElementById("hud-coins").textContent = race.coins;
  document.getElementById("nitro-fill").style.width = race.nitro + "%";
}

// === DRIFT LOGIC (хорошая физика) ===
function updateDrift() {
  race.time++;
  const p = race.player;
  const handling = race.car.handling / 100;
  const maxSpeed = 7.5 + (race.car.speed / 100) * 5.5;

  // Руление
  const steerForce = 0.045 + handling * 0.04;
  if (race.steer !== 0) {
    p.angularVel += race.steer * steerForce * (0.4 + Math.min(1, Math.abs(p.speed) / 4));
  }
  p.angularVel *= 0.88; // демпфирование
  p.angle += p.angularVel;

  // Ускорение / торможение
  let accel = 0;
  if (race.gas) accel = 0.18 + handling * 0.08;
  if (race.brake) accel = -0.28;

  if (race.nitroActive && race.nitro > 0) {
    accel *= 1.7;
    race.nitro = Math.max(0, race.nitro - 0.9);
  } else {
    race.nitro = Math.min(100, race.nitro + 0.12);
  }

  // Направление движения
  const forwardX = Math.cos(p.angle);
  const forwardY = Math.sin(p.angle);

  // Применяем ускорение в направлении носа
  p.vx += forwardX * accel;
  p.vy += forwardY * accel;

  // Трение и дрифт (боковое скольжение)
  const latX = -forwardY;
  const latY = forwardX;
  const latVel = p.vx * latX + p.vy * latY;
  const longVel = p.vx * forwardX + p.vy * forwardY;

  // Коэффициент сцепления зависит от handling (выше handling — меньше дрифт, но всё равно можно)
  const grip = 0.92 - (1 - handling) * 0.25;
  const driftFactor = 0.78 + handling * 0.15;

  // Боковое трение (меньше = больше дрифт)
  p.vx -= latX * latVel * (1 - grip) * 0.35;
  p.vy -= latY * latVel * (1 - grip) * 0.35;

  // Продольное трение
  p.vx *= 0.985;
  p.vy *= 0.985;

  // Ограничение скорости
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > maxSpeed) {
    p.vx *= maxSpeed / speed;
    p.vy *= maxSpeed / speed;
  }
  p.speed = Math.hypot(p.vx, p.vy);

  // Движение
  p.x += p.vx;
  p.y += p.vy;

  // Границы парковки (отскок)
  const margin = 30;
  if (p.x < race.lotX + margin) { p.x = race.lotX + margin; p.vx *= -0.4; }
  if (p.x > race.lotX + race.lotW - margin) { p.x = race.lotX + race.lotW - margin; p.vx *= -0.4; }
  if (p.y < race.lotY + margin) { p.y = race.lotY + margin; p.vy *= -0.4; }
  if (p.y > race.lotY + race.lotH - margin) { p.y = race.lotY + race.lotH - margin; p.vy *= -0.4; }

  // Дрифт-очки: чем больше боковая скорость при движении — тем выше
  const slip = Math.abs(latVel);
  if (slip > 1.2 && p.speed > 2.5) {
    race.driftScore += slip * 0.8;
    race.combo = Math.min(15, Math.floor(1 + race.driftScore / 40));
    race.comboTimer = 90;
    race.score += Math.round(slip * 1.8 * race.car.multiplier);

    // Дым от шин
    if (Math.random() < 0.4) {
      race.smoke.push({
        x: p.x - forwardX * 25 + (Math.random() - 0.5) * 15,
        y: p.y - forwardY * 25 + (Math.random() - 0.5) * 15,
        alpha: 0.5,
        r: 6 + Math.random() * 8
      });
    }
  }

  if (race.comboTimer > 0) race.comboTimer--;
  else {
    race.combo = 1;
    race.driftScore *= 0.95;
  }

  // Дистанция
  race.distance += p.speed * 0.25;

  // === РИСОВАНИЕ ===
  ctx.fillStyle = "#0a0f1a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Парковка
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(race.lotX, race.lotY, race.lotW, race.lotH);

  // Разметка парковки
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 2;
  const slotW = race.lotW / 6;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(race.lotX + slotW * i, race.lotY + 20);
    ctx.lineTo(race.lotX + slotW * i, race.lotY + race.lotH - 20);
    ctx.stroke();
  }
  // Горизонтальные линии
  for (let j = 1; j < 4; j++) {
    ctx.beginPath();
    ctx.moveTo(race.lotX + 15, race.lotY + (race.lotH / 4) * j);
    ctx.lineTo(race.lotX + race.lotW - 15, race.lotY + (race.lotH / 4) * j);
    ctx.stroke();
  }

  // Рамка
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 3;
  ctx.strokeRect(race.lotX, race.lotY, race.lotW, race.lotH);

  // Дым
  race.smoke.forEach((s) => {
    ctx.fillStyle = `rgba(180,190,200,${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    s.alpha -= 0.025;
    s.r += 0.4;
  });
  race.smoke = race.smoke.filter((s) => s.alpha > 0);

  // Искры
  race.sparks.forEach((s) => {
    ctx.fillStyle = s.color;
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
    ctx.fill();
    s.alpha -= 0.04;
  });
  ctx.globalAlpha = 1;
  race.sparks = race.sparks.filter((s) => s.alpha > 0);

  // Машина (с учётом угла)
  drawDetailedCar(ctx, p.x, p.y, p.w, p.h, race.car.color, race.car.id, 0, true, p.angle + Math.PI / 2);

  // HUD
  document.getElementById("hud-score").textContent = Math.floor(race.score).toLocaleString("ru-RU");
  document.getElementById("hud-combo").textContent = "x" + race.combo;
  document.getElementById("hud-coins").textContent = race.coins;
  document.getElementById("nitro-fill").style.width = race.nitro + "%";
}

function gameLoop() {
  if (!race || !race.running) return;

  if (race.mode === "drift") {
    updateDrift();
  } else {
    updateTraffic();
  }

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
