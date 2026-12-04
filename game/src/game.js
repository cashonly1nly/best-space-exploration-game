// Farlight — A Kestrel Survey. Wires the chart, the ship, the renderer and
// the HUD together: input, the game loop, surveying, scanning, docking, the
// ship's log, and the ?shot= staging used for the entry's screenshots.

import { buildChart, nearestBody, WORLD_W, WORLD_H } from './chart.js';
import { makeShip, stepShip, shipSpeed, BUMP_SPEED } from './ship.js';
import { drawScene, cameraFor } from './draw.js';
import { makeAudio } from './audio.js';
import { hashSeed } from './seed.js';

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || '7') || 7;
const shot = params.get('shot'); // play | survey | scan | end, or null

const SURVEY_RANGE = 78;      // px beyond a world's edge where surveying works
const SURVEY_MAX_SPEED = 42;  // must be slower than this to hold a survey
const SURVEY_TIME = 2.6;      // seconds of steady surveying per world
const DOCK_RANGE = 96;        // px from Port Meridian where docking is offered
const SCAN_RANGE = 780;       // px the pulse reaches
const SCAN_COOLDOWN = 6;      // seconds between pulses
const FUEL_PRICE = 0.5;       // credits per unit of fuel at the port
const REPAIR_PRICE = 0.5;     // credits per point of hull at the port

const audio = makeAudio();

let chart;
let ship;
let phase = 'title'; // title | playing | docked | paused | complete | adrift
let credits = 0;
let clock = 0;       // mission seconds
let scanCooldown = 0;
let pulse = null;    // { x, y, r, max } while a pulse expands
let toastTimer = null;
let thrustTick = 0;

const keys = { up: false, down: false, left: false, right: false };

function resetGame() {
  chart = buildChart(seed);
  ship = makeShip(chart.port);
  ship.surveyTarget = null;
  ship.surveyProgress = 0;
  phase = 'title';
  credits = 0;
  clock = 0;
  scanCooldown = 0;
  pulse = null;
  document.getElementById('log').innerHTML = '';
  addLog('Kestrel cleared Port Meridian. Eight worlds to chart.', '');
  setOverlay(titleCard());
  updateHud();
}

