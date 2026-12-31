/**
 * The program inside an interactive preview page, as text: it runs in
 * the browser, with WebGL 2 and nothing loaded from anywhere. The page
 * around it is built by ./html.ts, which also documents the data.
 */

/** Per face: corner = one of the four, everything else from the instance. */
const VERTEX_SHADER = `#version 300 es
layout(location=0) in vec3 block;
layout(location=1) in uvec4 rect;
layout(location=2) in uvec4 face;
layout(location=3) in vec4 color;
uniform mat4 camera;
uniform vec3 eye;
out vec2 at;
flat out vec4 corners;
flat out vec4 paint;
flat out float sky;
const float SKY[6] = float[6](0.70, 0.86, 0.48, 1.06, 0.76, 0.94);
void main() {
  int d = int(face.y);
  int axis = d >> 1;
  vec2 uv = vec2((gl_VertexID & 1) == 0 ? rect.x : rect.z, (gl_VertexID & 2) == 0 ? rect.y : rect.w) / 16.0;
  vec3 p = block;
  p[axis] += float(face.x) / 16.0;
  p[(axis + 1) % 3] += uv.x;
  p[(axis + 2) % 3] += uv.y;
  at = uv;
  uint o = face.z;
  corners = 1.0 - 0.16 * vec4(o & 3u, (o >> 2) & 3u, (o >> 4) & 3u, o >> 6);
  paint = vec4(color.rgb, float(face.w) / 255.0);
  sky = SKY[d];
  if (color.a > 0.5) { sky = 1.0; corners = vec4(1.0); }
  gl_Position = (eye[axis] > p[axis]) == ((d & 1) == 1) ? camera * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 at;
flat in vec4 corners;
flat in vec4 paint;
flat in float sky;
out vec4 result;
void main() {
  float open = mix(mix(corners.x, corners.y, at.x), mix(corners.z, corners.w, at.x), at.y);
  vec2 width = fwidth(at);
  vec2 edge = min(at, 1.0 - at) / max(width, vec2(1e-5));
  float line = (1.0 - smoothstep(0.4, 1.2, min(edge.x, edge.y))) * clamp(0.15 / max(width.x, width.y) - 1.0, 0.0, 1.0);
  result = vec4(paint.rgb * sky * open * (1.0 - 0.14 * line), paint.a);
}`;

