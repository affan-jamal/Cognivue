import assert from "node:assert/strict";
import { test } from "node:test";
import { Watch } from "../app/static/watch.js";

const awake = { eyes_closed: 0.1, mouth_open: 0.05, yaw: 2, pitch: -3, roll: 0, points: [] };
const asleep = { ...awake, eyes_closed: 0.8 };
const yawning = { ...awake, mouth_open: 0.8 };

/** Plays readings like the server gives them, twelve a second, and returns the last state. */
function drive(watch, from, ms, face, { phone = null, step = 80 } = {}) {
  let state;
  for (let now = from; now <= from + ms; now += step) {
    watch.face(face, now);
    watch.phone(phone, now);
    state = watch.tick(now);
  }
  return state;
}
const types = (watch) => watch.events.map(({ type }) => type);

test("a blink is no event, closed eyes are one alarm with the metres driven blind", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 2000, awake);
  drive(watch, 2080, 320, asleep);
  assert.equal(drive(watch, 2480, 2000, awake).alarm, null);
  const state = drive(watch, 5000, 3040, asleep);
  assert.equal(state.alarm.type, "sleep");
  assert.ok(Math.abs(state.blind - 84) < 2, `${state.blind} m`);
  assert.deepEqual(types(watch), ["sleep"]);
  // It goes on after the eyes open, until the driver does something.
  assert.ok(drive(watch, 8100, 2000, awake).alarm);
  assert.ok(Math.abs(watch.events[0].metres - 86) < 5, `${watch.events[0].metres} m`);
  watch.acknowledge(10_200);
  assert.equal(drive(watch, 10_240, 1000, awake).alarm, null);
});

test("stopping the alarm with closed eyes only starts the count again", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 1000, awake);
  assert.ok(drive(watch, 1080, 1700, asleep).alarm);
  watch.acknowledge(2800);
  assert.equal(drive(watch, 2840, 1000, asleep).alarm, null);
  assert.ok(drive(watch, 3880, 700, asleep).alarm);
  assert.deepEqual(types(watch), ["sleep", "sleep"]);
});

test("an alarm that nobody answers does not count open eyes as metres in the dark", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 1000, awake);
  drive(watch, 1080, 1700, asleep);
  drive(watch, 2800, 10_000, awake);
  drive(watch, 12_880, 800, asleep);
  assert.ok(watch.events[0].metres < 55, `${watch.events[0].metres} m`);
  assert.equal(watch.events.length, 1);
});

test("an empty seat does not ring again once someone answered", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 1000, awake);
  drive(watch, 1080, 400, asleep);
  assert.ok(drive(watch, 1560, 1500, null).alarm);
  watch.acknowledge(3100);
  const state = drive(watch, 3140, 4000, null);
  assert.equal(state.alarm, null);
  assert.equal(state.why, "face");
});

test("readings that flicker for up to 0.3 s do not start the count again, eyes that really open do", () => {
  const flicker = new Watch(0, 100);
  drive(flicker, 0, 800, awake);
  drive(flicker, 880, 800, asleep);
  drive(flicker, 1760, 160, awake);
  assert.ok(drive(flicker, 2000, 480, asleep).alarm);
  const opened = new Watch(0, 100);
  drive(opened, 0, 800, awake);
  drive(opened, 880, 800, asleep);
  drive(opened, 1760, 400, awake);
  assert.equal(drive(opened, 2240, 480, asleep).alarm, null);
});

test("closed eyes are counted through a gap in the readings", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 1000, awake);
  drive(watch, 1080, 400, asleep);
  assert.ok(watch.tick(2700).alarm);
});

test("a head that drops out of the picture with closed eyes raises the alarm", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 1000, awake);
  drive(watch, 1080, 400, asleep);
  const state = drive(watch, 1560, 1200, null);
  assert.ok(state.alarm);
  assert.equal(state.why, null);
});

test("it says so when it is not watching: at the start, without a face and without the server", () => {
  const watch = new Watch(0, 100);
  assert.equal(watch.tick(100).why, "start");
  assert.equal(drive(watch, 160, 1000, awake).why, null);
  assert.equal(drive(watch, 1200, 2000, null).why, null);
  assert.equal(drive(watch, 3280, 1200, null).why, "face");
  assert.equal(drive(watch, 4560, 500, awake).why, null);
  assert.equal(watch.tick(6900).why, null);
  assert.equal(watch.tick(7100).why, "silent");
  assert.equal(watch.tick(7100).hasPhoneCheck, true);
  assert.equal(watch.tick(12_000).hasPhoneCheck, false);
  assert.equal(watch.gaps.length, 3);
  assert.equal(watch.gaps[1].to, 4560);
  // The time nobody was watched does not count as watched.
  assert.ok(watch.watchedMs < 2000, `${watch.watchedMs} ms`);
});