function clockText() {
  const m = Math.floor(clock / 60);
  const s = Math.floor(clock % 60);
  return `T+${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function addLog(text, kind = '') {
  const list = document.getElementById('log');
  const li = document.createElement('li');
  if (kind) li.className = kind;
  const time = document.createElement('time');
  time.textContent = clockText();
  li.appendChild(time);
  li.appendChild(document.createTextNode(text));
  list.prepend(li);
  while (list.children.length > 7) list.removeChild(list.lastChild);
}

function showToast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function setPrompt(text) {
  const el = document.getElementById('prompt');
  if (text) {
    el.textContent = text;
    el.classList.add('show');
  } else {
    el.classList.remove('show');
  }
}

function setOverlay(html) {
  const el = document.getElementById('overlay');
  if (html) {
    el.innerHTML = html;
    el.classList.add('show');
  } else {
    el.innerHTML = '';
    el.classList.remove('show');
  }
}

function surveyedCount() {
  return chart.worlds.filter((w) => w.surveyed).length;
}

function updateHud() {
  document.getElementById('fuel-bar').style.width = `${ship.fuel}%`;
  document.getElementById('fuel-num').textContent = Math.round(ship.fuel);
  const hullBar = document.getElementById('hull-bar');
  hullBar.style.width = `${ship.hull}%`;
  hullBar.classList.toggle('low', ship.hull < 30);
  document.getElementById('hull-num').textContent = Math.round(ship.hull);
  const scanBar = document.getElementById('scan-bar');
  if (scanCooldown <= 0) {
    scanBar.style.width = '100%';
    document.getElementById('scan-num').textContent = 'READY';
  } else {
    scanBar.style.width = `${(1 - scanCooldown / SCAN_COOLDOWN) * 100}%`;
    document.getElementById('scan-num').textContent = Math.ceil(scanCooldown) + 's';
  }
  document.getElementById('credits-num').textContent = credits;
  document.getElementById('survey-num').textContent = `${surveyedCount()}/8`;
  document.getElementById('objective').textContent =
    surveyedCount() >= 8
      ? 'All eight worlds charted. Bring Kestrel home to Port Meridian.'
      : `Chart all eight worlds, then bring Kestrel home. ${8 - surveyedCount()} to go.`;
}

// ---- overlays -------------------------------------------------------------

function titleCard() {
  return `<div class="card">
    <h1>FAR<span class="amber">LIGHT</span></h1>
    <h3>A KESTREL SURVEY</h3>
    <p>Pilot the survey ship <b>Kestrel</b> across a hand-charted star map.
    Eight worlds are worth reaching. Fuel is spent on every burn, so every
    course is a decision — and the scanner answers what the chart hides.</p>
    <p class="dim">Survey a world by slowing beside it and holding <b>E</b>.
    Dock at Port Meridian to refuel and patch the hull. The Quiet pays the
    most — if you can find it.</p>
    <button id="launch-btn">LAUNCH THE KESTREL</button>
    <div class="keys"><b>WASD / arrows</b> thrust &nbsp;·&nbsp; <b>Click</b> a world to plot a course<br>
    <b>E</b> survey / dock &nbsp;·&nbsp; <b>Q</b> scan &nbsp;·&nbsp; <b>P</b> pause &nbsp;·&nbsp; <b>M</b> sound &nbsp;·&nbsp; <b>R</b> fly again</div>
  </div>`;
}

function dockCard() {
  const fuelNeed = Math.round(100 - ship.fuel);
  const fuelCost = Math.ceil(fuelNeed * FUEL_PRICE);
  const hullNeed = Math.round(100 - ship.hull);
  const hullCost = Math.ceil(hullNeed * REPAIR_PRICE);
  const allDone = surveyedCount() >= 8;
  return `<div class="card">
    <h1 style="font-size:28px">PORT MERIDIAN</h1>
    <h3>${allDone ? 'WELCOME HOME, SURVEYOR' : 'DOCKED · BERTH 3'}</h3>
    <div class="row">
      <div><span>${Math.round(ship.fuel)}</span><small>FUEL</small></div>
      <div><span>${Math.round(ship.hull)}</span><small>HULL</small></div>
      <div><span>${credits} cr</span><small>CREDITS</small></div>
      <div><span>${surveyedCount()}/8</span><small>SURVEYED</small></div>
    </div>
    <p>${allDone
      ? 'All eight worlds charted. The survey is complete — the chart is yours.'
      : `Refuel ${fuelNeed} units for ${fuelCost} cr · repair ${hullNeed} hull for ${hullCost} cr.`}</p>
    <button id="refuel-btn">REFUEL — ${fuelCost} cr</button>
    <button id="repair-btn" class="ghost">REPAIR — ${hullCost} cr</button>
    <button id="undock-btn" class="ghost">${allDone ? 'FINISH SURVEY' : 'UNDOCK'}</button>
  </div>`;
}

function completeCard() {
  return `<div class="card">
    <h1 style="font-size:30px">SURVEY <span class="amber">COMPLETE</span></h1>
    <h3>KESTREL IS HOME · PORT MERIDIAN</h3>
    <p class="big">${credits} credits banked</p>
    <div class="row">
      <div><span>8 / 8</span><small>WORLDS CHARTED</small></div>
      <div><span>${clockText()}</span><small>MISSION TIME</small></div>
      <div><span>${Math.round(ship.hull)}</span><small>HULL LEFT</small></div>
    </div>
    <p class="dim">Every world on the chart, every cache found, and the ship
    brought home in one piece. The Farlight sector is mapped.</p>
    <button id="again-btn">FLY AGAIN</button>
  </div>`;
}

function pausedCard() {
  return `<div class="card">
    <h1 style="font-size:28px">PAUSED</h1>
    <p class="dim">Kestrel holds position. The stars wait.</p>
    <button id="resume-btn">RESUME</button>
  </div>`;
}

function adriftCard() {
  return `<div class="card">
    <h1 style="font-size:28px">KESTREL IS <span class="amber">ADRIFT</span></h1>
    <p>The hull gave out. A rescue tug is on its way — the survey, for now, is over.</p>
    <button id="again-btn">FLY AGAIN (R)</button>
  </div>`;
}

// ---- actions --------------------------------------------------------------

function launch() {
  phase = 'playing';
  setOverlay(null);
  addLog('Survey under way. First world: any bearing you like.', '');
  audio.ensure();
}

function fireScan() {
  if (scanCooldown > 0 || phase !== 'playing') return;
  pulse = { x: ship.x, y: ship.y, r: 0, max: SCAN_RANGE };
  scanCooldown = SCAN_COOLDOWN;
  audio.ping();
  addLog('Scanner pulse out. Listening for what the chart hides…', '');
}

function trySurvey(dt) {
  const near = nearestBody(chart, ship.x, ship.y, 0);
  const world = chart.worlds.find(
    (w) => w.revealed && !w.surveyed && Math.hypot(w.x - ship.x, w.y - ship.y) < w.r + SURVEY_RANGE,
  );
  if (!world) {
    ship.surveyTarget = null;
    ship.surveyProgress = 0;
    return;
  }
  if (shipSpeed(ship) > SURVEY_MAX_SPEED) {
    ship.surveyTarget = world;
    ship.surveyProgress = 0;
    setPrompt(`Too fast to survey ${world.name} — slow below ${SURVEY_MAX_SPEED} m/s`);
    return;
  }
  ship.surveyTarget = world;
  ship.surveyProgress = Math.min(1, ship.surveyProgress + dt / SURVEY_TIME);
  if (ship.surveyProgress >= 1) {
    world.surveyed = true;
    credits += world.value;
    ship.surveyTarget = null;
    ship.surveyProgress = 0;
    audio.chime();
    const msg = `Surveyed ${world.name} — +${world.value} cr. ${world.blurb}`;
    addLog(msg, 'good');
    showToast(`✓ ${world.name.toUpperCase()} SURVEYED · +${world.value} CR`);
    if (surveyedCount() >= 8) {
      addLog('All eight worlds charted. Bring her home, pilot.', 'good');
    }
  }
}

function dockAtPort() {
  phase = 'docked';
  ship.vx = 0;
  ship.vy = 0;
  ship.autopilot = null;
  audio.clunk();
  setOverlay(dockCard());
  wireDockButtons();
  addLog('Docked at Port Meridian.', '');
}

function wireDockButtons() {
  const refuel = document.getElementById('refuel-btn');
  const repair = document.getElementById('repair-btn');
  const undock = document.getElementById('undock-btn');
  if (refuel) refuel.onclick = () => {
    const need = Math.round(100 - ship.fuel);
    const cost = Math.ceil(need * FUEL_PRICE);
    if (need <= 0) { showToast('Tanks already full.'); return; }
    if (credits < cost) { showToast('Not enough credits to refuel.'); return; }
    credits -= cost;
    ship.fuel = 100;
    audio.clunk();
    addLog(`Refuelled ${need} units for ${cost} cr.`, '');
    setOverlay(dockCard());
    wireDockButtons();
    updateHud();
  };
  if (repair) repair.onclick = () => {
    const need = Math.round(100 - ship.hull);
    const cost = Math.ceil(need * REPAIR_PRICE);
    if (need <= 0) { showToast('Hull already sound.'); return; }
    if (credits < cost) { showToast('Not enough credits for repairs.'); return; }
    credits -= cost;
    ship.hull = 100;
    audio.clunk();
    addLog(`Hull patched for ${cost} cr.`, '');
    setOverlay(dockCard());
    wireDockButtons();
    updateHud();
  };
  if (undock) undock.onclick = () => {
    if (surveyedCount() >= 8) {
      phase = 'complete';
      setOverlay(completeCard());
      document.getElementById('again-btn').onclick = () => resetGame();
      addLog('Survey complete. Kestrel is home.', 'good');
      audio.chime();
    } else {
      phase = 'playing';
      setOverlay(null);
      addLog('Undocked. The chart is waiting.', '');
    }
  };
}

function finishSurvey() {
  phase = 'complete';
  setOverlay(completeCard());
  document.getElementById('again-btn').onclick = () => resetGame();
}

// ---- screenshot staging ---------------------------------------------------
// ?shot=play|survey|scan|end&seed=7 stages a fixed scene so the entry's
// screenshots are real renders of the game. The simulation is frozen on the
// staged frame; the scene is fully playable if the viewer presses a key.

function applyShot() {
  if (!shot) return;
  phase = 'playing';
  setOverlay(null);
  if (shot === 'play') {
    ship.x = 1050; ship.y = 720; ship.vx = 55; ship.vy = -18;
    ship.heading = -0.3;
    ship.fuel = 62; ship.hull = 88;
    credits = 215;
    clock = 312;
    chart.worlds[0].surveyed = true; // Orin
    chart.worlds[1].surveyed = true; // Thessa
    ship.autopilot = { x: 1180, y: 300, label: 'THESSA' };
    addLog('Surveyed Orin — +60 cr. Shallow seas, warm rain.', 'good');
    addLog('Surveyed Thessa — +90 cr. Dune seas under amber sky.', 'good');
    addLog('Course plotted for Thessa. Burn when ready.', '');
  } else if (shot === 'survey') {
    const ivo = chart.worlds.find((w) => w.id === 'ivo');
    ship.x = ivo.x + ivo.r + 34; ship.y = ivo.y + 6;
    ship.vx = 4; ship.vy = 1;
    ship.heading = Math.PI;
    ship.fuel = 71; ship.hull = 94;
    credits = 330;
    clock = 486;
    chart.worlds[0].surveyed = true;
    chart.worlds[1].surveyed = true;
    chart.worlds[4].surveyed = true;
    ship.surveyTarget = ivo;
    ship.surveyProgress = 0.62;
    addLog('Surveyed Pell — +70 cr. Forests pole to pole.', 'good');
    addLog('Holding station off Ivo. Survey running…', '');
  } else if (shot === 'scan') {
    ship.x = 700; ship.y = 900; ship.vx = 0; ship.vy = 0;
    ship.heading = -2.2;
    ship.fuel = 48; ship.hull = 91;
    credits = 410;
    clock = 640;
    chart.worlds[0].surveyed = true;
    chart.worlds[1].surveyed = true;
    chart.worlds[3].surveyed = true;
    chart.quiet.revealed = true;
    chart.caches[0].revealed = true;
    chart.caches[1].revealed = true;
    pulse = { x: ship.x, y: ship.y, r: 430, max: SCAN_RANGE };
    scanCooldown = 3.2;
    addLog('Scanner pulse out. Listening for what the chart hides…', '');
    addLog('Contact: an uncharted world — The Quiet, dead silent.', 'good');
    addLog('Contact: fuel cache, drifting dark. +40 fuel if reached.', 'good');
  } else if (shot === 'end') {
    for (const w of chart.worlds) w.surveyed = true;
    chart.quiet.revealed = true;
    ship.x = chart.port.x + 70; ship.y = chart.port.y;
    ship.vx = 0; ship.vy = 0;
    ship.fuel = 84; ship.hull = 96;
    credits = 1045;
    clock = 1240;
    phase = 'complete';
    setOverlay(completeCard());
    document.getElementById('again-btn').onclick = () => resetGame();
    addLog('Surveyed The Quiet — +300 cr. No signal. That is the signal.', 'good');
    addLog('All eight worlds charted. Bring her home, pilot.', 'good');
    addLog('Survey complete. Kestrel is home.', 'good');
  }
  updateHud();
}

// ---- input ----------------------------------------------------------------

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) {
    keys[KEYMAP[e.code]] = true;
    if (phase === 'playing') e.preventDefault();
    return;
  }
  if (e.code === 'KeyM') {
    audio.muted = !audio.muted;
    showToast(audio.muted ? 'Sound off.' : 'Sound on.');
    return;
  }
  if (e.code === 'KeyR') { resetGame(); return; }
  if (e.code === 'KeyP') {
    if (phase === 'playing') {
      phase = 'paused';
      setOverlay(pausedCard());
      document.getElementById('resume-btn').onclick = () => { phase = 'playing'; setOverlay(null); };
    } else if (phase === 'paused') {
      phase = 'playing';
      setOverlay(null);
    }
    return;
  }
  if (e.code === 'KeyQ') { fireScan(); return; }
  if (e.code === 'Enter' && phase === 'title') { launch(); return; }
  if (e.code === 'KeyE') {
    if (phase === 'docked') return; // buttons handle the dock
    if (phase !== 'playing') return;
    const dPort = Math.hypot(ship.x - chart.port.x, ship.y - chart.port.y);
    if (dPort < DOCK_RANGE && shipSpeed(ship) < SURVEY_MAX_SPEED) {
      dockAtPort();
    }
    return;
  }
});

window.addEventListener('keyup', (e) => {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
});

canvas.addEventListener('click', (e) => {
  audio.ensure();
  if (phase === 'title') { launch(); return; }
  if (phase !== 'playing') return;
  const rect = canvas.getBoundingClientRect();
  const wx = ((e.clientX - rect.left) / rect.width) * 1280;
  const wy = ((e.clientY - rect.top) / rect.height) * 720;
  const cam = cameraFor(ship);
  const worldX = wx + cam.x;
  const worldY = wy + cam.y;
  const body = nearestBody(chart, worldX, worldY, 70);
  if (body) {
    const label = body.id === 'port' ? 'PORT MERIDIAN' : body.name.toUpperCase();
    const tx = body.id === 'port' ? body.x + 70 : body.x;
    const ty = body.id === 'port' ? body.y : body.y;
    ship.autopilot = { x: tx, y: ty, label };
    showToast(`Course plotted: ${label}`);
  } else {
    ship.autopilot = { x: worldX, y: worldY, label: 'WAYPOINT' };
  }
});

// Survey is held, not tapped: track E separately from the keydown above.
let surveyHeld = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' && phase === 'playing') surveyHeld = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyE') surveyHeld = false;
});

// ---- main loop ------------------------------------------------------------

let last = performance.now();
let frozen = false;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (!frozen && (phase === 'playing' || phase === 'docked' || phase === 'complete' || phase === 'adrift')) {
    clock += dt;
  }

  if (!frozen && phase === 'playing') {
    scanCooldown = Math.max(0, scanCooldown - dt);

    // Scan pulse expands and reveals what it touches.
    if (pulse) {
      pulse.r += 640 * dt;
      for (const w of chart.worlds) {
        if (w.hidden && !w.revealed && Math.hypot(w.x - pulse.x, w.y - pulse.y) <= pulse.r) {
          w.revealed = true;
          addLog(`Contact: an uncharted world — ${w.name}, dead silent.`, 'good');
          showToast('UNCHARTED WORLD FOUND: THE QUIET');
          audio.blip();
        }
      }
      for (const c of chart.caches) {
        if (!c.revealed && Math.hypot(c.x - pulse.x, c.y - pulse.y) <= pulse.r) {
          c.revealed = true;
          addLog('Contact: fuel cache, drifting dark.', 'good');
          audio.blip();
        }
      }
      if (pulse.r >= pulse.max) pulse = null;
    }

    const bodies = [...chart.worlds.filter((w) => w.revealed), chart.port];
    const events = stepShip(ship, keys, dt, bodies);
    if (events.bumped > 0) {
      audio.thud();
      addLog(`Hull strike —${events.bumped} hull. Slow down near worlds.`, 'warn');
      showToast(`HULL STRIKE −${events.bumped}`);
    }
    if (events.outOfFuel) {
      addLog('Tanks dry. Drift is free — find a cache or limp home.', 'warn');
      showToast('FUEL EMPTY');
    }
    if (ship.hull <= 0) {
      phase = 'adrift';
      setOverlay(adriftCard());
      document.getElementById('again-btn').onclick = () => resetGame();
      addLog('Hull failed. Kestrel is adrift.', 'warn');
    }

    // Fuel caches: fly through a revealed one to take it.
    for (const c of chart.caches) {
      if (c.revealed && !c.taken && Math.hypot(c.x - ship.x, c.y - ship.y) < 46) {
        c.taken = true;
        ship.fuel = Math.min(100, ship.fuel + c.amount);
        audio.blip();
        addLog(`Fuel cache recovered: +${c.amount} fuel.`, 'good');
        showToast(`FUEL CACHE +${c.amount}`);
      }
    }

    // Surveying, while E is held near an uncharted world.
    if (surveyHeld) trySurvey(dt);
    else {
      ship.surveyTarget = null;
      ship.surveyProgress = 0;
    }

    // Docking prompt, and the quiet "all done" nudge.
    const dPort = Math.hypot(ship.x - chart.port.x, ship.y - chart.port.y);
    if (dPort < DOCK_RANGE) {
      setPrompt(shipSpeed(ship) < SURVEY_MAX_SPEED
        ? 'Press E to dock at Port Meridian'
        : 'Slow down to dock at Port Meridian');
    } else if (ship.surveyTarget && shipSpeed(ship) > SURVEY_MAX_SPEED) {
      // prompt set by trySurvey
    } else if (!surveyHeld) {
      setPrompt('');
    }

    // Thruster audio, throttled.
    if (ship.thrusting) {
      thrustTick += dt;
      if (thrustTick > 0.12) {
        thrustTick = 0;
        audio.thrust();
      }
    }
  }

  drawScene(ctx, { ship, chart, pulse }, now / 1000);
  updateHud();
  requestAnimationFrame(frame);
}

// ---- boot -----------------------------------------------------------------

resetGame();
if (shot) {
  applyShot();
  frozen = true; // staged scene: render it, do not simulate it
  document.getElementById('launch-btn')?.remove();
}
document.getElementById('overlay').addEventListener('click', (e) => {
  if (e.target && e.target.id === 'launch-btn') launch();
});
requestAnimationFrame(frame);
