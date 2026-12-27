// The road at first light, as a driver sees it: through a windscreen and through their own eyelids.
// One pass draws the road, a second one looks at it with eyes that blur, see double and close.

const EYE_HEIGHT = 1.35;
const REPEAT = 600; // Metres after which the road repeats without a seam.
const FAR_LEFT = -1.62; // Where the left wheels are on the rumble strip.

const VERTEX = `#version 300 es
in vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; uniform vec2 size; out vec4 colour;`;

// Unevenness, made once and used for asphalt, grass, leaves, hills and clouds.
const GRAIN = `
float hash(vec2 p, float n) { p = mod(p, n); p = fract(p * vec2(.1234, .4562) + .37); p += dot(p, p + 45.32); return fract(p.x * p.y * 95.4); }
float noise(vec2 p, float n) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i, n), hash(i + vec2(1, 0), n), f.x), mix(hash(i + vec2(0, 1), n), hash(i + 1., n), f.x), f.y); }
float cloud(vec2 p, float n) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * noise(p * n, n); n *= 2.; a *= .5; } return s; }
void main() { vec2 p = gl_FragCoord.xy / size; colour = vec4(cloud(p, 6.), cloud(p + .31, 48.), hash(floor(p * 512.), 512.), cloud(p + .67, 16.)); }`;

