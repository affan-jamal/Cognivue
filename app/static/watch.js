// Judges a driver from one reading after another. No page, no clock and no server in here, so it can be tested.

// Chosen on pictures of real drivers, see the accuracy table in the README.
export const LIMITS = {
  closed: 0.4, closedMs: 1500,
  yawn: 0.3, yawnMs: 1500, yawns: 3, yawnsWithinMs: 600_000,
  // Degrees away from how this driver usually holds their head, because every camera hangs differently.
  yaw: 25, pitch: -15, awayMs: 3000,
  phone: 0.3, phoneMs: 3000,
  shut: 0.15, shutOverMs: 60_000,
  faceMs: 3000, silentMs: 2000, phoneSilentMs: 6000,
};
// Readings flicker. Something is over only after it was gone for this long, or a misread would start the count again.
const FORGIVEN_MS = 300;
// Turned this far, a face is often not found at all any more.
const NEARLY_GONE = 20;
const TURNED_AND_GONE_MS = 10_000;
const USUAL_SAMPLES = 120;
const RESTLESS_MS = 1_800_000;
const RESTLESS_EVENTS = 3;

// Until a few seconds were seen, straight ahead is the best guess.
const middle = (values) => (values.length < 3 ? 0 : [...values].sort((a, b) => a - b)[values.length >> 1]);

/** Something that lasts: when it began, and whether it is still going on. */
class Spell {
  since = null;
  #ended = null;

