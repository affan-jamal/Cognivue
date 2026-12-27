import { Scene } from "./scene.js";
import { Sound } from "./sound.js";
import { LIMITS, Watch } from "./watch.js";

const FRAME_WIDTH = 640;
const FRAME_GAP_MS = 15;
const PHONE_GAP_MS = 500;
const RETRY_MS = 400;
const NOTICE_MS = 9000;
const SPEEDS = [30, 130];
// The outlines of both eyes and the lips among the 478 points of a face.
const OUTLINES = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249],
  [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146],
];
const NAMES = { sleep: "Eyes closed", away: "Looked away", phone: "Phone in view", tired: "Tired" };

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const between = (low, value, high) => Math.min(high, Math.max(low, value));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const video = $("video");
const frame = document.createElement("canvas");
// Reading a picture back from the graphics card would have to wait until the road is drawn.
const pen = frame.getContext("2d", { willReadFrequently: true });
const sound = new Sound();

let scene = null;
let speed = 100;
let stream = null;
let watch = null;
let picture = null;
let ticking = 0;
let face = null;
let lastFrame = 0;
let isCameraLost = false;
let shown = "";
let notice = null;
let wakeLock = null;

const metres = (value) => (value < 999.5 ? `${Math.round(value)} m` : `${(value / 1000).toFixed(1)} km`);
function time(ms) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min ${seconds % 60} s` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/* Opening */

async function open() {
  const studs = [...$("studs").children].reverse();
  const light = () => studs.pop()?.classList.add("lit");
  const parts = [
    document.fonts.load("700 20px Overpass"),
    fetch("healthz").catch(() => null),
    openRoad(light),
    // The last stud waits a moment, so the row can be seen when everything was here already.
    wait(calm.matches ? 0 : 700),
  ];
  light();
  await Promise.allSettled(parts.map((part) => part.then(light)));
  await wait(calm.matches ? 0 : 250);
  document.body.classList.remove("loading");
  // Waking up: the eyes open, close once more and stay open.
  for (const [shut, ms] of calm.matches ? [] : [[0.45, 260], [0.95, 190]]) {
    look({ shut });
    await wait(ms);
  }
  look({ shut: 0 });
  driveUp($("pitch"));
  demonstrate();
}

async function openRoad(light) {
  try {
    const road = new Scene($("road"), calm, showStill);
    light();
    await road.ready();
    scene = road;
    scene.speed = speed / 3.6;
    aim();
    scene.wake();
  } catch (error) {
    console.info("Showing the still road:", error.message);
    showStill();
  }
}

/** The road without a graphics card, or on one that is too slow for it. */
function showStill() {
  scene = null;
  $("road").hidden = true;
  $("still").hidden = false;
}

/** The layout decides in CSS where the road ends, so signs and scene cannot disagree. */
function aim() {
  if (!scene) return;
  const style = getComputedStyle(document.body);
  const number = (name) => Number(style.getPropertyValue(name));
  scene.aim = { x: number("--aim-x"), y: number("--aim-y"), lift: number("--lift") };
  scene.wake();
}

/** What the view through the driver's eyes should become. What is left out goes back to normal. */
function look({ shut = 0, blur = 0, twice = 0, aside = 0, yaw = 0, roll = 0, fog = 0 } = {}) {
  if (calm.matches) twice = aside = roll = 0;
  if (scene) {
    Object.assign(scene.goal, { shut, blur, twice, aside, yaw, roll, fog });
    scene.wake();
  }
  $("still").style.setProperty("--shut", shut);
}

function setState(state) {
  document.body.dataset.state = state;
  $("pitch").hidden = state !== "idle";
  $("status").hidden = $("mirror").hidden = state !== "watching";
  $("summary").hidden = state !== "ended";
  $("trip").hidden = state === "idle";
  if (scene) {
    scene.speed = state === "ended" ? 0 : speed / 3.6;
    // While pictures are read the graphics card has to have time for them.
    scene.fps = state === "idle" ? 60 : 30;
  }
  aim();
}

/** A sign comes nearer the way signs do: from the end of the road, slowly and then all at once. */
function driveUp(sign) {
  if (calm.matches || !sign.animate) return;
  const box = sign.getBoundingClientRect();
  const style = getComputedStyle(document.body);
  const x = Number(style.getPropertyValue("--aim-x")) * innerWidth - box.left - box.width / 2;
  const y = Number(style.getPropertyValue("--aim-y")) * innerHeight - box.top - box.height / 2;
  const steps = Array.from({ length: 16 }, (_, i) => {
    const near = 1 / (1 + 13 * (1 - i / 15));
    return { transform: `translate(${x * (1 - near)}px, ${y * (1 - near)}px) scale(${near})`, opacity: Math.min(1, i / 2) };
  });
  sign.animate(steps, { duration: 750, easing: "linear" });
}

function rumble() {
  if (calm.matches) return;
  $("view").classList.remove("rumble");
  void $("view").offsetWidth; // Restarts the animation.
  $("view").classList.add("rumble");
}

function showBlind(value) {
  $("blind").classList.toggle("on", value !== null);
  if (value !== null) $("metres").textContent = Math.round(value);
}

const isIdle = () => document.body.dataset.state === "idle" && !document.hidden && scrollY < innerHeight / 2;

/** Before the camera is on, the road shows what this is about. */
async function demonstrate() {
  for (;;) {
    await wait(3600);
    // Someone who asked for less motion reads it on the sign.
    if (!isIdle() || calm.matches || $("start").disabled) continue;
    for (const [shut, ms] of [[0.4, 420], [0.12, 380], [0.55, 420], [0.25, 260]]) {
      if (isIdle()) look({ shut, blur: shut * 0.6 });
      await wait(ms);
    }
    for (const start = performance.now(); isIdle(); await wait(40)) {
      const ms = Math.min(LIMITS.closedMs, performance.now() - start);
      const far = ms / LIMITS.closedMs;
      look({ shut: 1, blur: 0.8, twice: far, aside: far });
      showBlind((ms / 3600) * speed);
      if (far === 1) break;
    }
    if (isIdle()) {
      rumble();
      await wait(520);
    }
    showBlind(null);
    if (isIdle()) look();
  }
}

/* Speed */

function setSpeed(value) {
  speed = between(SPEEDS[0], value, SPEEDS[1]);
  if (watch) watch.speed = speed;
  if (scene && document.body.dataset.state !== "ended") scene.speed = speed / 3.6;
  for (const place of document.querySelectorAll("[data-speed]")) place.textContent = `${speed} km/h`;
  $("lead-metres").textContent = `${Math.round((LIMITS.closedMs / 3600) * speed)} metres`;
  for (const button of document.querySelectorAll("[data-step]")) button.disabled = speed === SPEEDS[button.dataset.step > 0 ? 1 : 0];
  try {
    localStorage.setItem("cognivue.speed", speed);
  } catch {
    // Without storage the next visit starts at 100 again.
  }
}

/* Reading the camera */

async function ask(path, body) {
  const response = await fetch(`api/v1/${path}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function takePicture() {
  const height = Math.round((FRAME_WIDTH * video.videoHeight) / video.videoWidth);
  if (frame.height !== height || frame.width !== FRAME_WIDTH) [frame.width, frame.height] = [FRAME_WIDTH, height];
  pen.drawImage(video, 0, 0, frame.width, frame.height);
  return new Promise((resolve) => frame.toBlob(resolve, "image/jpeg", 0.8));
}