const ROAD = `
uniform sampler2D grain; uniform vec2 centre; uniform float focal, yaw, roll, aside, gone, fog;
const float H = ${EYE_HEIGHT.toFixed(2)}, BEND = .00016;
const vec3 SUN = normalize(vec3(.34, .062, 1.));
const vec3 GLOW = vec3(1., .66, .46), HAZE = vec3(.79, .62, .58), AWAY = vec3(.56, .53, .6);
float line(float x, float at, float half_, float wide) { return clamp((half_ + wide * .5 - abs(x - at)) / wide, 0., 1.) * min(1., half_ * 2. / wide); }
// How much of a stretch of road is painted, exact for any distance, so far dashes blend instead of flickering.
float painted(float z, float part, float every, float wide) { float a = z - wide * .5, b = z + wide * .5; vec2 n = vec2(a, b) / every; vec2 full = floor(n) * part + min(fract(n) * every, vec2(part)); return (full.y - full.x) / wide; }
vec3 hazeAt(vec3 d) { float s = max(dot(d, SUN), 0.); return mix(mix(AWAY, HAZE, smoothstep(-.2, .9, s)), GLOW * 1.15, pow(s, 14.) * .75); }
vec3 skyAt(vec3 d) {
  float up = max(d.y, 0.) / length(d.xz), s = max(dot(d, SUN), 0.);
  vec3 c = mix(hazeAt(d), vec3(.55, .62, .66), smoothstep(0., .2, up)); c = mix(c, vec3(.27, .38, .48), smoothstep(.12, .85, up));
  vec2 q = d.xz / (up + .1); float thin = texture(grain, q * vec2(.016, .055) + .2).r * .65 + texture(grain, q * vec2(.05, .12)).a * .35;
  float veil = smoothstep(.47, .68, thin) * smoothstep(.02, .16, up);
  c = mix(c, mix(vec3(.68, .6, .62), vec3(1.25, .82, .6), pow(s, 5.)), veil * .62);
  c += vec3(1., .55, .3) * (pow(s, 60.) * .5 + pow(s, 900.) * 1.1); return c + vec3(1.6, 1.25, .8) * smoothstep(.99965, .99985, s) * 2.;
}
// Where a ray meets something that runs along the road at a distance of X from its middle.
float along(vec3 d, float X) {
  float A = BEND * d.z * d.z, B = -d.x, C = X - aside, D = B * B - 4. * A * C; if (D < 0.) return 1e9;
  float q = -.5 * (B + (B < 0. ? -1. : 1.) * sqrt(D)), a = q / A, b = abs(q) < 1e-6 ? -1. : C / q; a = a > 0. ? a : 1e9; b = b > 0. ? b : 1e9; return min(a, b);
}
void main() {
  vec2 p = (gl_FragCoord.xy - centre) / focal; p = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p;
  vec3 d = vec3(p, 1.); d.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * d.xz; d = normalize(d);
  float px = 1. / focal, turn = atan(d.x, d.z), up = d.y / length(d.xz), sunny = max(dot(d, SUN), 0.);
  vec3 haze = hazeAt(normalize(vec3(d.x, .0, d.z))), c = haze;
  if (up > -.004) c = skyAt(d);
  if (up > -.004 && up < .16) for (int i = 0; i < 4; i++) { // Hills, the furthest first.
    float n = float(i), ridge = .078 - n * .017 + (textureLod(grain, vec2(turn * (.1 + n * .05) + n * .37, .13 + n * .21), 1.).r - .5) * (.13 - n * .012) + (textureLod(grain, vec2(turn * .9 + n * .3, .7), 1.).g - .5) * .006 * n;
    vec3 hill = mix(mix(vec3(.2, .26, .27), vec3(.1, .135, .115), n / 3.), haze, .8 - n * .15 + .16 * smoothstep(.05, .0, up)); c = mix(c, hill, smoothstep(px, -px, up - ridge));
  }
  float reach = 1e4;
  if (d.y < -1e-4) {
    float t = H / -d.y; vec3 at = d * t; float x = at.x + aside - BEND * at.z * at.z, z = at.z + gone, wx = t * px, wz = t * t * px / H; reach = t;
    vec4 fine = texture(grain, vec2(x, z) / 2.), broad = texture(grain, vec2(x / 12., z / 60.)), mid = texture(grain, vec2(x, z) / 7.5);
    float near = 1. / (1. + wz * 6.);
    vec3 asphalt = vec3(.152, .15, .158) * (.8 + .34 * broad.r + .32 * (mid.a - .5));
    asphalt *= 1. + (fine.b - .5) * .62 * near + (fine.g - .5) * .5; asphalt += vec3(.1) * smoothstep(.93, 1., fine.b) * near;
    float lane = x < 1.8 ? x : x - 3.6; asphalt *= 1. - .13 * (exp(-pow((abs(lane) - .82) / .3, 2.))) + .07 * exp(-pow(lane / .25, 2.));
    asphalt *= 1. - .5 * line(x, 1.62, .012, wx) * step(.4, broad.g); // The joint between two lanes.
    float crack = smoothstep(.012, .0, abs(texture(grain, vec2(x / 5., z / 20.)).a - .5)) * smoothstep(.5, .6, broad.a); asphalt *= 1. - .45 * crack * near;
    float worn = smoothstep(.3, .56, fine.g * .55 + mid.a * .5 + .06);
    float paint_ = line(x, -1.98, .085, wx) + line(x, 5.45, .085, wx) + line(x, 1.8, .07, wx) * painted(z, 4., 12., wz);
    asphalt = mix(asphalt, vec3(.72, .71, .68) * (.82 + .3 * fine.g), clamp(paint_, 0., 1.) * mix(.55, .95, worn));
    // The rumble strip: grooves milled across the shoulder.
    float strip = clamp((.2 + wx * .5 - abs(x + 2.52)) / wx, 0., 1.), phase = fract(z / .3), blend = clamp(wz / .3, 0., 1.);
    float groove = mix(mix(.42, 1.75, smoothstep(.45, .75, phase) * smoothstep(1., .86, phase)), .86, blend); asphalt *= mix(1., groove, strip * .85);
    vec3 r = reflect(d, normalize(vec3((fine.g - .5) * .5, 1., (mid.a - .5) * .5))); float graze = pow(1. + d.y, 7.);
    asphalt += vec3(1.25, .74, .46) * pow(max(dot(normalize(r * vec3(1., .55, 1.)), SUN), 0.), 26.) * (.1 + 1.1 * graze); asphalt += haze * graze * .2;
    vec4 tuft = texture(grain, vec2(x / 1.5, z / 5.)), field = texture(grain, vec2(x / 40., z / 120.));
    vec3 grass = mix(vec3(.105, .118, .078), vec3(.27, .245, .175), smoothstep(.3, .75, field.r * .6 + tuft.g * .45)) * (.2 + 1.3 * tuft.g + .5 * (fine.g - .5)); grass += vec3(.9, .5, .28) * .16 * pow(sunny, 6.) * tuft.g;
    vec3 gravel = vec3(.25, .235, .22) * (.6 + .8 * fine.b * near + .4 * fine.g * (1. - near));
    float edge = (tuft.g - .5) * 1.1 + (field.g - .5) * 1.3, side = x < 1.8 ? -3.7 - x : x - 6.5;
    c = mix(asphalt, gravel, smoothstep(-.12, .16, side + edge * .3)); c = mix(c, grass, smoothstep(.35, .8, side + edge));
  }
  float veil = 1. - exp(-reach * (.0021 + fog * .09)); vec3 mist = mix(haze, vec3(.68, .69, .7), fog); c = reach < 1e4 ? mix(c, mist, veil) : mix(c, mist, fog * mix(.97, .8, smoothstep(.1, .8, up)));
  // Trees on both sides, further than the verge.
  for (int i = 0; i < 2; i++) {
    float X = i == 0 ? 46. : -23., t = along(d, X); if (t > 900. || t > reach || d.y * t > 13.) continue;
    float y = H + d.y * t, z = d.z * t + gone, wide = t * t * px / abs(X), lod = log2(max(1., wide / 60. * 1024.)), dense = log2(max(1., wide / 7.5 * 1024.));
    float big = textureLod(grain, vec2(z / 200., .3 + float(i) * .4), max(0., lod - 1.7)).r, leaf = textureLod(grain, vec2(z, y) / 7.5, max(0., dense)).a, twig = textureLod(grain, vec2(z, y) / 3., max(0., dense + 1.3)).g;
    float top = 1.2 + 9.5 * smoothstep(.36, .7, big) + (leaf - .5) * 2.6 + (twig - .5) * 2.2, solid = smoothstep(-.25, .25, (top - y) / (1. + t * px));
    vec3 tree = mix(vec3(.034, .044, .036), vec3(.1, .105, .07), smoothstep(.36, .74, leaf * .4 + twig * .6) * smoothstep(-1., 8., y)); tree += vec3(.5, .26, .13) * pow(sunny, 10.) * .5;
    c = mix(c, mix(tree, mist, 1. - exp(-t * (.0032 + fog * .09))), solid);
  }
  // The crash barrier on the right.
  float t = along(d, 7.1);
  if (t < 700. && t < reach && up < .02) {
    float y = H + d.y * t, z = d.z * t + gone, w = max(t * px, .004), beam = clamp((.165 + w * .5 - abs(y - .62)) / w, 0., 1.), k = (y - .455) / .33;
    float post = step(y, .62) * step(0., y) * painted(z, .1, 4., max(.02, t * t * px / 7.1)); vec3 steel = vec3(.36, .37, .39) * (.45 + .75 * pow(abs(sin(k * 6.283)), .7)) + haze * .3 * smoothstep(.8, 1., k);
    steel *= .82 + .36 * textureLod(grain, vec2(z / 12., y / 4.), max(0., log2(t * t * px / 7.1 / 12. * 1024.))).g; c = mix(c, mix(vec3(.16), mist, veil * .3), post * .9); c = mix(c, mix(steel, mist, 1. - exp(-t * (.0021 + fog * .09))), beam);
  }
  // Marker posts, one every fifty metres on both sides.
  if (up < .02) for (int i = 8; i > 0; i--) {
    float zp = (floor(gone / 50.) + float(i)) * 50. - gone; if (d.z <= 0.) break; float s = zp / d.z; if (s > reach + 1.) continue;
    float x = aside + d.x * s - BEND * zp * zp, y = H + d.y * s, w = s * px, left = clamp((.06 + w * .5 - abs(x + 4.35)) / w, 0., 1.), right = clamp((.06 + w * .5 - abs(x - 7.6)) / w, 0., 1.), tall = smoothstep(1.02 + w, 1.02 - w, y + abs(x + 4.35) * .3) * step(-.05, y);
    vec3 white = vec3(.74, .73, .72) * (.72 + .28 * smoothstep(.06, -.06, x + 4.35)); white = mix(white, vec3(.05), smoothstep(.0, w, y - .68) * smoothstep(.0, w, .9 - y)); white = mix(white, vec3(1.5, 1.4, 1.2), step(.74, y) * step(y, .85) * step(abs(x + 4.35), .03));
    c = mix(c, mix(white, mist, 1. - exp(-s * (.0021 + fog * .09))), max(left, right) * tall * min(1., .12 / w));
  }
  c = c / (1. + c * .32) * 1.12; c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), .5); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.12); colour = vec4(c, 1.);
}`;