  update(isOn, now) {
    if (isOn) {
      this.since ??= now;
      this.#ended = null;
    } else if (this.since !== null) {
      this.#ended ??= now;
      if (now - this.#ended >= FORGIVEN_MS) return this.end();
    }
    return null;
  }

  /** Returns when it began and when it really stopped. */
  end() {
    const past = { from: this.since, to: this.#ended };
    this.since = this.#ended = null;
    return past;
  }

  /** How long it has been going on. A reading that says it stopped holds the count where it was. */
  ms(now) {
    return this.since === null ? 0 : (this.#ended ?? now) - this.since;
  }
}

export class Watch {
  speed;
  events = [];
  gaps = [];
  metres = 0;
  closedMs = 0;
  watchedMs = 0;
  started;
  #ticked;
  #heard;
  #seen = null;
  #phoneHeard;
  #eyes = new Spell();
  #mouth = new Spell();
  #head = new Spell();
  #phone = null;
  #looks = [];
  #usual = [];
  #turn = { yaw: 0, pitch: 0 };
  #yawns = [];
  #recent = [];
  #alarm = null;
  #live = {};
  #isShut = false;

  constructor(now, speed) {
    this.started = this.#ticked = this.#heard = this.#phoneHeard = now;
    this.speed = speed;
  }

  /** One answer about the face. null means that nobody was in the picture. */
  face(face, now) {
    const passed = Math.min(now - this.#heard, LIMITS.silentMs);
    this.#heard = now;
    if (face) this.#seen = now;
    // A head that drops out of the picture while its eyes are closed is the worst case, not the end of it.
    const isClosed = face ? face.eyes_closed >= LIMITS.closed : this.#eyes.since !== null;
    if (face) {
      this.watchedMs += passed;
      if (isClosed) this.closedMs += passed;
      this.#recent.push({ now, passed, isClosed });
      while (now - this.#recent[0].now > LIMITS.shutOverMs) this.#recent.shift();
    }
    this.#eyes.update(isClosed, now);
    const yawn = this.#mouth.update(Boolean(face) && face.mouth_open >= LIMITS.yawn, now);
    if (yawn && yawn.to - yawn.from >= LIMITS.yawnMs) this.#yawns.push(now);
    if (face) {
      if (!isClosed) this.#learn(face, now);
      const usual = (axis) => middle(this.#usual.map((sample) => sample[axis]));
      this.#turn = { yaw: face.yaw - usual("yaw"), pitch: face.pitch - usual("pitch") };
    }
    // A face that was turning away when it was lost is still turned away. Any other lost face is reported as lost.
    const { yaw, pitch } = this.#turn;
    const isAway = face ? Math.abs(yaw) > LIMITS.yaw || pitch < LIMITS.pitch : Math.abs(yaw) > NEARLY_GONE;
    if (face || isAway) this.#head.update(isAway, now);
    else this.#head.end();
  }

  /** One picture is not enough for a phone: most of the last three seconds have to show it. */
  phone(phone, now) {
    this.#phoneHeard = now;
    this.#looks.push({ now, isSeen: Boolean(phone) && phone.score >= LIMITS.phone });
    // The oldest look stays until the next one is old enough, so the time is covered however slowly looks come in.
    while (this.#looks.length > 1 && now - this.#looks[1].now >= LIMITS.phoneMs) this.#looks.shift();
    const seen = this.#looks.filter(({ isSeen }) => isSeen);
    if (this.#phone) {
      this.#phone.to = seen.at(-1)?.now ?? this.#phone.to;
      if (now - this.#phone.to <= LIMITS.phoneMs / 2) return;
      this.#phone = null;
      this.#looks = [];
    } else if (seen.length > this.#looks.length / 2 && now - this.#looks[0].now >= LIMITS.phoneMs) {
      this.#phone = { since: seen[0].now, to: now };
    }
  }

  /** The driver did something on purpose. With eyes that are still closed the count starts again. */
  acknowledge(now) {
    this.#alarm = null;
    if (this.#eyes.since === null) return;
    // Someone who answers from outside the picture is awake. The empty seat must not ring again.
    if (this.#seen < this.#heard) this.#eyes.end();
    else this.#eyes.since = now;
  }

  /** What is going on now. Call it often: time counts on when no reading comes in. */
  tick(now) {
    const passed = now - this.#ticked;
    this.#ticked = now;
    this.metres += this.#toMetres(passed);

    const why = this.#blindBecause(now);
    const gap = this.gaps.at(-1);
    // It began when the last reading came in, not when that was noticed.
    if (why && gap?.to !== null) this.gaps.push({ from: (why === "silent" ? this.#heard : this.#seen) ?? this.started, to: null });
    if (!why && gap?.to === null) gap.to = now;

    const closedMs = this.#eyes.ms(now);
    if (closedMs >= LIMITS.closedMs && !this.#alarm) this.#alarm = this.#add("sleep", now - closedMs);
    // Eyes that open and close again while it still rings are not the same drive in the dark.
    if (this.#alarm?.at === this.#eyes.since - this.started) this.#measure(this.#alarm, closedMs);
    this.#follow("away", this.#head.since, this.#head.ms(now), LIMITS.awayMs);
    this.#follow("phone", this.#phone?.since ?? null, this.#phone ? this.#phone.to - this.#phone.since : 0, LIMITS.phoneMs);

    this.#yawns = this.#yawns.filter((at) => now - at <= LIMITS.yawnsWithinMs);
    const yawns = this.#yawns.length;
    if (yawns >= LIMITS.yawns) {
      this.#add("tired", now, "yawns");
      this.#yawns = [];
    }
    const shut = this.#shut();
    if (shut > LIMITS.shut && !this.#isShut) this.#add("tired", now, "shut");
    this.#isShut = shut > LIMITS.shut;

    return {
      why,
      closedMs,
      blind: this.#toMetres(closedMs),
      alarm: this.#alarm,
      warning: this.#live.phone ?? this.#live.away ?? null,
      isYawning: this.#mouth.ms(now) >= LIMITS.yawnMs,
      yawns,
      hasPhoneCheck: now - this.#phoneHeard < LIMITS.phoneSilentMs,
      needsRest: this.events.filter(({ at }) => now - this.started - at < RESTLESS_MS).length >= RESTLESS_EVENTS,
      ms: now - this.started,
    };
  }

  /** Why nobody is being watched right now, or null when someone is. */
  #blindBecause(now) {
    if (now - this.#heard >= LIMITS.silentMs) return "silent";
    if (this.#seen === null) return now - this.started >= LIMITS.faceMs ? "face" : "start";
    // Closed eyes that left the picture are still being counted.
    const limit = this.#head.since === null ? LIMITS.faceMs : TURNED_AND_GONE_MS;
    if (now - this.#seen >= limit && this.#eyes.since === null) return "face";
    return null;
  }

  /** How this driver usually holds their head: one sample a second, none while they look away. */
  #learn({ yaw, pitch }, now) {
    if (this.#head.since !== null || now - (this.#usual.at(-1)?.now ?? -Infinity) < 1000) return;
    this.#usual.push({ now, yaw, pitch });
    if (this.#usual.length > USUAL_SAMPLES) this.#usual.shift();
  }

  /** The share of the last minute with closed eyes, once half a minute was really seen. */
  #shut() {
    const seen = this.#recent.reduce((sum, { passed }) => sum + passed, 0);
    if (seen < LIMITS.shutOverMs / 2) return 0;
    return this.#recent.reduce((sum, { passed, isClosed }) => sum + (isClosed ? passed : 0), 0) / seen;
  }

  #follow(type, since, ms, limit) {
    if (since === null) delete this.#live[type];
    else if (ms >= limit) this.#measure((this.#live[type] ??= this.#add(type, since)), ms);
  }

  #add(type, from, reason = null) {
    const event = { type, reason, at: from - this.started, ms: 0, metres: 0 };
    this.events.push(event);
    return event;
  }

  #measure(event, ms) {
    event.ms = ms;
    event.metres = this.#toMetres(ms);
  }

  #toMetres(ms) {
    return (ms / 3_600) * this.speed;
  }
}