/** One picture at a time, so a slow server lowers the rate instead of queueing old pictures. */
async function readFace(active) {
  let read = 0;
  while (watch === active) {
    try {
      const at = performance.now();
      // A camera that froze keeps showing open eyes. Only a new picture is worth reading.
      if (video.videoWidth && lastFrame !== read) {
        read = lastFrame;
        picture = await takePicture();
        const reading = await ask("face", picture);
        if (watch !== active) return;
        face = reading.face;
        watch.face(face, at);
        showFace();
      }
    } catch (error) {
      // The sign says that nobody is watching as soon as answers are missing for too long.
      console.warn("No reading:", error.message);
      await wait(RETRY_MS);
    }
    await wait(FRAME_GAP_MS);
  }
}

async function readPhone(active) {
  let read = null;
  while (watch === active) {
    try {
      if (picture !== read) {
        read = picture;
        const { phone } = await ask("phone", picture);
        if (watch !== active) return;
        watch.phone(phone, performance.now());
      }
    } catch (error) {
      console.warn("No phone check:", error.message);
    }
    await wait(PHONE_GAP_MS);
  }
}

/** The mirror stays on the eyes and shows what is being followed. */
function showFace() {
  const canvas = $("points");
  const context = canvas.getContext("2d");
  const { width, height } = $("glass").getBoundingClientRect();
  if (canvas.width !== Math.round(width * 2)) [canvas.width, canvas.height] = [Math.round(width * 2), Math.round(height * 2)];
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!face) return;
  context.strokeStyle = "#fff";
  context.lineWidth = 3;
  for (const outline of OUTLINES) {
    context.beginPath();
    for (const i of outline) context.lineTo(face.points[i][0] * canvas.width, face.points[i][1] * canvas.height);
    context.closePath();
    context.stroke();
  }
  const part = $("mirror").clientHeight / height;
  const middle = (face.points[33][1] + face.points[263][1]) / 2;
  $("glass").style.setProperty("--up", `${(-between(0, middle - part * 0.45, 1 - part) * 100).toFixed(1)}%`);
}

