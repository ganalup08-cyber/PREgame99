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
const TRAFFIC_TYPES = ["t_taxi", "t_sedan", "t_sedan", "t_suv", "t_van"];
const carSprites = {};

const audioEngine = {
  ctx: null,
  rpmOsc: null,
  rpmGain: null,
  tireGain: null,
  started: false,
  init() {
    if (this.started) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    this.rpmOsc = this.ctx.createOscillator();
    this.rpmOsc.type = "sawtooth";
    this.rpmOsc.frequency.value = 55;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 260;

    this.rpmGain = this.ctx.createGain();
    this.rpmGain.gain.value = 0.04;

    this.rpmOsc.connect(filter);
    filter.connect(this.rpmGain);
    this.rpmGain.connect(this.ctx.destination);
    this.rpmOsc.start();

    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.value = 1450;
    bandpass.Q.value = 4.5;

    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;

    noise.connect(bandpass);
    bandpass.connect(this.tireGain);
    this.tireGain.connect(this.ctx.destination);
    noise.start();

    this.started = true;
  },
  update(speed, isGas, driftIntensity) {
    if (!this.started || !this.ctx) return;
    if (this.ctx.state === "suspended") this.ctx.resume();

    const now = this.ctx.currentTime;
    const targetFreq = 48 + speed * 14 + (isGas ? 24 : 0) + driftIntensity * 18;
    this.rpmOsc.frequency.setTargetAtTime(Math.min(210, targetFreq), now, 0.06);
    this.rpmGain.gain.setTargetAtTime(isGas ? 0.075 : 0.035, now, 0.08);

    const tireVol = driftIntensity > 0.22 && speed > 1.8 ? Math.min(0.08, driftIntensity * 0.11) : 0;
    this.tireGain.gain.setTargetAtTime(tireVol, now, 0.05);
  },
  stop() {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.rpmGain.gain.setTargetAtTime(0, now, 0.05);
    this.tireGain.gain.setTargetAtTime(0, now, 0.05);
  }
};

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
  const { isPlayer = false, wheelAngle = 0, braking = false, showLights = false, backfire = false } = opts;
  c.save();
  c.translate(x, y);
  c.rotate(angle || 0);

  c.fillStyle = "rgba(0, 0, 0, 0.58)";
  c.beginPath();
  c.ellipse(0, h * 0.02, w * 0.54, h * 0.52, 0, 0, Math.PI * 2);
  c.fill();

  if (showLights || isPlayer) {
    const beam = c.createLinearGradient(0, -h * 0.44, 0, -h * 3.1);
    beam.addColorStop(0, "rgba(255, 252, 225, 0.42)");
    beam.addColorStop(0.45, "rgba(255, 252, 225, 0.12)");
    beam.addColorStop(1, "rgba(255, 252, 225, 0)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(-w * 0.34, -h * 0.44);
    c.lineTo(-w * 1.35, -h * 3.1);
    c.lineTo(w * 1.35, -h * 3.1);
    c.lineTo(w * 0.34, -h * 0.44);
    c.closePath();
    c.fill();
  }

  const ww = w * 0.15;
  const wh = h * 0.2;
  drawWheel(c, -w * 0.48, -h * 0.27, ww, wh, wheelAngle);
  drawWheel(c, w * 0.48, -h * 0.27, ww, wh, wheelAngle);
  drawWheel(c, -w * 0.48, h * 0.27, ww, wh, 0);
  drawWheel(c, w * 0.48, h * 0.27, ww, wh, 0);

  const sprite = carSprites[carId];
  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    c.drawImage(sprite, -w * 0.55, -h * 0.52, w * 1.1, h * 1.04);
    c.restore();
    return;
  }

  if (carId && carId.startsWith("t_")) {
    drawCityTrafficBody(c, w, h, color, carId, braking);
    c.restore();
    return;
  }

  const bodyGrad = c.createLinearGradient(-w * 0.52, 0, w * 0.52, 0);
  bodyGrad.addColorStop(0, shadeColor(color, -55));
  bodyGrad.addColorStop(0.14, shadeColor(color, -10));
  bodyGrad.addColorStop(0.32, shadeColor(color, 26));
  bodyGrad.addColorStop(0.5, shadeColor(color, 40));
  bodyGrad.addColorStop(0.68, shadeColor(color, 26));
  bodyGrad.addColorStop(0.86, shadeColor(color, -10));
  bodyGrad.addColorStop(1, shadeColor(color, -55));
  c.fillStyle = bodyGrad;

  c.beginPath();
  if (carId === "svj" || carId === "gt3rs" || carId === "chiron") {
    c.moveTo(0, -h * 0.52);
    c.bezierCurveTo(w * 0.34, -h * 0.51, w * 0.49, -h * 0.38, w * 0.5, -h * 0.22);
    c.bezierCurveTo(w * 0.45, -h * 0.08, w * 0.45, h * 0.06, w * 0.52, h * 0.22);
    c.bezierCurveTo(w * 0.53, h * 0.38, w * 0.44, h * 0.5, w * 0.28, h * 0.51);
    c.lineTo(-w * 0.28, h * 0.51);
    c.bezierCurveTo(-w * 0.44, h * 0.5, -w * 0.53, h * 0.38, -w * 0.52, h * 0.22);
    c.bezierCurveTo(-w * 0.45, h * 0.06, -w * 0.45, -h * 0.08, -w * 0.5, -h * 0.22);
    c.bezierCurveTo(-w * 0.49, -h * 0.38, -w * 0.34, -h * 0.51, 0, -h * 0.52);
  } else {
    c.moveTo(0, -h * 0.51);
    c.bezierCurveTo(w * 0.32, -h * 0.5, w * 0.48, -h * 0.41, w * 0.49, -h * 0.24);
    c.bezierCurveTo(w * 0.45, -h * 0.1, w * 0.45, h * 0.08, w * 0.49, h * 0.24);
    c.bezierCurveTo(w * 0.48, h * 0.41, w * 0.36, h * 0.5, w * 0.22, h * 0.5);
    c.lineTo(-w * 0.22, h * 0.5);
    c.bezierCurveTo(-w * 0.36, h * 0.5, -w * 0.48, h * 0.41, -w * 0.49, h * 0.24);
    c.bezierCurveTo(-w * 0.45, h * 0.08, -w * 0.45, -h * 0.1, -w * 0.49, -h * 0.24);
    c.bezierCurveTo(-w * 0.48, -h * 0.41, -w * 0.32, -h * 0.5, 0, -h * 0.51);
  }
  c.closePath();
  c.fill();

  c.strokeStyle = "rgba(0, 0, 0, 0.32)";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-w * 0.24, -h * 0.44);
  c.quadraticCurveTo(-w * 0.2, -h * 0.3, -w * 0.26, -h * 0.18);
  c.moveTo(w * 0.24, -h * 0.44);
  c.quadraticCurveTo(w * 0.2, -h * 0.3, w * 0.26, -h * 0.18);
  c.stroke();

  c.fillStyle = shadeColor(color, -20);
  c.beginPath();
  c.ellipse(-w * 0.53, -h * 0.15, w * 0.07, h * 0.022, -0.25, 0, Math.PI * 2);
  c.ellipse(w * 0.53, -h * 0.15, w * 0.07, h * 0.022, 0.25, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = carId === "priora" ? "#04060a" : "#0b1220";
  c.beginPath();
  c.moveTo(-w * 0.32, -h * 0.22);
  c.quadraticCurveTo(0, -h * 0.26, w * 0.32, -h * 0.22);
  c.lineTo(w * 0.35, h * 0.28);
  c.quadraticCurveTo(0, h * 0.33, -w * 0.35, h * 0.28);
  c.closePath();
  c.fill();

  if (carId !== "priora") {
    c.fillStyle = "rgba(30, 41, 59, 0.85)";
    c.beginPath();
    c.ellipse(-w * 0.14, -h * 0.09, w * 0.08, h * 0.055, 0, 0, Math.PI * 2);
    c.ellipse(w * 0.14, -h * 0.09, w * 0.08, h * 0.055, 0, 0, Math.PI * 2);
    c.fill();
  }
  if (["svj", "chiron"].includes(carId)) {
    c.fillStyle = "#111827";
    c.beginPath();
    c.roundRect(-w * 0.24, h * 0.02, w * 0.48, h * 0.28, 6);
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.2)";
    c.lineWidth = 1;
    c.stroke();
  } else {
    c.fillStyle = ["m5f90", "gt3rs"].includes(carId) ? "#18181b" : shadeColor(color, 14);
    c.beginPath();
    c.roundRect(-w * 0.28, -h * 0.04, w * 0.56, h * 0.21, 8);
    c.fill();
  }

  c.fillStyle = "rgba(255, 255, 255, 0.18)";
  c.beginPath();
  c.moveTo(-w * 0.27, -h * 0.21);
  c.lineTo(w * 0.08, -h * 0.22);
  c.lineTo(-w * 0.06, -h * 0.07);
  c.lineTo(-w * 0.29, -h * 0.07);
  c.closePath();
  c.fill();

  if (carId === "priora") {
    c.fillStyle = "#e2e8f0";
    c.fillRect(-w * 0.16, -h * 0.495, w * 0.32, h * 0.015);
  } else if (carId === "m5f90") {
    c.fillStyle = "#09090b";
    c.fillRect(-w * 0.17, -h * 0.5, w * 0.15, h * 0.024);
    c.fillRect(w * 0.02, -h * 0.5, w * 0.15, h * 0.024);
  } else if (carId === "e63s") {
    c.fillStyle = "#09090b";
    c.fillRect(-w * 0.2, -h * 0.5, w * 0.4, h * 0.024);
  } else if (carId === "supra") {
    c.fillStyle = "#09090b";
    c.fillRect(-w * 0.15, -h * 0.35, w * 0.11, h * 0.07);
    c.fillStyle = shadeColor(color, -10);
    c.beginPath();
    c.roundRect(-w * 0.47, h * 0.39, w * 0.94, h * 0.075, 8);
    c.fill();
  } else if (carId === "gtr35") {
    c.fillStyle = "#09090b";
    c.fillRect(-w * 0.21, -h * 0.35, w * 0.08, h * 0.06);
    c.fillRect(w * 0.13, -h * 0.35, w * 0.08, h * 0.06);
    c.fillRect(-w * 0.46, h * 0.41, w * 0.92, h * 0.055);
  } else if (carId === "gt3rs") {
    c.fillStyle = "#18181b";
    c.fillRect(-w * 0.24, -h * 0.44, w * 0.48, h * 0.19);
    c.fillStyle = "#09090b";
    c.fillRect(-w * 0.5, h * 0.41, w * 1.0, h * 0.07);
  } else if (carId === "svj") {
    c.fillStyle = "#09090b";
    c.fillRect(-w * 0.49, h * 0.41, w * 0.98, h * 0.065);
  } else if (carId === "chiron") {
    c.fillStyle = "#09090b";
    c.beginPath();
    c.roundRect(-w * 0.46, -h * 0.02, w * 0.92, h * 0.51, [0, 0, w * 0.24, w * 0.24]);
    c.fill();
    c.strokeStyle = "#38bdf8";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, -h * 0.22);
    c.lineTo(0, h * 0.48);
    c.stroke();
  }

  c.fillStyle = "#ffffff";
  c.beginPath();
  c.ellipse(-w * 0.29, -h * 0.45, w * 0.09, h * 0.022, -0.3, 0, Math.PI * 2);
  c.ellipse(w * 0.29, -h * 0.45, w * 0.09, h * 0.022, 0.3, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = braking ? "#ff1e1e" : "#b91c1c";
  if (braking) {
    c.shadowColor = "#ff1e1e";
    c.shadowBlur = 14;
  }
  if (carId === "gtr35") {
    c.beginPath();
    c.arc(-w * 0.3, h * 0.46, w * 0.06, 0, Math.PI * 2);
    c.arc(-w * 0.16, h * 0.46, w * 0.045, 0, Math.PI * 2);
    c.arc(w * 0.16, h * 0.46, w * 0.045, 0, Math.PI * 2);
    c.arc(w * 0.3, h * 0.46, w * 0.06, 0, Math.PI * 2);
    c.fill();
  } else if (carId === "chiron") {
    c.fillRect(-w * 0.35, h * 0.47, w * 0.7, h * 0.022);
  } else {
    c.beginPath();
    c.ellipse(-w * 0.26, h * 0.46, w * 0.11, h * 0.02, 0.18, 0, Math.PI * 2);
    c.ellipse(w * 0.26, h * 0.46, w * 0.11, h * 0.02, -0.18, 0, Math.PI * 2);
    c.fill();
  }
  c.shadowBlur = 0;

  if (backfire) {
    c.fillStyle = "#38bdf8";
    c.beginPath();
    c.arc(-w * 0.22, h * 0.53, w * 0.075, 0, Math.PI * 2);
    c.arc(w * 0.22, h * 0.53, w * 0.075, 0, Math.PI * 2);
    c.fill();
  }

  c.restore();
}