const EYE = `
uniform sampler2D view, grain; uniform float shut, blur, twice, lift; uniform vec2 centre;
vec3 look(vec2 at) {
  if (blur < .01) return texture(view, at).rgb;
  vec3 sum = vec3(0.); float r = blur * .02, lod = blur * 4.2; vec2 shape = vec2(size.y / size.x, 1.);
  for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, s = sqrt((float(i) + .5) / 12.); sum += textureLod(view, at + vec2(cos(a), sin(a)) * s * r * shape, lod).rgb; } return sum / 12.;
}
void main() {
  vec2 at = gl_FragCoord.xy / size, off = vec2(.022, .006) * twice; vec3 c = twice < .01 ? look(at) : mix(look(at - off), look(at + off), .5);
  float x = at.x * 2. - 1., g = texture(grain, gl_FragCoord.xy / 700.).a - .5;
  // The dashboard, too close to be sharp.
  float dash = lift + .035 * (1. - x * x) + .012 * exp(-pow((x + .45) * 4., 2.)); vec3 board = vec3(.085, .09, .1) + vec3(.13, .1, .09) * smoothstep(.05, .0, abs(at.y - dash + .012)) * .6; c = mix(c, board, smoothstep(.012, -.012, at.y - dash));
  float soft = mix(.13, .065, shut), up = mix(1.3, .3, shut) - .2 * x * x * (1. - shut * .55) + g * .02, low = mix(-.36, .42, shut) + .13 * x * x * (1. - shut * .5) + g * .02;
  float lid = max(smoothstep(up - soft, up + soft, at.y), smoothstep(low + soft, low - soft, at.y));
  // Closed eyes in front of a low sun are not black.
  vec2 sun = (at - (centre / size + vec2(.1, .06))) * vec2(size.x / size.y, 1.); vec3 skin = vec3(.082, .074, .092) + vec3(.13, .055, .04) * exp(-dot(sun, sun) * 3.2) + g * .018;
  c = mix(c, skin, lid) * (1. - .16 * pow(length((at - .5) * vec2(.9, 1.)), 2.)); colour = vec4(c + (texture(grain, gl_FragCoord.xy / 512.).b - .5) * .016, 1.);
}`;

