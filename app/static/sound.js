// The page makes its own sounds, so nothing has to be loaded before an alarm can ring.
const RING_MS = 520;

export class Sound {
  #context = null;
  #out;
  #ringing = 0;

  /** Browsers only allow sound after a click, so call this from one. */
  async unlock() {
    this.#context ??= new AudioContext();
    if (!this.#out) {
      this.#out = this.#context.createDynamicsCompressor();
      this.#out.connect(this.#context.destination);
    }
    await this.#context.resume();
  }

  /** Two alternating tones with many overtones: small phone speakers can play them and they are hard to sleep through. */
  ring(isOn) {
    clearInterval(this.#ringing);
    this.#ringing = 0;
    if (!isOn) return;
    const both = () => {
      this.#tone(1040, 0, 0.24, "square", 0.9);
      this.#tone(780, 0.26, 0.24, "square", 0.9);
    };
    both();
    this.#ringing = setInterval(both, RING_MS);
  }

  /** A warning that needs no answer. */
  chime() {
    this.#tone(660, 0, 0.16, "triangle", 0.7);
    this.#tone(880, 0.18, 0.3, "triangle", 0.7);
  }

  /** It stopped watching, which someone who looks at the road has to hear. */
  lost() {
    this.#tone(440, 0, 0.18, "triangle", 0.6);
    this.#tone(294, 0.2, 0.36, "triangle", 0.6);
  }

  #tone(hertz, after, seconds, type, loud) {
    // A phone call can pause the sound. The next tone of an alarm then plays again.
    if (this.#context?.state !== "running") return void this.#context?.resume();
    const start = this.#context.currentTime + after;
    const tone = new OscillatorNode(this.#context, { type, frequency: hertz });
    const level = new GainNode(this.#context, { gain: 0 });
    // Short slopes at both ends, because a hard cut clicks.
    level.gain.linearRampToValueAtTime(loud, start + 0.012);
    level.gain.setValueAtTime(loud, start + seconds - 0.03);
    level.gain.linearRampToValueAtTime(0, start + seconds);
    level.gain.setValueAtTime(0, start);
    tone.connect(level).connect(this.#out);
    tone.start(start);
    tone.stop(start + seconds);
  }
}