/* What it means, ten times a second and not tied to drawing, so an alarm never waits for the road */

function tick() {
  const now = performance.now();
  const past = watch.events.length;
  const state = watch.tick(now);
  const news = watch.events.slice(past).find(({ type }) => type === "tired");
  if (news) notice = { until: now + NOTICE_MS, key: `tired-${news.reason}` };

  if (state.alarm && $("alarm").hidden) ring();
  if (state.alarm) $("alarm-metres").textContent = `${metres(state.alarm.metres)} with your eyes closed`;
  else showView(state);
  say(messageFor(state, now));
  showTrip(watch, state.ms);
}

function showView({ why, closedMs, blind, warning }) {
  const far = Math.min(1, closedMs / LIMITS.closedMs);
  showBlind(closedMs > 350 ? blind : null);
  if (why) return look({ fog: 1 });
  const lids = between(0, ((face?.eyes_closed ?? 0) - 0.12) / LIMITS.closed, 1);
  look({
    // A blink would make the whole screen flicker for someone who asked for less motion.
    shut: closedMs > 350 ? 1 : calm.matches ? 0 : lids,
    blur: warning?.type === "phone" ? 0.9 : far * 0.7,
    twice: far,
    aside: far,
    yaw: face ? between(-1, face.yaw / 60, 1) * 0.55 : 0,
    roll: face ? (between(-30, face.roll, 30) / 57) * 0.25 : 0,
  });
}

function messageFor({ why, closedMs, warning, isYawning, yawns, hasPhoneCheck, needsRest }, now) {
  if (why === "start") return ["wait", "Looking for your eyes", "Hold still for a moment."];
  if (why === "silent") {
    const isCamera = isCameraLost || performance.now() - lastFrame > LIMITS.silentMs;
    return ["end", "Not watching", isCamera ? "The camera sends no pictures. Trying to open it again." : "The server does not answer. Trying again."];
  }
  if (why === "face") return ["end", "Not watching", "Your face is out of view. Turn the camera to you."];
  if (warning?.type === "phone") return ["do", "Put the phone down", `${metres(warning.metres)} with a phone in view`, "phone"];
  if (warning) return ["do", "Eyes on the road", `${metres(warning.metres)} while looking away`, "away"];
  if (notice?.until > now) {
    const because = { "tired-yawns": "Three yawns in ten minutes.", "tired-shut": "Your eyes were closed for much of the last minute.", rest: "Three warnings. Stop at the next safe place." };
    return ["do", "Take a break", because[notice.key], "tired"];
  }
  if (isYawning) return ["ok", "Yawning", `${yawns + 1} of ${LIMITS.yawns} before a break`];
  const eyes = closedMs > 350 ? "Eyes closed" : "Eyes open";
  if (!hasPhoneCheck) return ["ok", eyes, "Not checking for phones right now."];
  if (needsRest) return ["ok", eyes, "You need a break."];
  return ["ok", eyes, yawns ? `${yawns} of ${LIMITS.yawns} yawns before a break` : "Watching"];
}