export class Scene {
  /** What the driver does, set from outside. Everything glides to these values. */
  goal = { shut: 1, blur: 0, twice: 0, aside: 0, yaw: 0, roll: 0, fog: 0 };
  /** Metres a second. */
  speed = 0;
  /** Where the end of the road is on the screen, and how high the dashboard is, from 0 to 1. */
  aim = { x: 0.5, y: 0.52, lift: 0.05 };
  fps = 60;
  isPaused = false;
  #gl; #canvas; #calm; #lost; #programs; #grain; #view; #target; #viewSize = "";
  #now = { ...this.goal };
  #aim = null; #gone = 0; #last = 0; #timer = 0; #visible = true; #quality = 1; #slow = 0;

  /** Throws when the browser has no graphics card to draw with. */
  constructor(canvas, calm, lost) {
    this.#canvas = canvas;
    this.#calm = calm;
    this.#lost = lost;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error("No WebGL 2");
    this.#gl = gl;
    canvas.addEventListener("webglcontextlost", () => lost());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // All are handed over first and asked about later, so the browser can compile them side by side.
    this.#programs = Object.fromEntries(Object.entries({ grain: GRAIN, road: ROAD, eye: EYE }).map(([name, body]) => {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + body]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.bindAttribLocation(program, 0, "corner");
      gl.linkProgram(program);
      return [name, { program, places: new Map() }];
    }));
  }

  async ready() {
    const gl = this.#gl;
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    for (const { program } of Object.values(this.#programs)) {
      while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) && !gl.isContextLost()) await new Promise((next) => setTimeout(next, 30));
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Shader: ${gl.getProgramInfoLog(program)} ${gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s))}`);
    }
    this.#target = gl.createFramebuffer();
    this.#grain = this.#texture(1024, 1024, gl.REPEAT);
    this.#into(this.#grain, 1024, 1024);
    this.#draw("grain", { size: [1024, 1024] });
    gl.bindTexture(gl.TEXTURE_2D, this.#grain);
    gl.generateMipmap(gl.TEXTURE_2D);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.#view = this.#texture(4, 4, gl.CLAMP_TO_EDGE);
    new IntersectionObserver(([entry]) => { this.#visible = entry.isIntersecting; this.wake(); }).observe(this.#canvas);
    new ResizeObserver(() => this.wake()).observe(this.#canvas);
    document.addEventListener("visibilitychange", () => this.wake());
  }

  /** Someone who asked for less motion gets a new picture only when something changed. Call this then. */
  wake() {
    if (this.#timer || !this.#view || !this.#visible || document.hidden || this.isPaused) return;
    this.#last = performance.now();
    this.#timer = requestAnimationFrame((now) => this.#frame(now));
  }

  #frame(now) {
    this.#timer = 0;
    if (!this.#visible || document.hidden || this.isPaused || this.#gl.isContextLost()) return;
    const passed = now - this.#last;
    const calm = this.#calm.matches;
    if (passed < 1000 / this.fps - 4) {
      this.#timer = requestAnimationFrame((next) => this.#frame(next));
      return;
    }
    this.#last = now;
    const step = Math.min(100, passed);
    const glide = (from, to, ms) => (calm ? to : from + (to - from) * (1 - Math.exp(-step / ms)));
    // Eyes are quick, a car is not.
    for (const [key, ms] of Object.entries({ shut: 55, blur: 160, twice: 220, aside: 520, yaw: 130, roll: 300, fog: 700 })) this.#now[key] = glide(this.#now[key], this.goal[key], ms);
    this.#aim ??= { ...this.aim };
    for (const key of ["x", "y", "lift"]) this.#aim[key] = glide(this.#aim[key], this.aim[key], 260);
    if (!calm) this.#gone = (this.#gone + (this.speed * step) / 1000) % REPEAT;
    this.#render();

    // Too slow for this device: draw fewer pixels, and give up when even that does not help.
    if (passed > 1000 / this.fps + 24) this.#slow++;
    else this.#slow = Math.max(0, this.#slow - 0.5);
    if (this.#slow > 14) {
      this.#slow = 0;
      if (this.#quality <= 0.4) return this.#lost();
      this.#quality *= 0.8;
    }
    if (!calm) this.#timer = requestAnimationFrame((next) => this.#frame(next));
  }

  #render() {
    const gl = this.#gl;
    const box = this.#canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio, 1.5) * Math.min(1, 1900 / box.width / Math.min(devicePixelRatio, 1.5)) * this.#quality;
    const [width, height] = [Math.round(box.width * scale), Math.round(box.height * scale)];
    if (!width || !height) return;
    if (this.#viewSize !== `${width} ${height}`) {
      this.#viewSize = `${width} ${height}`;
      [this.#canvas.width, this.#canvas.height] = [width, height];
      gl.deleteTexture(this.#view);
      this.#view = this.#texture(width, height, gl.CLAMP_TO_EDGE);
    }
    const { shut, blur, twice, aside, yaw, roll, fog } = this.#now;
    const size = [width, height];
    const centre = [width * this.#aim.x, height * (1 - this.#aim.y)];
    const focal = Math.max(height * 0.92, width * 0.62);
    // A car that drifts also points where it drifts.
    const heading = yaw + (this.goal.aside - aside) * 0.03;
    if (shut < 0.985) {
      this.#into(this.#view, width, height);
      this.#use(this.#grain, 0);
      this.#draw("road", { size, centre, focal, yaw: heading, roll, aside: aside * FAR_LEFT, gone: this.#gone, fog, grain: 0 });
    }
    this.#use(this.#view, 1);
    if (blur >= 0.01) gl.generateMipmap(gl.TEXTURE_2D);
    this.#into(null, width, height);
    this.#use(this.#grain, 0);
    this.#draw("eye", { size, centre, shut, blur, twice, lift: this.#aim.lift, view: 1, grain: 0 });
  }

  #draw(name, values) {
    const gl = this.#gl;
    const { program, places } = this.#programs[name];
    gl.useProgram(program);
    for (const [key, value] of Object.entries(values)) {
      if (!places.has(key)) places.set(key, gl.getUniformLocation(program, key));
      if (key === "grain" || key === "view") gl.uniform1i(places.get(key), value);
      else if (typeof value === "number") gl.uniform1f(places.get(key), value);
      else gl.uniform2fv(places.get(key), value);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #use(texture, unit) {
    this.#gl.activeTexture(this.#gl.TEXTURE0 + unit);
    this.#gl.bindTexture(this.#gl.TEXTURE_2D, texture);
  }

  #texture(width, height, wrap) {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    return texture;
  }

  #into(texture, width, height) {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, texture ? this.#target : null);
    if (texture) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
  }
}
