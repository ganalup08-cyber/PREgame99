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
  if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, "_blank");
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
  c.roundRect(-ww / 2, -wh / 2, ww, wh, 1.5);
  c.fill();
  c.restore();
}

function drawRealCar(c, x, y, w, h, color, carId, angle, opts = {}) {
  const { isPlayer = false, wheelAngle = 0, braking = false, showLights = false } = opts;
  c.save();
  c.translate(x, y);
  c.rotate(angle || 0);

  c.fillStyle = "rgba(0, 0, 0, 0.5)";
  c.beginPath();
  c.roundRect(-w * 0.54, -h * 0.5, w * 1.08, h * 1.03, w * 0.24);
  c.fill();

  if (showLights || isPlayer) {
    const beam = c.createLinearGradient(0, -h * 0.45, 0, -h * 2.6);
    beam.addColorStop(0, "rgba(254, 249, 195, 0.4)");
    beam.addColorStop(1, "rgba(254, 249, 195, 0)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(-w * 0.32, -h * 0.44);
    c.lineTo(-w * 1.2, -h * 2.6);
    c.lineTo(w * 1.2, -h * 2.6);
    c.lineTo(w * 0.32, -h * 0.44);
    c.closePath();
    c.fill();
  }

  const ww = w * 0.17;
  const wh = h * 0.21;
  drawWheel(c, -w * 0.48, -h * 0.28, ww, wh, wheelAngle);
  drawWheel(c, w * 0.48, -h * 0.28, ww, wh, wheelAngle);
  drawWheel(c, -w * 0.48, h * 0.28, ww, wh, 0);
  drawWheel(c, w * 0.48, h * 0.28, ww, wh, 0);

  const sprite = carSprites[carId];
  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    c.drawImage(sprite, -w * 0.54, -h * 0.52, w * 1.08, h * 1.04);
  } else {
    const bodyGrad = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    bodyGrad.addColorStop(0, shadeColor(color, -38));
    bodyGrad.addColorStop(0.35, shadeColor(color, 22));
    bodyGrad.addColorStop(0.5, shadeColor(color, 36));
    bodyGrad.addColorStop(0.7, shadeColor(color, 12));
    bodyGrad.addColorStop(1, shadeColor(color, -42));
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.roundRect(-w * 0.46, -h * 0.49, w * 0.92, h * 0.98, [w * 0.24, w * 0.24, w * 0.16, w * 0.16]);
    c.fill();

    c.fillStyle = shadeColor(color, -15);
    c.fillRect(-w * 0.56, -h * 0.16, w * 0.11, h * 0.05);
    c.fillRect(w * 0.45, -h * 0.16, w * 0.11, h * 0.05);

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

    if (["supra", "gtr35", "gt3rs", "svj"].includes(carId)) {
      c.fillStyle = "#09090b";
      c.fillRect(-w * 0.48, h * 0.41, w * 0.96, h * 0.06);
    }

    c.fillStyle = "#fef9c3";
    c.fillRect(-w * 0.38, -h * 0.47, w * 0.22, h * 0.03);
    c.fillRect(w * 0.16, -h * 0.47, w * 0.22, h * 0.03);
  }

  c.fillStyle = braking ? "#ff1e1e" : "#b91c1c";
  if (braking) {
    c.shadowColor = "#ff1e1e";
    c.shadowBlur = 12;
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

      if (isSelected) btnHtml = `<button class="car-btn active" disabled>✅ Выбрана для заезда</button>`;
      else if (isOwned) btnHtml = `<button class="car-btn select" onclick="handleCarAction('${car.id}', 'select')">Выбрать авто</button>`;
      else if (car.unlockType === "sub") btnHtml = `<button class="car-btn locked" onclick="document.getElementById('sub-gate').classList.remove('hidden')">🔒 За подписку на 2 канала</button>`;
      else if (car.unlockType === "ref") btnHtml = `<button class="car-btn locked" onclick="shareInvite()">🔒 Пригласи 3 друзей (${user.referrals_count || 0}/3)</button>`;
      else if (car.unlockType === "coins") btnHtml = `<button class="car-btn buy-coins" onclick="handleCarAction('${car.id}', 'buy')">Купить за ${car.price.toLocaleString("ru-RU")} 🪙</button>`;
      else if (car.unlockType === "stars") btnHtml = `<button class="car-btn buy-stars" onclick="handleCarAction('${car.id}', 'buy')">Купить за ${car.price} ⭐</button>`;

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
      tg.openInvoice(res.invoiceUrl, async (status) => { if (status === "paid") await initApp(); });
    } else window.open(res.invoiceUrl, "_blank");
    return;
  }
  await initApp();
};