function say([kind, word, detail, icon = null]) {
  // A status region is read out on every write, so only write what changed.
  if ($("detail").textContent !== detail) $("detail").textContent = detail;
  if (shown === kind + word) return;
  const [sign, old] = [$("status"), $("status").dataset.kind];
  shown = kind + word;
  sign.dataset.kind = kind;
  $("word").textContent = word;
  if (icon) $("status-icon").firstElementChild.setAttribute("href", `#i-${icon}`);
  if (kind === "do" || (kind === "end" && old !== "end")) driveUp(sign);
  if (kind === "do") sound.chime();
  if (kind === "end" && old !== "end") sound.lost();
}

/* The alarm */

function ring() {
  $("alarm").hidden = false;
  rumble();
  sound.ring(true);
  navigator.vibrate?.([400, 150, 400, 150, 400]);
  if (scene) scene.isPaused = true;
  $("awake").focus();
}

function answer() {
  if ($("alarm").hidden) return;
  const now = performance.now();
  watch?.acknowledge(now);
  $("alarm").hidden = true;
  sound.ring(false);
  navigator.vibrate?.(0);
  if (scene) scene.isPaused = false;
  scene?.wake();
  if (watch?.tick(now).needsRest) notice = { until: now + NOTICE_MS, key: "rest" };
  // Not on a button: someone who hits a key twice must not end the trip with it.
  $("status").focus({ preventScroll: true });
}

/* The trip */