test("three yawns within ten minutes are one warning, spread further they are none", () => {
  const yawn = (watch, at) => { drive(watch, at, 2000, yawning); return drive(watch, at + 2080, 400, awake); };
  const watch = new Watch(0, 100);
  assert.equal(yawn(watch, 1000).yawns, 1);
  assert.equal(yawn(watch, 100_000).yawns, 2);
  yawn(watch, 200_000);
  assert.deepEqual(watch.events.map(({ type, reason }) => [type, reason]), [["tired", "yawns"]]);
  const slow = new Watch(0, 100);
  for (const at of [1000, 400_000, 800_000, 1_200_000]) yawn(slow, at);
  assert.deepEqual(types(slow), []);
  // Talking opens the mouth too, but not for this long.
  const talking = new Watch(0, 100);
  for (let at = 0; at < 9000; at += 900) { drive(talking, at, 400, yawning); drive(talking, at + 480, 320, awake); }
  assert.equal(talking.tick(9000).yawns, 0);
});

test("looking away and a phone each warn once and stop by themselves", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 1000, awake);
  assert.equal(drive(watch, 1080, 2800, { ...awake, yaw: -50 }).warning, null);
  assert.equal(drive(watch, 3960, 1500, { ...awake, yaw: -50 }).warning.type, "away");
  assert.equal(drive(watch, 5500, 500, awake).warning, null);
  assert.equal(drive(watch, 6100, 3300, awake, { phone: { score: 0.7, box: [0, 0, 1, 1] } }).warning.type, "phone");
  assert.equal(drive(watch, 9500, 2000, awake, { phone: { score: 0.2, box: [0, 0, 1, 1] } }).warning, null);
  assert.deepEqual(types(watch), ["away", "phone"]);
});

test("eyes closed for more than 15% of a minute are a warning, and repeated warnings ask for a rest", () => {
  const watch = new Watch(0, 100);
  let state;
  for (let at = 0; at < 60_000; at += 4000) {
    drive(watch, at, 1000, asleep);
    state = drive(watch, at + 1080, 2840, awake);
  }
  assert.deepEqual(watch.events.map(({ type, reason }) => [type, reason]), [["tired", "shut"]]);
  assert.equal(state.needsRest, false);
  for (const at of [70_000, 80_000]) { drive(watch, at, 1700, asleep); watch.acknowledge(at + 1800); state = drive(watch, at + 1840, 2000, awake); }
  assert.equal(state.needsRest, true);
});

test("the road is measured at the speed of the moment", () => {
  const watch = new Watch(0, 100);
  watch.tick(36_000);
  watch.speed = 50;
  watch.tick(72_000);
  assert.equal(Math.round(watch.metres), 1500);
});

test("a phone has to be in most pictures of three seconds, single finds are ignored", () => {
  const look = (watch, everyNth) => {
    let state;
    for (let i = 0; i * 500 <= 9000; i++) {
      watch.face(awake, i * 500);
      watch.phone(i % everyNth ? null : { score: 0.5, box: [0, 0, 1, 1] }, i * 500);
      state = watch.tick(i * 500);
    }
    return state;
  };
  const rarely = new Watch(0, 100);
  assert.equal(look(rarely, 4).warning, null);
  assert.deepEqual(types(rarely), []);
  const often = new Watch(0, 100);
  for (let i = 0; i * 500 <= 4000; i++) {
    often.face(awake, i * 500);
    often.phone(i % 3 ? { score: 0.5, box: [0, 0, 1, 1] } : null, i * 500);
    often.tick(i * 500);
  }
  assert.deepEqual(types(often), ["phone"]);
});

test("a phone that stays in view is found however fast or slowly looks come in", () => {
  for (const every of [500, 700, 1100, 1700]) {
    const watch = new Watch(0, 100);
    let warned = null;
    for (let now = 0; now <= 9000 && warned === null; now += 100) {
      watch.face(awake, now);
      if (now % every === 0 || now === 0) watch.phone(now < 1000 ? null : { score: 0.5, box: [0, 0, 1, 1] }, now);
      if (watch.tick(now).warning) warned = now;
    }
    assert.ok(warned >= 4000 && warned <= 7000, `looks every ${every} ms: ${warned}`);
  }
});

test("looking away is measured from how this driver usually sits, not from the camera", () => {
  const seat = { ...awake, yaw: 25, pitch: -12 };
  const watch = new Watch(0, 100);
  drive(watch, 0, 8000, seat);
  assert.equal(drive(watch, 8080, 3500, { ...seat, yaw: 40, pitch: -20 }).warning, null);
  assert.equal(drive(watch, 11_700, 3500, { ...seat, yaw: -10 }).warning.type, "away");
});

test("a head that turns until the face is lost counts as looking away, and later as not watched", () => {
  const watch = new Watch(0, 100);
  drive(watch, 0, 5000, awake);
  drive(watch, 5080, 400, { ...awake, yaw: 26 });
  const state = drive(watch, 5560, 3500, null);
  assert.equal(state.warning.type, "away");
  assert.equal(state.why, null);
  assert.equal(drive(watch, 9100, 8000, null).why, "face");
});