const PROGRAM = `
const data = JSON.parse(document.getElementById("data").textContent);
const canvas = document.querySelector("canvas");
const status = document.getElementById("status");
const layer = document.getElementById("layer");
const layerValue = document.getElementById("layer-value");
const gl = canvas.getContext("webgl2", { antialias: true });
const [minX, minY, minZ] = data.min;
const [maxX, maxY, maxZ] = data.max;
const SECTION = 4096;

async function unpack() {
  const text = atob(document.getElementById("blocks").textContent);
  const packed = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) packed[i] = text.charCodeAt(i);
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const bytes = await new Response(stream).arrayBuffer();
  // Section positions first (three int32 each), then every section's block ids.
  const n = data.sections;
  const positions = new Int32Array(bytes, 0, n * 3);
  const ids = new Uint16Array(bytes, n * 12);
  const layers = new Map();
  const byKey = new Map();
  for (let i = 0; i < n; i++) {
    const [cx, cy, cz] = positions.subarray(i * 3, i * 3 + 3);
    const section = { cx, cy, cz, ids: ids.subarray(i * SECTION, (i + 1) * SECTION) };
    byKey.set(cx + "," + cy + "," + cz, section);
    if (!layers.has(cy)) layers.set(cy, []);
    layers.get(cy).push(section);
  }
  return { byKey, layers };
}

let world = null;
let lastSection = null;
function blockAt(x, y, z) {
  if (x < minX || y < minY || z < minZ || x > maxX || y > maxY || z > maxZ) return 0;
  const cx = x >> 4, cy = y >> 4, cz = z >> 4;
  if (lastSection === null || lastSection.cx !== cx || lastSection.cy !== cy || lastSection.cz !== cz) {
    const found = world.byKey.get(cx + "," + cy + "," + cz);
    if (found === undefined) return 0;
    lastSection = found;
  }
  return lastSection.ids[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)];
}
const isSolid = (x, y, z) => (data.looks[blockAt(x, y, z)].solid ? 1 : 0);

// Faces of 24 bytes each, sorted by layer because they are made layer by layer.
const FACE_BYTES = 24;
class Faces {
  constructor() {
    this.count = 0;
    this.grow(4096);
    this.ends = [];
  }
  grow(size) {
    const next = new Uint8Array(size * FACE_BYTES);
    if (this.bytes) next.set(this.bytes);
    this.bytes = next;
    this.floats = new Float32Array(next.buffer);
  }
  add(x, y, z, box, d, look, occlusion) {
    if (this.count * FACE_BYTES === this.bytes.length) this.grow(this.count * 2);
    const at = this.count++ * FACE_BYTES;
    const axis = d >> 1, u = (axis + 1) % 3, v = (axis + 2) % 3;
    this.floats[at / 4] = x - minX;
    this.floats[at / 4 + 1] = y - minY;
    this.floats[at / 4 + 2] = z - minZ;
    const color = d === 3 ? look.top : d === 2 ? look.bottom : look.side;
    this.bytes.set([
      box[u], box[v], box[u + 3], box[v + 3],
      box[d & 1 ? axis + 3 : axis], d, occlusion, Math.round(look.alpha * 255),
      color >> 16, (color >> 8) & 255, color & 255, look.glows ? 255 : 0,
    ], at + 12);
  }
  upload() {
    this.vao = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.bytes.subarray(0, this.count * FACE_BYTES), gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    this.bytes = this.floats = null;
  }
  draw(from, to) {
    if (to <= from) return;
    const at = from * FACE_BYTES;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, FACE_BYTES, at);
    gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, FACE_BYTES, at + 12);
    gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, FACE_BYTES, at + 16);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, FACE_BYTES, at + 20);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
  }
}

// How closed each corner of a face is: 0 to 3, two bits per corner.
function occlusionAt(x, y, z, d, plane) {
  const axis = d >> 1, u = (axis + 1) % 3, v = (axis + 2) % 3;
  const cell = [x, y, z];
  if (plane === (d & 1 ? 16 : 0)) cell[axis] += d & 1 ? 1 : -1;
  const near = (du, dv) => {
    const c = cell.slice();
    c[u] += du;
    c[v] += dv;
    return isSolid(c[0], c[1], c[2]);
  };
  const left = near(-1, 0), right = near(1, 0), low = near(0, -1), high = near(0, 1);
  let packed = 0;
  for (let i = 0; i < 4; i++) {
    const across = i & 1 ? right : left, along = i & 2 ? high : low;
    const corner = across + along === 2 ? 1 : near(i & 1 ? 1 : -1, i & 2 ? 1 : -1);
    packed |= (across + along + corner) << (i * 2);
  }
  return packed;
}

const opaque = new Faces();
const clear = new Faces();
// Top faces hidden by the block above; shown where the layer slider cuts.
const cut = new Faces();

function buildLayer(y) {
  for (const section of world.layers.get(y >> 4) ?? []) {
    const x0 = section.cx * 16, z0 = section.cz * 16;
    const start = (y & 15) << 8;
    for (let i = 0; i < 256; i++) {
      const id = section.ids[start + i];
      if (id === 0) continue;
      const look = data.looks[id];
      const x = x0 + (i & 15), z = z0 + (i >> 4);
      for (const box of look.boxes) {
        for (let d = 0; d < 6; d++) {
          const axis = d >> 1, positive = d & 1;
          const plane = box[positive ? axis + 3 : axis];
          let hidden = false;
          if (plane === (positive ? 16 : 0)) {
            const step = positive ? 1 : -1;
            const other = blockAt(x + (axis === 0 ? step : 0), y + (axis === 1 ? step : 0), z + (axis === 2 ? step : 0));
            hidden = data.looks[other].solid || (other === id && look.alpha < 1);
          }
          if (hidden) {
            if (d === 3) cut.add(x, y, z, box, d, look, 0);
          } else {
            (look.alpha < 1 ? clear : opaque).add(x, y, z, box, d, look, occlusionAt(x, y, z, d, plane));
          }
        }
      }
    }
  }
  for (const faces of [opaque, clear, cut]) faces.ends[y - minY] = faces.count;
}

function compile() {
  const program = gl.createProgram();
  for (const [type, id] of [[gl.VERTEX_SHADER, "vertex"], [gl.FRAGMENT_SHADER, "fragment"]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, document.getElementById(id).textContent.trim());
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

// Camera: around a target, in blocks from the build's lowest corner.
const size = [maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1];
const radius = Math.hypot(...size) / 2;
const FIELD = (40 * Math.PI) / 180;
const VIEWS = { iso: [45, 32], south: [0, 0], north: [180, 0], east: [90, 0], west: [270, 0], top: [0, 90] };
const view = { yaw: 0, pitch: 0, distance: 1, target: [0, 0, 0] };

function lookFrom(name) {
  const [yaw, pitch] = VIEWS[name];
  view.yaw = (yaw * Math.PI) / 180;
  view.pitch = (pitch * Math.PI) / 180;
  view.target = size.map((s) => s / 2);
  // Far enough back that every corner of the build is in the picture.
  const { back, right, up } = axes();
  const high = Math.tan(FIELD / 2) * 0.92, wide = (high * canvas.clientWidth) / canvas.clientHeight;
  view.distance = 1.5;
  for (let i = 0; i < 8; i++) {
    const corner = size.map((s, a) => ((i >> a) & 1 ? s : -s) / 2);
    const needed = Math.max(Math.abs(dot(right, corner)) / wide, Math.abs(dot(up, corner)) / high);
    view.distance = Math.max(view.distance, dot(back, corner) + needed);
  }
  redraw();
}
function axes() {
  const { yaw, pitch } = view;
  const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
  const eye = view.target.map((t, i) => t + back[i] * view.distance);
  return { back, right, up, eye };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

let program = null;
let scheduled = false;
function redraw() {
  if (scheduled || program === null) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    paint();
  });
}
function paint() {
  const scale = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(canvas.clientWidth * scale));
  const height = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const { back, right, up, eye } = axes();
  const far = view.distance + radius * 4 + 10;
  const near = Math.max(0.05, view.distance - radius * 4, far / 20000);
  const fy = 1 / Math.tan(FIELD / 2), fx = (fy * height) / width;
  const a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
  const m = [];
  for (let i = 0; i < 3; i++) m.push(right[i] * fx, up[i] * fy, back[i] * a, -back[i]);
  m.push(-dot(right, eye) * fx, -dot(up, eye) * fy, -dot(back, eye) * a + b, dot(back, eye));
  gl.useProgram(program);
  gl.uniformMatrix4fv(gl.getUniformLocation(program, "camera"), false, m);
  gl.uniform3fv(gl.getUniformLocation(program, "eye"), eye);
  const top = Number(layer.value) - minY;
  opaque.draw(0, opaque.ends[top]);
  gl.enable(gl.BLEND);
  if (top < maxY - minY) cut.draw(top === 0 ? 0 : cut.ends[top - 1], cut.ends[top]);
  gl.depthMask(false);
  clear.draw(0, clear.ends[top]);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}

// Name the block under the pointer: walk its ray through the grid.
function pick(event) {
  const bounds = canvas.getBoundingClientRect();
  const { back, right, up, eye } = axes();
  const half = Math.tan(FIELD / 2);
  const px = (((event.clientX - bounds.left) / bounds.width) * 2 - 1) * half * (bounds.width / bounds.height);
  const py = (1 - ((event.clientY - bounds.top) / bounds.height) * 2) * half;
  const ray = [0, 1, 2].map((i) => right[i] * px + up[i] * py - back[i]);
  const high = [size[0], Number(layer.value) - minY + 1, size[2]];
  let enter = 0, leave = Infinity;
  for (let i = 0; i < 3; i++) {
    const s = (0 - eye[i]) / ray[i], t = (high[i] - eye[i]) / ray[i];
    enter = Math.max(enter, Math.min(s, t));
    leave = Math.min(leave, Math.max(s, t));
  }
  if (!(enter < leave)) return null;
  const cell = eye.map((e, i) => Math.min(high[i] - 1, Math.max(0, Math.floor(e + ray[i] * (enter + 1e-6)))));
  const step = ray.map(Math.sign);
  const next = ray.map((r, i) => (r === 0 ? Infinity : (cell[i] + (r > 0 ? 1 : 0) - eye[i]) / r));
  while (cell.every((c, i) => c >= 0 && c < high[i])) {
    const [x, y, z] = [cell[0] + minX, cell[1] + minY, cell[2] + minZ];
    const id = blockAt(x, y, z);
    if (id !== 0) return data.looks[id].name + " at " + x + ", " + y + ", " + z;
    const i = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    cell[i] += step[i];
    next[i] += Math.abs(1 / ray[i]);
  }
  return null;
}

function orbit(dx, dy) {
  view.yaw -= dx;
  view.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, view.pitch + dy));
  redraw();
}
function pan(dx, dy) {
  const { right, up } = axes();
  const scale = (2 * Math.tan(FIELD / 2) * view.distance) / canvas.clientHeight;
  view.target = view.target.map((t, i) => t - (right[i] * dx - up[i] * dy) * scale);
  redraw();
}
function zoom(factor) {
  view.distance = Math.max(1.5, Math.min(radius * 40 + 50, view.distance * factor));
  redraw();
}

const pointers = new Map();
const middle = () => {
  const all = [...pointers.values()];
  const x = all.reduce((sum, p) => sum + p.x, 0) / all.length;
  const y = all.reduce((sum, p) => sum + p.y, 0) / all.length;
  return { x, y, spread: Math.hypot(all[0].x - x, all[0].y - y) };
};
canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
canvas.addEventListener("pointermove", (event) => {
  if (!pointers.has(event.pointerId)) {
    if (program !== null) status.textContent = pick(event) ?? data.summary;
    return;
  }
  const before = middle();
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const after = middle();
  const dx = after.x - before.x, dy = after.y - before.y;
  if (pointers.size > 1) {
    pan(dx, dy);
    if (after.spread > 0) zoom(before.spread / after.spread);
  } else if (event.buttons & 6 || event.shiftKey) pan(dx, dy);
  else orbit(dx * 0.008, dy * 0.008);
});
for (const type of ["pointerup", "pointercancel"]) {
  canvas.addEventListener(type, (event) => pointers.delete(event.pointerId));
}
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoom(Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.004));
}, { passive: false });
canvas.addEventListener("keydown", (event) => {
  const turn = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[event.key];
  if (turn !== undefined) {
    if (event.shiftKey) pan(turn[0] * 300, turn[1] * 300);
    else orbit(turn[0], turn[1]);
  } else if (event.key === "+" || event.key === "=") zoom(0.85);
  else if (event.key === "-") zoom(1 / 0.85);
  else return;
  event.preventDefault();
});
for (const button of document.querySelectorAll("button[data-view]")) {
  button.addEventListener("click", () => lookFrom(button.dataset.view));
}
layer.addEventListener("input", () => {
  layerValue.textContent = "y ≤ " + layer.value;
  redraw();
});
new ResizeObserver(redraw).observe(canvas);

async function start() {
  if (gl === null) throw new Error("this browser has no WebGL 2");
  world = await unpack();
  let since = performance.now();
  for (let y = minY; y <= maxY; y++) {
    buildLayer(y);
    if (performance.now() - since > 40) {
      status.textContent = "Preparing " + Math.round(((y - minY + 1) / size[1]) * 100) + "%";
      await new Promise((done) => setTimeout(done));
      since = performance.now();
    }
  }
  for (const faces of [opaque, clear, cut]) faces.upload();
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  program = compile();
  lookFrom("iso");
  status.textContent = data.summary;
  document.documentElement.dataset.ready = "";
}
start().catch((error) => {
  status.textContent = "Cannot show the preview: " + error.message;
});
`;

export const VIEWER = {
  vertexShader: VERTEX_SHADER,
  fragmentShader: FRAGMENT_SHADER,
  program: PROGRAM,
} as const;