function drawCityTrafficBody(c, w, h, color, type, braking) {
  const isTaxi = type === "t_taxi";
  const isSuv = type === "t_suv";
  const isVan = type === "t_van";
  const baseCol = isTaxi ? "#facc15" : color;

  const grad = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  grad.addColorStop(0, shadeColor(baseCol, -38));
  grad.addColorStop(0.5, shadeColor(baseCol, 22));
  grad.addColorStop(1, shadeColor(baseCol, -38));
  c.fillStyle = grad;

  c.beginPath();
  c.moveTo(0, -h * 0.5);
  c.bezierCurveTo(w * 0.36, -h * 0.49, w * 0.47, -h * 0.38, w * 0.47, -h * 0.2);
  c.lineTo(w * 0.47, h * 0.32);
  c.bezierCurveTo(w * 0.46, h * 0.46, w * 0.34, h * 0.5, 0, h * 0.5);
  c.bezierCurveTo(-w * 0.34, h * 0.5, -w * 0.46, h * 0.46, -w * 0.47, h * 0.32);
  c.lineTo(-w * 0.47, -h * 0.2);
  c.bezierCurveTo(-w * 0.47, -h * 0.38, -w * 0.36, -h * 0.49, 0, -h * 0.5);
  c.closePath();
  c.fill();

  c.fillStyle = shadeColor(baseCol, -18);
  c.beginPath();
  c.ellipse(-w * 0.52, -h * 0.16, w * 0.06, h * 0.02, 0, 0, Math.PI * 2);
  c.ellipse(w * 0.52, -h * 0.16, w * 0.06, h * 0.02, 0, 0, Math.PI * 2);
  c.fill();

  if (isVan) {
    c.fillStyle = "#0f172a";
    c.beginPath();
    c.roundRect(-w * 0.36, -h * 0.38, w * 0.72, h * 0.17, 6);
    c.fill();
    c.strokeStyle = "rgba(0,0,0,0.28)";
    c.lineWidth = 1.2;
    c.strokeRect(-w * 0.36, -h * 0.15, w * 0.72, h * 0.56);
  } else {
    c.fillStyle = "#0f172a";
    c.beginPath();
    c.roundRect(-w * 0.34, -h * 0.22, w * 0.68, isSuv ? h * 0.62 : h * 0.54, 10);
    c.fill();

    c.fillStyle = shadeColor(baseCol, 10);
    c.beginPath();
    c.roundRect(-w * 0.28, -h * 0.04, w * 0.56, isSuv ? h * 0.34 : h * 0.2, 6);
    c.fill();

    if (isTaxi) {
      c.fillStyle = "#09090b";
      c.fillRect(-w * 0.17, h * 0.02, w * 0.34, h * 0.055);
      c.fillStyle = "#f97316";
      c.fillRect(-w * 0.13, h * 0.03, w * 0.26, h * 0.035);
    }
  }

  c.fillStyle = "#fef9c3";
  c.beginPath();
  c.ellipse(-w * 0.28, -h * 0.45, w * 0.08, h * 0.02, -0.2, 0, Math.PI * 2);
  c.ellipse(w * 0.28, -h * 0.45, w * 0.08, h * 0.02, 0.2, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = braking ? "#ff1e1e" : "#991b1b";
  c.beginPath();
  c.ellipse(-w * 0.26, h * 0.46, w * 0.09, h * 0.02, 0.15, 0, Math.PI * 2);
  c.ellipse(w * 0.26, h * 0.46, w * 0.09, h * 0.02, -0.15, 0, Math.PI * 2);
  c.fill();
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
  audioEngine.stop();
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

function resolveTrafficPush(t) {
  const dx = t.x - race.player.x;
  const dy = t.y - race.player.y;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  const hitW = (t.w + race.player.w) * 0.44;
  const hitH = (t.h + race.player.h) * 0.44;

  if (absDx >= hitW || absDy >= hitH) return false;

  const overlapRatioX = (hitW - absDx) / hitW;
  if (overlapRatioX > 0.58 && absDy > hitH * 0.45 && absDx < race.laneW * 0.32) {
    return true;
  }

  const side = dx >= 0 ? 1 : -1;
  const pushPower = 4.2 + race.speed * 0.25;
  race.player.x -= side * pushPower * 0.3;
  race.player.tilt = -side * 0.22;
  t.vx = side * pushPower * 1.8;
  t.x += t.vx;

  if (!t.pushed) {
    t.pushed = true;
    race.score += Math.round(45 * race.combo * race.car.multiplier);
    race.nitro = Math.min(100, race.nitro + 10);
    tg?.HapticFeedback?.impactOccurred("medium");
  }

  return false;
}

function updateTraffic() {
  audioEngine.init();

  const progress = Math.min(1, race.distance / 12000);
  const targetSpeed = race.baseSpeed + progress * 11.5;

  if (keys.nitro && race.nitro > 0) {
    race.speed = targetSpeed * 1.45;
    race.nitro = Math.max(0, race.nitro - 0.7);
  } else {
    race.speed += (targetSpeed - race.speed) * 0.06;
    race.nitro = Math.min(100, race.nitro + 0.16);
  }

  const isNitroActive = keys.nitro && race.nitro > 0;
  const steerSlip = Math.min(0.45, Math.abs(race.player.tilt) * 1.1);
  audioEngine.update(race.speed * 0.65, isNitroActive || race.speed > 5, steerSlip);

  const targetX = race.roadX + race.laneW * (race.player.lane + 0.5);
  const steerSpeed = 0.15 + (race.car.handling / 100) * 0.13;
  race.player.x += (targetX - race.player.x) * steerSpeed;
  race.player.tilt *= 0.82;

  ctx.fillStyle = "#050811";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(race.roadX, 0, race.roadW, canvas.height);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(race.roadX - 4, 0, 4, canvas.height);
  ctx.fillRect(race.roadX + race.roadW, 0, 4, canvas.height);

  race.roadOffset = (race.roadOffset + race.speed * 1.55) % 55;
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
  const spawnThreshold = Math.max(105, 175 - progress * 68);
  if (race.spawnTimer > spawnThreshold) {
    race.spawnTimer = 0;
    const lane = Math.floor(Math.random() * race.lanes);
    const colors = ["#64748b", "#94a3b8", "#e2e8f0", "#475569", "#f87171", "#60a5fa"];
    const flowSpeed = 2.0 + progress * 6.5 + Math.random() * 1.6;

    race.traffic.push({
      x: race.roadX + race.laneW * (lane + 0.5),
      y: -110,
      w: race.laneW * 0.54,
      h: 82,
      speed: flowSpeed,
      color: colors[Math.floor(Math.random() * colors.length)],
      carId: TRAFFIC_TYPES[Math.floor(Math.random() * TRAFFIC_TYPES.length)],
      vx: 0,
      pushed: false,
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
    t.x += t.vx || 0;
    t.vx *= 0.9;
    t.x = Math.max(race.roadX + t.w * 0.5, Math.min(race.roadX + race.roadW - t.w * 0.5, t.x));

    drawRealCar(ctx, t.x, t.y, t.w, t.h, t.color, t.carId, (t.vx || 0) * 0.04, { showLights: true });

    if (resolveTrafficPush(t)) {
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
  const lights = [];
  const colors = ["#94a3b8", "#e2e8f0", "#f87171", "#60a5fa", "#fbbf24", "#a78bfa"];

  for (let row = 0; row < 5; row++) {
    const py = 650 + row * 680;
    lights.push({ x: 1950, y: py - 150 });
    lights.push({ x: 1100, y: py - 150 });
    lights.push({ x: 2800, y: py - 150 });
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
        carId: TRAFFIC_TYPES[(row * 3 + col) % TRAFFIC_TYPES.length]
      });
    }
  }

  const zones = [
    { x: 1950, y: 1550, r: 95, active: false },
    { x: 2450, y: 2000, r: 95, active: false },
    { x: 1950, y: 2450, r: 95, active: false },
    { x: 1450, y: 2000, r: 95, active: false },
    { x: 1950, y: 1000, r: 95, active: false },
    { x: 1950, y: 3000, r: 95, active: false }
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
      slipAngle: 0,
      wasGas: false,
      backfireTimer: 0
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
    lights,
    zones
  };
}

function updateDrift() {
  audioEngine.init();
  const p = race.player;
  const handling = (race.car.handling || 60) / 100;

  const enginePower = 0.095 + ((race.car.speed || 60) / 100) * 0.045;
  const maxSpeed = 5.6 + ((race.car.speed || 60) / 100) * 2.4;

  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);

  const steerInput = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const maxWheel = 0.68;
  if (steerInput !== 0) {
    p.wheelAngle += (steerInput * maxWheel - p.wheelAngle) * 0.13;
  } else {
    p.wheelAngle *= 0.88;
  }

  if (p.wasGas && !keys.gas && Math.hypot(p.vx, p.vy) > 2.6) {
    p.backfireTimer = 6;
  }
  p.wasGas = keys.gas;
  if (p.backfireTimer > 0) p.backfireTimer--;

  let braking = false;
  const forwardVel = p.vx * fx + p.vy * fy;

  if (keys.gas) {
    p.vx += fx * enginePower;
    p.vy += fy * enginePower;
  } else if (keys.brake) {
    braking = true;
    if (forwardVel > 0.25) {
      p.vx *= 0.93;
      p.vy *= 0.93;
    } else if (forwardVel > -2.0) {
      p.vx -= fx * 0.07;
      p.vy -= fy * 0.07;
    }
  }

  if (keys.handbrake) {
    braking = true;
    p.vx *= 0.975;
    p.vy *= 0.975;
  }

  p.vx *= 0.991;
  p.vy *= 0.991;

  const speed = Math.hypot(p.vx, p.vy);
  if (speed > maxSpeed) {
    p.vx *= maxSpeed / speed;
    p.vy *= maxSpeed / speed;
  }

  const speedRatio = Math.min(1, speed / 2.6);
  const revSign = forwardVel >= -0.05 ? 1 : -1;
  const baseTurn = p.wheelAngle * 0.042 * speedRatio * revSign;

  const driftInitiate = keys.handbrake || (keys.gas && Math.abs(p.wheelAngle) > 0.18 && speed > 2.0);
  const turnFactor = driftInitiate ? 1.32 : 0.94;

  p.angularVel += (baseTurn * turnFactor - p.angularVel) * 0.11;
  p.angularVel = Math.max(-0.048, Math.min(0.048, p.angularVel));
  p.angle += p.angularVel;

  const newFx = Math.cos(p.angle);
  const newFy = Math.sin(p.angle);
  const newRx = -newFy;
  const newRy = newFx;

  const latVel = p.vx * newRx + p.vy * newRy;
  const isSlidingNow = Math.abs(latVel) > 0.85;

  let sideGrip = 0.055 + handling * 0.015;
  if (keys.handbrake && speed > 1.5) {
    sideGrip = 0.012;
  } else if (keys.gas && (Math.abs(p.wheelAngle) > 0.12 || isSlidingNow) && speed > 1.8) {
    sideGrip = 0.018;
  } else if (isSlidingNow) {
    sideGrip = 0.028;
  }

  p.vx -= newRx * latVel * sideGrip;
  p.vy -= newRy * latVel * sideGrip;

  p.x += p.vx;
  p.y += p.vy;

  const totalSpeed = Math.hypot(p.vx, p.vy);
  const fwdNow = p.vx * newFx + p.vy * newFy;
  const latNow = p.vx * newRx + p.vy * newRy;
  p.slipAngle = totalSpeed > 1.2 ? Math.atan2(latNow, Math.abs(fwdNow) + 0.25) : 0;

  const slipAbs = Math.abs(p.slipAngle);
  audioEngine.update(totalSpeed, keys.gas, slipAbs);
  const pad = 160;
  if (p.x < pad) { p.x = pad; p.vx *= -0.35; }
  if (p.x > race.mapSize - pad) { p.x = race.mapSize - pad; p.vx *= -0.35; }
  if (p.y < pad) { p.y = pad; p.vy *= -0.35; }
  if (p.y > race.mapSize - pad) { p.y = race.mapSize - pad; p.vy *= -0.35; }

  for (const pc of race.parkedCars) {
    const dx = p.x - pc.x;
    const dy = p.y - pc.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 29) {
      const nx = dx / (dist || 1);
      const ny = dy / (dist || 1);
      p.x += nx * (29 - dist);
      p.y += ny * (29 - dist);
      p.vx *= 0.45;
      p.vy *= 0.45;
      race.combo = 1;
      race.driftBuffer = 0;
      tg?.HapticFeedback?.impactOccurred("medium");
    }
  }

  if (slipAbs > 0.24 && totalSpeed > 1.8) {
    race.driftBuffer += slipAbs * totalSpeed * 0.65;
    race.combo = Math.min(15, 1 + Math.floor(race.driftBuffer / 60));
    race.comboTimer = 120;
    race.score += Math.round(slipAbs * totalSpeed * 1.8 * race.combo * race.car.multiplier);

    const rearX = p.x - newFx * 15;
    const rearY = p.y - newFy * 15;
    race.skidMarks.push({ x: rearX - newRx * 8, y: rearY - newRy * 8, alpha: 0.65 });
    race.skidMarks.push({ x: rearX + newRx * 8, y: rearY + newRy * 8, alpha: 0.65 });
    if (race.skidMarks.length > 500) race.skidMarks.splice(0, 2);

    if (Math.random() < 0.8) {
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
    race.driftBuffer *= 0.95;
  }

  race.zones.forEach((z) => {
    const d = Math.hypot(p.x - z.x, p.y - z.y);
    if (d < z.r && slipAbs > 0.24) {
      if (!z.active) {
        z.active = true;
        race.score += Math.round(450 * race.combo * race.car.multiplier);
        race.coins += Math.round(4 * race.car.multiplier);
        tg?.HapticFeedback?.impactOccurred("light");
      }
    } else if (d > z.r + 50) {
      z.active = false;
    }
  });

  race.distance += totalSpeed * 0.25;

  ctx.fillStyle = "#05070c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2 - p.x, canvas.height / 2 - p.y);

  ctx.fillStyle = "#111622";
  ctx.fillRect(120, 120, race.mapSize - 240, race.mapSize - 240);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
  ctx.lineWidth = 1;
  for (let gx = 200; gx < race.mapSize - 200; gx += 160) {
    ctx.beginPath();
    ctx.moveTo(gx, 120);
    ctx.lineTo(gx, race.mapSize - 120);
    ctx.stroke();
  }

  for (let row = 0; row < 5; row++) {
    const py = 650 + row * 680;
    for (let col = 0; col < 11; col++) {
      if (col === 5) continue;
      const px = 550 + col * 280;
      ctx.strokeStyle = "rgba(248, 250, 252, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 22, py - 34, 44, 68);
      ctx.fillStyle = "#eab308";
      ctx.fillRect(px - 14, py + 28, 28, 3);
    }
  }

  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 5;
  ctx.strokeRect(120, 120, race.mapSize - 240, race.mapSize - 240);

  race.zones.forEach((z) => {
    ctx.strokeStyle = z.active ? "#4ade80" : "rgba(249, 115, 22, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.stroke();
  });

  race.skidMarks.forEach((m) => {
    ctx.fillStyle = `rgba(3, 5, 9, ${m.alpha})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2, 0, Math.PI * 2);
    ctx.fill();
    m.alpha -= 0.0008;
  });
  race.skidMarks = race.skidMarks.filter((m) => m.alpha > 0.02);

  race.smoke.forEach((s) => {
    ctx.fillStyle = `rgba(203, 213, 225, ${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    s.r += 0.35;
    s.alpha -= 0.018;
  });
  race.smoke = race.smoke.filter((s) => s.alpha > 0);

  race.parkedCars.forEach((pc) => {
    drawRealCar(ctx, pc.x, pc.y, pc.w, pc.h, pc.color, pc.carId, pc.angle, { showLights: false });
  });

  drawRealCar(ctx, p.x, p.y, p.w, p.h, race.car.color, race.car.id, p.angle + Math.PI / 2, {
    isPlayer: true,
    wheelAngle: p.wheelAngle,
    braking,
    showLights: true,
    backfire: p.backfireTimer > 0
  });

  race.lights.forEach((l) => {
    const glow = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, 170);
    glow.addColorStop(0, "rgba(254, 240, 138, 0.16)");
    glow.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(l.x, l.y, 170, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.arc(l.x, l.y, 4, 0, Math.PI * 2);
    ctx.fill();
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
  audioEngine.stop();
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