const icon = (type) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${type}`);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
};

let marks = new Map();

function showTrip({ started, events, gaps, metres: far }, ms) {
  // The first minute fills the strip, after that the whole trip is squeezed into it.
  const all = Math.max(60_000, ms);
  const place = (key, className, from, to, type = null) => {
    if (!marks.has(key)) {
      const item = document.createElement("i");
      item.className = className;
      if (type) item.append(icon(type));
      marks.set(key, item);
      $("strip").insertBefore(item, $("car"));
    }
    const style = marks.get(key).style;
    style.setProperty("--from", (from / all).toFixed(4));
    style.setProperty("--long", ((to - from) / all).toFixed(4));
  };
  gaps.forEach(({ from, to }) => place(`gap ${from}`, "gap", from - started, (to ?? started + ms) - started));
  events.forEach((event, i) => place(`event ${i}`, `mark ${event.type}`, event.at, event.at + event.ms, event.type));
  $("car").style.setProperty("--from", (ms / all).toFixed(4));
  $("trip-text").textContent = `${time(ms)}, ${metres(far)}`;
}

function showSummary(trip, ms) {
  const { events, gaps } = trip;
  const blind = events.filter(({ type }) => type === "sleep").reduce((sum, event) => sum + event.metres, 0);
  const missed = gaps.reduce((sum, { from, to }) => sum + (to ?? trip.started + ms) - from, 0);
  const rows = [
    ["Time", time(ms)],
    ["Distance", metres(trip.metres)],
    ["Driven blind", metres(blind)],
    ["Warnings", events.length],
    ["Eyes closed", trip.watchedMs ? `${((trip.closedMs / trip.watchedMs) * 100).toFixed(1)}%` : "Not measured"],
    ["Not watched", time(missed)],
  ];
  $("totals").replaceChildren(...rows.map(([name, value]) => {
    const row = document.createElement("div");
    for (const [tag, text] of [["dt", name], ["dd", value]]) row.appendChild(document.createElement(tag)).textContent = text;
    return row;
  }));
  $("events").replaceChildren(...events.map((event) => {
    const item = document.createElement("li");
    const [name, far] = [document.createElement("span"), document.createElement("span")];
    name.textContent = `${NAMES[event.type]} after ${time(event.at)}`;
    far.textContent = event.ms ? metres(event.metres) : "";
    item.append(icon(event.type), name, far);
    return item;
  }));
  $("advice").textContent = events.length >= 3
    ? "Take a break before you drive on. A coffee and a short nap help more than fresh air or loud music."
    : events.length ? "" : "No warnings on this trip.";
}

/* Starting and stopping */

const cameraErrors = {
  NotAllowedError: "The browser blocked the camera. Allow it in the address bar, then try again.",
  NotFoundError: "No camera found. Connect one, then try again.",
  NotReadableError: "Another app is using the camera. Close it, then try again.",
};

async function keepScreenOn() {
  try {
    wakeLock = await navigator.wakeLock?.request("screen");
  } catch {
    // On low battery some phones refuse. The trip goes on, the screen may then go dark.
  }
}

async function openCamera() {
  const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } });
  camera.getVideoTracks()[0].addEventListener("ended", () => stream === camera && reopenCamera());
  return camera;
}

async function showCamera(camera) {
  stream = camera;
  video.srcObject = camera;
  await video.play();
  $("glass").style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  $("mirror").classList.add("on");
}

/** A camera that goes away in the middle of a trip must not end the trip in silence. */
async function reopenCamera() {
  isCameraLost = true;
  $("mirror").classList.remove("on");
  const trip = watch;
  while (watch === trip && isCameraLost) {
    try {
      const camera = await openCamera();
      if (watch !== trip) return camera.getTracks().forEach((track) => track.stop());
      await showCamera(camera);
      isCameraLost = false;
    } catch (error) {
      console.warn("No camera:", error.message);
      await wait(1500);
    }
  }
}

/** Notes when the camera last sent a new picture. */
function countFrames() {
  lastFrame = performance.now();
  // shortcut: old browsers cannot tell a frozen camera from a still scene. All since 2024 can.
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(countFrames);
  else setTimeout(countFrames, 50);
}

async function start() {
  if (watch || $("start").disabled) return;
  if (!navigator.mediaDevices) {
    $("note").textContent = "Browsers only open the camera on https:// or localhost addresses.";
    return;
  }
  $("start").disabled = true;
  $("note").textContent = "Allow the camera in your browser.";
  look();
  showBlind(null);
  try {
    await sound.unlock();
    const camera = await openCamera();
    watch = new Watch(performance.now(), speed);
    lastFrame = performance.now();
    isCameraLost = false;
    picture = face = notice = null;
    shown = "";
    for (const item of marks.values()) item.remove();
    marks = new Map();
    setState("watching");
    driveUp($("status"));
    tick();
    ticking = setInterval(tick, 100);
    await showCamera(camera);
    $("status").focus({ preventScroll: true });
    keepScreenOn();
    readFace(watch);
    readPhone(watch);
  } catch (error) {
    if (watch) stop();
    setState("idle");
    $("note").textContent = cameraErrors[error.name] ?? `The camera did not start: ${error.message}`;
  } finally {
    $("start").disabled = false;
  }
}

function stop() {
  if (!watch) return;
  answer();
  clearInterval(ticking);
  const trip = watch;
  const { ms } = trip.tick(performance.now());
  watch = null;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  wakeLock?.release();
  $("mirror").classList.remove("on");
  showBlind(null);
  look();
  showTrip(trip, ms);
  showSummary(trip, ms);
  setState("ended");
  driveUp($("summary"));
  $("summary-title").focus({ preventScroll: true });
}

/* Wiring */

$("start").addEventListener("click", start);
$("stop").addEventListener("click", stop);
$("again").addEventListener("click", start);
$("test").addEventListener("click", async () => {
  await sound.unlock();
  sound.ring(true);
  setTimeout(() => $("alarm").hidden && sound.ring(false), 1500);
});
$("alarm").addEventListener("click", answer);
addEventListener("keydown", (event) => {
  if ($("alarm").hidden || event.repeat) return;
  event.preventDefault();
  answer();
});
for (const button of document.querySelectorAll("[data-step]")) button.addEventListener("click", () => setSpeed(speed + Number(button.dataset.step)));
document.addEventListener("visibilitychange", () => {
  // The browser drops the lock whenever the page is out of sight.
  if (!document.hidden && watch) keepScreenOn();
});
addEventListener("resize", aim);
countFrames();

let known = null;
try {
  known = localStorage.getItem("cognivue.speed");
} catch {
  // Blocked storage only means that the speed starts at 100.
}
setSpeed(Number(known) || 100);
open();