window.shareInvite = function () {
  const text = "🏎 Залетай в ночной трафик и FR-дрифт PRE×app×game!";
  const link = state.refLink || (H + "t.me/PREbibbot");
  const shareUrl = H + "t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(text);
  if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
  else window.open(shareUrl, "_blank");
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

const keys = { left: false, right: false, gas: false, brake: false, handbrake: false, nitro: false };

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

  for (let row = 0; row < 5; row++) {
    const py = 650 + row * 680;
    for (let col = 0; col < 11; col++) {
      if (col === 5) continue;
      const px = 550 + col * 280;
      parkedCars.push({
        x: px,
        y: py,
        w: 22,
        h: 46,
        angle: col % 2 === 0 ? 0 : Math.PI,
        color: colors[(row + col) % colors.length],
        carId: CAR_IDS[(row * 3 + col) % CAR_IDS.length]
      });
    }
  }

  const zones = [
    { x: 1950, y: 1550, r: 90, active: false },
    { x: 2450, y: 2000, r: 90, active: false },
    { x: 1950, y: 2450, r: 90, active: false },
    { x: 1450, y: 2000, r: 90, active: false },
    { x: 1950, y: 1000, r: 90, active: false },
    { x: 1950, y: 3000, r: 90, active: false }
  ];

  race = {
    mode: "drift",
    running: true,
    car,
    mapSize: 4000,
    player: {
      x: 1950,
      y: 2000,
      w: 22,
      h: 46,
      angle: -Math.PI / 2,
      vx: 0,
      vy: 0,
      angularVel: 0,
      wheelAngle: 0,
      slipAngle: 0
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
  const power = 0.22 + ((race.car.speed || 60) / 100) * 0.14;
  const maxSpeed = 9.0 + ((race.car.speed || 60) / 100) * 4.5;

  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  const rx = -fy;
  const ry = fx;

  let forwardSpeed = p.vx * fx + p.vy * fy;
  let lateralSpeed = p.vx * rx + p.vy * ry;

  const steerInput = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const maxWheel = 0.72;
  if (steerInput !== 0) {
    p.wheelAngle += (steerInput * maxWheel - p.wheelAngle) * 0.18;
  } else {
    p.wheelAngle *= 0.84;
  }

  let braking = false;
  if (keys.gas) {
    forwardSpeed += power;
  } else if (keys.brake) {
    if (forwardSpeed > 0.3) {
      forwardSpeed -= 0.36;
      braking = true;
    } else {
      forwardSpeed = Math.max(-3.2, forwardSpeed - 0.14);
      braking = true;
    }
  } else {
    forwardSpeed *= 0.985;
  }

  if (keys.handbrake) {
    braking = true;
    forwardSpeed *= 0.975;
  }

  forwardSpeed = Math.max(-3.2, Math.min(maxSpeed, forwardSpeed));

  const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 3.2);
  const reverseSign = forwardSpeed >= -0.05 ? 1 : -1;
  const targetTurn = p.wheelAngle * 0.068 * speedFactor * reverseSign;

  const driftBoost = (keys.handbrake || (keys.gas && Math.abs(lateralSpeed) > 1.2)) ? 1.32 : 1.0;
  p.angularVel += (targetTurn * driftBoost - p.angularVel) * 0.22;
  p.angle += p.angularVel;

  let grip = 0.91 + handling * 0.03;
  if (keys.handbrake) grip = 0.965;
  else if (keys.gas && Math.abs(p.wheelAngle) > 0.15 && forwardSpeed > 3.5) grip = 0.945;

  lateralSpeed *= grip;

  const newFx = Math.cos(p.angle);
  const newFy = Math.sin(p.angle);
  const newRx = -newFy;
  const newRy = newFx;

  p.vx = newFx * forwardSpeed + newRx * lateralSpeed;
  p.vy = newFy * forwardSpeed + newRy * lateralSpeed;

  p.x += p.vx;
  p.y += p.vy;

  const totalSpeed = Math.hypot(p.vx, p.vy);
  p.slipAngle = totalSpeed > 1.5 ? Math.atan2(lateralSpeed, Math.abs(forwardSpeed) + 0.1) : 0;

  const pad = 160;
  if (p.x < pad) { p.x = pad; p.vx *= -0.35; }
  if (p.x > race.mapSize - pad) { p.x = race.mapSize - pad; p.vx *= -0.35; }
  if (p.y < pad) { p.y = pad; p.vy *= -0.35; }
  if (p.y > race.mapSize - pad) { p.y = race.mapSize - pad; p.vy *= -0.35; }

  for (const pc of race.parkedCars) {
    const dx = p.x - pc.x;
    const dy = p.y - pc.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30) {
      const nx = dx / (dist || 1);
      const ny = dy / (dist || 1);
      p.x += nx * (30 - dist);
      p.y += ny * (30 - dist);
      p.vx *= 0.45;
      p.vy *= 0.45;
      race.combo = 1;
      race.driftBuffer = 0;
      tg?.HapticFeedback?.impactOccurred("medium");
    }
  }

  const slipAbs = Math.abs(p.slipAngle);
  if (slipAbs > 0.22 && totalSpeed > 2.8) {
    race.driftBuffer += slipAbs * totalSpeed * 0.55;
    race.combo = Math.min(15, 1 + Math.floor(race.driftBuffer / 65));
    race.comboTimer = 110;
    race.score += Math.round(slipAbs * totalSpeed * 1.6 * race.combo * race.car.multiplier);

    const rearX = p.x - newFx * 15;
    const rearY = p.y - newFy * 15;
    race.skidMarks.push({ x: rearX - newRx * 8, y: rearY - newRy * 8, alpha: 0.6 });
    race.skidMarks.push({ x: rearX + newRx * 8, y: rearY + newRy * 8, alpha: 0.6 });
    if (race.skidMarks.length > 420) race.skidMarks.splice(0, 2);

    if (Math.random() < 0.75) {
      race.smoke.push({
        x: rearX + (Math.random() - 0.5) * 12,
        y: rearY + (Math.random() - 0.5) * 12,
        r: 4 + Math.random() * 5,
        alpha: 0.45
      });
    }
  }

  if (race.comboTimer > 0) race.comboTimer--;
  else {
    race.combo = 1;
    race.driftBuffer *= 0.94;
  }

  race.zones.forEach((z) => {
    const d = Math.hypot(p.x - z.x, p.y - z.y);
    if (d < z.r && slipAbs > 0.22) {
      if (!z.active) {
        z.active = true;
        race.score += Math.round(400 * race.combo * race.car.multiplier);
        race.coins += Math.round(4 * race.car.multiplier);
        tg?.HapticFeedback?.impactOccurred("light");
      }
    } else if (d > z.r + 50) {
      z.active = false;
    }
  });

  race.distance += totalSpeed * 0.25;

  ctx.fillStyle = "#060911";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2 - p.x, canvas.height / 2 - p.y);

  ctx.fillStyle = "#131b2e";
  ctx.fillRect(120, 120, race.mapSize - 240, race.mapSize - 240);

  ctx.strokeStyle = "rgba(226, 232, 240, 0.2)";
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 5; row++) {
    const py = 650 + row * 680;
    for (let col = 0; col < 11; col++) {
      if (col === 5) continue;
      const px = 550 + col * 280;
      ctx.strokeRect(px - 22, py - 34, 44, 68);
    }
  }

  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 5;
  ctx.strokeRect(120, 120, race.mapSize - 240, race.mapSize - 240);

  race.zones.forEach((z) => {
    ctx.strokeStyle = z.active ? "#4ade80" : "rgba(249, 115, 22, 0.8)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.stroke();
  });

  race.skidMarks.forEach((m) => {
    ctx.fillStyle = `rgba(5, 7, 12, ${m.alpha})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2, 0, Math.PI * 2);
    ctx.fill();
    m.alpha -= 0.001;
  });
  race.skidMarks = race.skidMarks.filter((m) => m.alpha > 0.02);

  race.smoke.forEach((s) => {
    ctx.fillStyle = `rgba(203, 213, 225, ${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    s.r += 0.35;
    s.alpha -= 0.02;
  });
  race.smoke = race.smoke.filter((s) => s.alpha > 0);

  race.parkedCars.forEach((pc) => {
    drawRealCar(ctx, pc.x, pc.y, pc.w, pc.h, pc.color, pc.carId, pc.angle, { showLights: false });
  });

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
