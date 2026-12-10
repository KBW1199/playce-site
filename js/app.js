import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CELL, COLORS, GROUPS, MODULES, KEY, FURNITURE, KID, ADULT, ROOMS, COMBOS, SCENES } from './data.js';

/* ---------- 기본 도구 ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const MOD = Object.fromEntries(MODULES.map(m => [m.id, m]));
const FUR = Object.fromEntries([...FURNITURE, KID, ADULT].map(f => [f.id, f]));
const isPerson = it => it.k === 'f' && (it.id === 'kid' || it.id === 'adult');
const COL = Object.fromEntries(COLORS.map(c => [c.id, c]));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 받침이 있으면 a(을·이·은), 없으면 b(를·가·는)
const josa = (w, a, b) => { const c = String(w).trim().slice(-1).charCodeAt(0) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? a : b; };
const fmt = (n, d = 2) => String(+Number(n).toFixed(d));
const lenCells = m => Math.round(m.L / 600);
const STORE = 'playce-plan-v1';
const newId = () => 'i' + Math.random().toString(36).slice(2, 9);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// 메뉴의 각 항목은 페이지 하나다. 주소의 #이름으로 그 페이지를 연다 (index.html의 페이지 전환 스크립트가 받는다)
const goPage = id => { if (location.hash === '#' + id) scrollTo(0, 0); else location.hash = id; };

// 건축 모형 재료: 흰 판과 벽, 단면 캡만 짙게. 색은 펠트에만.
const PAL = { stage: 0xefefec, floor: 0xefece6, plate: 0xdedad2, wall: 0xfbfbf9, cap: 0x2f2f2c, grid: 0x1d1d1b, furn: 0xf2f1ed, kid: 0xf6f4f0, key: 0xf3eee4, rib: 0xd9b46c, sel: 0x1d1d1b, bad: 0xcc3a26 };
const WALL_T = 0.12, CUT = 1.2, CURB = 0.1, FULL = 2.4, LIFT = 0.07;

/* ---------- 스프링 (감쇠비, 반응 시간 s) ---------- */
const SP = { move: [1, 0.3], rot: [0.82, 0.4], lift: [1, 0.2], drop: [0.72, 0.5], wall: [1, 0.45] };
function spring(s, k, target, dt, [z, resp]) {
  const w = 2 * Math.PI / resp;
  let p = s.p[k], v = s.v[k];
  v += (-w * w * (p - target) - 2 * z * w * v) * dt;
  p += v * dt;
  s.p[k] = p; s.v[k] = v;
  if (Math.abs(p - target) < 1e-4 && Math.abs(v) < 1e-3) { s.p[k] = target; s.v[k] = 0; return false; }
  return true;
}
const rubber = (x, lo, hi, dim = 1.2) => {
  const rb = o => (o * dim * 0.55) / (dim + 0.55 * Math.abs(o));
  return x < lo ? lo - rb(lo - x) : x > hi ? hi + rb(x - hi) : x;
};

/* ---------- 펠트 재질 ---------- */
function makeFeltTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * S, y = Math.random() * S, a = Math.random() * Math.PI, l = 2 + Math.random() * 7, v = Math.random() < 0.5 ? 255 : 0;
    g.strokeStyle = `rgba(${v},${v},${v},${0.07 + Math.random() * 0.12})`; g.lineWidth = 0.6 + Math.random() * 0.9;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
  return t;
}
const feltTex = makeFeltTexture();
function feltMat(hex) {
  const c = new THREE.Color(hex);
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.94, metalness: 0, sheen: 0.4, sheenRoughness: 0.8, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.35), bumpMap: feltTex, bumpScale: 0.5 });
}
function setupRenderer(r, exposure = 1, soft = false) {
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = exposure;
  r.shadowMap.enabled = true;
  // 플래너는 PCF + 반경으로 그림자 가장자리를 넓게 푼다 (PCFSoft는 radius를 무시)
  r.shadowMap.type = soft ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
}
function lightRig(r, s, envI = 0.5, sunI = 2.1, radius = 6) {
  const pm = new THREE.PMREMGenerator(r);
  s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = envI;
  s.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c4, 0.55));
  const sun = new THREE.DirectionalLight(0xfff4e6, sunI);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = radius;
  s.add(sun, sun.target);
  return { sun, pm };
}
const isoDir = (az, el) => new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
const D2R = THREE.MathUtils.degToRad;

/* ---------- 상태 ---------- */
let state = { room: { name: '놀이방', w: 4.2, d: 4.8 }, items: [] };
let selected = null;
let curColor = 'green';
let loading = true;
let appActive = false;
const view = { mode: 'iso', grid: true, keys: true, xray: false };
const find = id => state.items.find(i => i.uid === id);
const isSolid = it => !isPerson(it);

function cellsOf(it) { const L = lenCells(MOD[it.id]); return it.r % 2 === 0 ? { w: L, d: 1 } : { w: 1, d: L }; }
function rectOf(it) {
  if (it.k === 'm') { const { w, d } = cellsOf(it); return { x0: it.gx * CELL, z0: it.gz * CELL, x1: (it.gx + w) * CELL, z1: (it.gz + d) * CELL }; }
  const f = FUR[it.id]; const w = (it.r % 2 ? f.d : f.w) / 1000, d = (it.r % 2 ? f.w : f.d) / 1000;
  return { x0: it.x - w / 2, z0: it.z - d / 2, x1: it.x + w / 2, z1: it.z + d / 2 };
}
const overlap = (a, b, e = 1e-4) => a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.z0 < b.z1 - e && b.z0 < a.z1 - e;
const inside = (r, room, e = 1e-4) => r.x0 >= -e && r.z0 >= -e && r.x1 <= room.w + e && r.z1 <= room.d + e;

function validate() {
  const bad = new Set(); const solid = state.items.filter(isSolid);
  for (const it of solid) if (!inside(rectOf(it), state.room)) bad.add(it.uid);
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++)
    if (overlap(rectOf(solid[i]), rectOf(solid[j]))) { bad.add(solid[i].uid); bad.add(solid[j].uid); }
  return bad;
}
function fits(test, ignore) {
  if (!inside(rectOf(test), state.room)) return false;
  const r = rectOf(test);
  return !state.items.some(o => o.uid !== ignore && isSolid(o) && overlap(r, rectOf(o)));
}

// 나비키 홈: 끝면 가운데, 옆면 양 끝에서 300mm. 반 칸 단위 정수 좌표 + 바깥 방향.
function notches(it) {
  const L2 = lenCells(MOD[it.id]) * 2, x = it.gx * 2, z = it.gz * 2;
  return it.r % 2 === 0
    ? [[x, z + 1, -1, 0], [x + L2, z + 1, 1, 0], [x + 1, z, 0, -1], [x + 1, z + 2, 0, 1], [x + L2 - 1, z, 0, -1], [x + L2 - 1, z + 2, 0, 1]]
    : [[x + 1, z, 0, -1], [x + 1, z + L2, 0, 1], [x, z + 1, -1, 0], [x + 2, z + 1, 1, 0], [x, z + L2 - 1, -1, 0], [x + 2, z + L2 - 1, 1, 0]];
}
let keyList = [];
function computeKeys() {
  const open = new Map(), keys = [];
  for (const it of state.items) {
    if (it.k !== 'm') continue;
    for (const [x, z, nx, nz] of notches(it)) {
      const k = x + ',' + z, p = open.get(k);
      if (p && p.uid !== it.uid && p.nx === -nx && p.nz === -nz) { keys.push({ x: x / 2 * CELL, z: z / 2 * CELL, ax: nx ? 'x' : 'z' }); open.delete(k); }
      else open.set(k, { uid: it.uid, nx, nz });
    }
  }
  return keys;
}

function freeSpot(id, pref = 0) {
  const L = lenCells(MOD[id]);
  const cw = Math.floor(state.room.w / CELL + 1e-6), cd = Math.floor(state.room.d / CELL + 1e-6);
  const c = [];
  const mods = state.items.filter(i => i.k === 'm').map(rectOf);
  for (const r of [0, 1]) {
    const w = r % 2 ? 1 : L, d = r % 2 ? L : 1;
    for (let gz = 0; gz <= cd - d; gz++) for (let gx = 0; gx <= cw - w; gx++) {
      const wall = gx === 0 || gz === 0 || gx + w === cw || gz + d === cd;
      const q = { x0: gx * CELL, z0: gz * CELL, x1: (gx + w) * CELL, z1: (gz + d) * CELL };
      const touch = mods.filter(m => overlap(q, { x0: m.x0 - 0.01, z0: m.z0 - 0.01, x1: m.x1 + 0.01, z1: m.z1 + 0.01 })).length;
      c.push({ gx, gz, r, s: (wall ? 0 : 4) - Math.min(touch, 2) * 1.5 + (gz + gx) * 0.02 });
    }
  }
  c.sort((a, b) => a.s - b.s);
  for (const p of c) if (fits({ k: 'm', id, gx: p.gx, gz: p.gz, r: p.r })) return { gx: p.gx, gz: p.gz, r: p.r, ok: true };
  return { gx: 0, gz: 0, r: pref, ok: false };
}
// 사람 피규어 자리: (x0, z0)에서 나선으로 넓혀 가며 모듈·가구·다른 사람과 겹치지 않는 첫 자리
function personSpot(items, room, id, x0, z0) {
  const t = { k: 'f', id, x: x0, z: z0, r: 0 };
  for (let s = 0; s < 90; s++) {
    const a = s * 2.4, rr = s * 0.07; t.x = x0 + Math.cos(a) * rr; t.z = z0 + Math.sin(a) * rr;
    const r = rectOf(t);
    if (inside(r, room) && !items.some(o => overlap(r, rectOf(o), -0.04))) return { x: +t.x.toFixed(2), z: +t.z.toFixed(2), r: 0 };
  }
  return { x: +x0.toFixed(2), z: +z0.toFixed(2), r: 0 };
}
// 성인과 아이를 한 쌍으로: 아이를 먼저 두고 성인은 그 옆에
function peoplePair(items, room, x0, z0) {
  const kid = { uid: newId(), k: 'f', id: 'kid', ...personSpot(items, room, 'kid', x0, z0) };
  const adult = { uid: newId(), k: 'f', id: 'adult', ...personSpot([...items, kid], room, 'adult', kid.x + 0.5, kid.z + 0.05) };
  return [adult, kid];
}
function freeSpotFurn(id) {
  const f = FUR[id]; const { w: W, d: D } = state.room;
  if (FUR[id] && (id === 'kid' || id === 'adult')) return personSpot(state.items, state.room, id, W / 2, D / 2);
  const tries = [];
  for (const pass of [0, 1]) {
    for (const side of ['h', 'v']) {
      const r = (side === 'h') === (pass === 0) ? 0 : 1;
      const fw = (r ? f.d : f.w) / 1000, fd = (r ? f.w : f.d) / 1000;
      if (side === 'h') for (let x = fw / 2; x <= W - fw / 2 + 1e-6; x += 0.1) { tries.push({ x, z: fd / 2, r }); tries.push({ x, z: D - fd / 2, r: r ? 1 : 2 }); }
      else for (let z = fd / 2; z <= D - fd / 2 + 1e-6; z += 0.1) { tries.push({ x: fw / 2, z, r: r ? 3 : 0 }); tries.push({ x: W - fw / 2, z, r }); }
    }
  }
  for (const t of tries) if (fits({ k: 'f', id, ...t })) return { x: +t.x.toFixed(2), z: +t.z.toFixed(2), r: t.r };
  return { x: W / 2, z: D / 2, r: 0 };
}

function comboItems(cid, at, room) {
  const c = COMBOS.find(x => x.id === cid);
  const cw = Math.floor(room.w / CELL + 1e-6), cd = Math.floor(room.d / CELL + 1e-6);
  const ox = at ? at[0] : Math.max(0, Math.floor((cw - c.w) / 2)), oz = at ? at[1] : Math.max(0, Math.floor((cd - c.d) / 2));
  return { items: c.items.map(t => ({ uid: newId(), k: 'm', id: t.m, gx: ox + t.gx, gz: oz + t.gz, r: t.r, c: t.c })), tight: c.w > cw || c.d > cd };
}
function sceneState(sid) {
  const s = SCENES.find(x => x.id === sid), r = ROOMS.find(x => x.id === s.room);
  const st = { room: { name: r.name, w: r.w, d: r.d }, items: [] };
  const people = [];
  for (const [id, x, z, rr] of s.furn) { if (id === 'kid') people.push([x, z]); else st.items.push({ uid: newId(), k: 'f', id, x, z, r: rr }); }
  if (s.combo) st.items.push(...comboItems(s.combo, s.at, st.room).items);
  for (const [id, gx, gz, rr, c] of (s.mods || [])) st.items.push({ uid: newId(), k: 'm', id, gx, gz, r: rr, c });
  for (const [x, z] of people) st.items.push(...peoplePair(st.items, st.room, x, z));
  return st;
}
function sanitize(st) {
  const ok = st && st.room && +st.room.w > 0 && +st.room.d > 0 && Array.isArray(st.items);
  if (!ok) return null;
  const room = { name: String(st.room.name || '직접 입력').slice(0, 30), w: Math.min(15, Math.max(1.8, +st.room.w)), d: Math.min(15, Math.max(1.8, +st.room.d)) };
  const items = [];
  for (const i of st.items) {
    if (i.k === 'm' && MOD[i.id]) items.push({ uid: newId(), k: 'm', id: i.id, gx: i.gx | 0, gz: i.gz | 0, r: ((i.r | 0) % 4 + 4) % 4, c: COL[i.c] ? i.c : MOD[i.id].color });
    else if (i.k === 'f' && FUR[i.id]) items.push({ uid: newId(), k: 'f', id: i.id, x: +i.x || 0, z: +i.z || 0, r: ((i.r | 0) % 4 + 4) % 4 });
  }
  return { room, items };
}

/* ---------- 플래너 3D ---------- */
const stage = $('#stage'), viewport = $('#viewport');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  $('#loadTxt').textContent = '이 브라우저에서는 3D 화면을 열 수 없어요. 최신 크롬, 사파리, 엣지에서 열어 주세요.';
  throw e;
}
setupRenderer(renderer, 1.0, true);
const canvas = renderer.domElement;
canvas.setAttribute('aria-label', '3D 배치 화면. 모듈을 끌어 옮길 수 있습니다.');
viewport.append(canvas);
const labelR = new CSS2DRenderer();
labelR.domElement.className = 'labels';
viewport.append(labelR.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PAL.stage);
const { sun } = lightRig(renderer, scene, 0.62, 1.55, 3.2);

const roomG = new THREE.Group(), itemsG = new THREE.Group(), keysG = new THREE.Group(), marksG = new THREE.Group();
scene.add(roomG, itemsG, keysG, marksG);

/* 밝은 오크 마루: 폭 150mm 판, 길이 600~1500mm 엇갈림. 1.2m 한 장이 끊김 없이 반복된다. */
const FLOOR_TILE = 1.2;
function makeOakTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), rows = 8, rh = S / rows, px = S / FLOOR_TILE;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = [228, 214, 191];
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * px * 1.2;
    while (x < S) {
      const len = px * (0.6 + rnd() * 0.9), t = (rnd() - 0.5) * 16, warm = (rnd() - 0.5) * 8;
      const col = `rgb(${base[0] + t + warm},${base[1] + t},${base[2] + t - warm})`;
      for (const dx of [-S, 0, S]) {
        const x0 = x + dx, y0 = r * rh;
        g.fillStyle = col; g.fillRect(x0, y0, len, rh);
        for (let k = 0; k < 26; k++) { // 결: 판 길이 방향의 가는 줄
          const yy = y0 + 2 + rnd() * (rh - 4), a = 0.025 + rnd() * 0.05;
          g.strokeStyle = rnd() < 0.5 ? `rgba(120,88,52,${a})` : `rgba(255,248,232,${a})`;
          g.lineWidth = 0.6 + rnd() * 1.4; g.beginPath(); g.moveTo(x0, yy);
          g.bezierCurveTo(x0 + len * 0.3, yy + (rnd() - 0.5) * 6, x0 + len * 0.7, yy + (rnd() - 0.5) * 6, x0 + len, yy + (rnd() - 0.5) * 3); g.stroke();
        }
        g.fillStyle = 'rgba(92,70,44,0.32)'; g.fillRect(x0, y0, 1.6, rh); // 끝 이음
      }
      x += len;
    }
    g.fillStyle = 'rgba(92,70,44,0.30)'; g.fillRect(0, r * rh, S, 1.6); // 긴 이음
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const oakTex = makeOakTexture();
const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: oakTex, roughness: 0.62 });
const plateMat = new THREE.MeshStandardMaterial({ color: PAL.plate, roughness: 0.9 });
const wallMat = new THREE.MeshStandardMaterial({ color: PAL.wall, roughness: 0.95 });
const capMat = new THREE.MeshBasicMaterial({ color: PAL.cap });
const gridMat = new THREE.LineBasicMaterial({ color: 0x5b4a36, transparent: true, opacity: 0.22 });
const furnMat = new THREE.MeshStandardMaterial({ color: PAL.furn, roughness: 0.8 });
// 가구 재료: 흰 도장, 밝은 오크, 리넨, 책등(채도 낮은 중간색)
const M = {
  white: new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: 0.55 }),
  oak: new THREE.MeshStandardMaterial({ color: 0xc9ad84, roughness: 0.6 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xf1eee7, roughness: 0.95 }),
  duvet: new THREE.MeshStandardMaterial({ color: 0xdcd8cf, roughness: 0.95 }),
  sofa: new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: 0.95 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3a3936, roughness: 0.5 }),
  books: [0xd9d2c4, 0xb9b0a0, 0x8e8a82, 0xe8e3d8, 0xa7a196, 0x6f7477].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })),
};
// 사람 피규어: 건축 모형용 무광 회백색
const personMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.82 });
const keyMat = feltMat('#' + PAL.key.toString(16).padStart(6, '0'));
const ribMat = new THREE.MeshStandardMaterial({ color: PAL.rib, roughness: 0.7 });
const selMat = new THREE.MeshBasicMaterial({ color: PAL.sel });
const badMat = new THREE.MeshBasicMaterial({ color: PAL.bad });
const doorMat = new THREE.MeshBasicMaterial({ color: PAL.grid, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false });
const doorLeafMat = new THREE.MeshStandardMaterial({ color: PAL.wall, roughness: 0.7 });
const shadowMat = new THREE.ShadowMaterial({ opacity: 0.09 });

const geo = {};
const furnGeo = {};
function mkLabel(text, cls) { const d = document.createElement('div'); d.className = cls; d.textContent = text; return d; }
function disposeTree(o, keepGeo) {
  o.traverse(c => {
    if (c.element) c.element.remove();
    if (c.isMesh || c.isLineSegments) { if (!keepGeo && c.geometry && !c.geometry.userData.shared) c.geometry.dispose(); }
  });
}
function clearGroup(g, keepGeo) { for (const c of [...g.children]) { disposeTree(c, keepGeo); g.remove(c); } }

/* 방: 건축 모형처럼 흰 판 + 단면 벽. 카메라 쪽 벽은 턱만 남긴다. */
let roomKey = '', gridLines = null;
const walls = [];
function buildRoom() {
  clearGroup(roomG); walls.length = 0;
  const { w, d } = state.room, t = WALL_T, pt = 0.06;
  roomKey = w + 'x' + d;
  oakTex.repeat.set((w + 2 * t) / FLOOR_TILE, (d + 2 * t) / FLOOR_TILE);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w + 2 * t, pt, d + 2 * t), [plateMat, plateMat, floorMat, plateMat, plateMat, plateMat]);
  plate.position.set(w / 2, -pt / 2, d / 2); plate.receiveShadow = plate.castShadow = true; roomG.add(plate);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), shadowMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(w / 2, -pt - 0.001, d / 2); ground.receiveShadow = true; ground.userData.noAO = true; roomG.add(ground);
  const pts = [];
  for (let x = CELL; x < w - 1e-6; x += CELL) pts.push(x, 0.002, 0, x, 0.002, d);
  for (let z = CELL; z < d - 1e-6; z += CELL) pts.push(0, 0.002, z, w, 0.002, z);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  gridLines = new THREE.LineSegments(gg, gridMat); gridLines.visible = view.grid; roomG.add(gridLines);
  const mk = (sx, sz, x, z, ox, oz) => {
    const g = new THREE.BoxGeometry(sx, FULL, sz); g.translate(0, FULL / 2, 0);
    const m = new THREE.Mesh(g, [wallMat, wallMat, capMat, wallMat, wallMat, wallMat]);
    m.position.set(x, 0, z); m.receiveShadow = true; roomG.add(m);
    const h0 = wallTarget({ center: new THREE.Vector3(x, 0, z), out: new THREE.Vector3(ox, 0, oz) });
    const wl = { mesh: m, sx, sz, center: new THREE.Vector3(x, 0, z), out: new THREE.Vector3(ox, 0, oz), s: { p: { h: h0 }, v: { h: 0 } } };
    m.scale.y = h0 / FULL; walls.push(wl);
  };
  mk(w + 2 * t, t, w / 2, -t / 2, 0, -1); mk(w + 2 * t, t, w / 2, d + t / 2, 0, 1);
  mk(t, d, -t / 2, d / 2, -1, 0); mk(t, d, w + t / 2, d / 2, 1, 0);
  const lw = new CSS2DObject(mkLabel(fmt(w) + ' m', 'lbl dim')); lw.position.set(w / 2, 0, d + 0.42); roomG.add(lw);
  const ld = new CSS2DObject(mkLabel(fmt(d) + ' m', 'lbl dim')); ld.position.set(-0.5, 0, d / 2); roomG.add(ld);
  const s = Math.max(w, d);
  sun.position.set(w / 2 - s * 0.7 - 1, s * 1.5 + 4, d / 2 - s * 0.35 - 1); sun.target.position.set(w / 2, 0, d / 2);
  const c = sun.shadow.camera, e = s * 0.85 + 1.5;
  c.left = -e; c.right = e; c.top = e; c.bottom = -e; c.near = 0.5; c.far = s * 6 + 24; c.updateProjectionMatrix();
}
const _v = new THREE.Vector3();
function wallTarget(wl) {
  if (view.mode === 'plan' || !camera) return CUT;
  _v.copy(camera.position).sub(wl.center).setY(0).normalize();
  if (_v.dot(wl.out) > 0.15) return CURB;
  return view.mode === 'kid' ? FULL : CUT;
}

/* 사람 피규어: 성인 170cm(머리 = 키의 1/7.5, 다리 0.47H), 아이 105cm(머리 = 1/5.2, 다리 0.43H).
   단위 m. torso는 [반지름, 높이] 회전 단면, 몸 두께는 dz 배율. */
const BODY = {
  adult: { head: [0.078, 0.112, 0.094], headY: 1.588, neck: [0.048, 1.42, 1.5], dz: 0.62,
    torso: [[0, 0.79], [0.15, 0.81], [0.172, 0.9], [0.148, 1.04], [0.166, 1.2], [0.192, 1.35], [0.13, 1.42], [0.05, 1.445], [0, 1.45]],
    leg: { x: 0.086, top: 0.84, r0: 0.074, r1: 0.044 }, foot: [0.085, 0.06, 0.24, 0.028],
    arm: { x: 0.198, y: 1.37, len: 0.6, r0: 0.046, r1: 0.031, tilt: 0.07, hand: 0.042 } },
  kid: { head: [0.076, 0.1, 0.088], headY: 0.95, neck: [0.034, 0.8, 0.87], dz: 0.74,
    torso: [[0, 0.44], [0.1, 0.46], [0.116, 0.52], [0.118, 0.62], [0.116, 0.7], [0.122, 0.765], [0.08, 0.815], [0.034, 0.835], [0, 0.84]],
    leg: { x: 0.056, top: 0.5, r0: 0.05, r1: 0.035 }, foot: [0.062, 0.045, 0.16, 0.02],
    arm: { x: 0.124, y: 0.78, len: 0.37, r0: 0.033, r1: 0.025, tilt: 0.1, hand: 0.029 } },
};
const personGeo = {};
function personParts(id) {
  if (personGeo[id]) return personGeo[id];
  const b = BODY[id], parts = [];
  const add = (gm, x, y, z, rz = 0, sz = 1) => { gm.userData.shared = true; parts.push({ gm, x, y, z, rz, sz }); };
  add(new THREE.SphereGeometry(1, 28, 20).scale(...b.head), 0, b.headY, 0);
  add(new THREE.CylinderGeometry(b.neck[0], b.neck[0] * 1.1, b.neck[2] - b.neck[1], 16), 0, (b.neck[1] + b.neck[2]) / 2, 0);
  add(new THREE.LatheGeometry(b.torso.map(([r, y]) => new THREE.Vector2(r, y)), 32), 0, 0, 0, 0, b.dz);
  const L = b.leg, lh = L.top - 0.05;
  const leg = new THREE.CylinderGeometry(L.r0, L.r1, lh, 16); leg.translate(0, 0.05 + lh / 2, 0);
  for (const s of [-1, 1]) add(leg, s * L.x, 0, 0);
  const [fw, fh, fd, fr] = b.foot, foot = new RoundedBoxGeometry(fw, fh, fd, 2, fr); foot.translate(0, fh / 2, fd * 0.22);
  for (const s of [-1, 1]) add(foot, s * L.x, 0, 0);
  const A = b.arm, arm = new THREE.CylinderGeometry(A.r0, A.r1, A.len, 14); arm.translate(0, -A.len / 2, 0);
  const hand = new THREE.SphereGeometry(A.hand, 14, 10).scale(0.8, 1.2, 0.9); hand.translate(0, -A.len - A.hand * 0.6, 0);
  const sh = new THREE.SphereGeometry(A.r0 * 1.15, 16, 10);
  for (const s of [-1, 1]) { add(arm, s * A.x, A.y, 0, s * A.tilt); add(hand, s * A.x, A.y, 0, s * A.tilt); add(sh, s * A.x, A.y, 0); }
  return (personGeo[id] = parts);
}
function makePerson(id) {
  const g = new THREE.Group();
  for (const p of personParts(id)) {
    const m = new THREE.Mesh(p.gm, personMat); m.position.set(p.x, p.y, p.z); m.rotation.z = p.rz; m.scale.z = p.sz;
    m.castShadow = m.receiveShadow = true; g.add(m);
  }
  return g;
}

/* 가구: 실제 치수의 단순한 제품 모형 (판재, 쿠션, 다리). 원점은 바닥 가운데, 뒤쪽은 -z. */
let fseed = 1; const frnd = () => (fseed = (fseed * 16807) % 2147483647) / 2147483647;
function bx(g, mat, w, h, d, x, y0, z, r = 0) {
  const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
function addBooks(g, x0, x1, y0, hMax, z0, d) {
  const list = []; let x = x0 + 0.01;
  while (x < x1 - 0.03) {
    if (frnd() < 0.12) { x += 0.04 + frnd() * 0.08; continue; } // 빈 칸
    const w = 0.018 + frnd() * 0.03; if (x + w > x1 - 0.01) break;
    list.push({ x: x + w / 2, w, h: Math.min(hMax - 0.03, 0.17 + frnd() * 0.12), d: d * (0.72 + frnd() * 0.2), c: (frnd() * M.books.length) | 0 });
    x += w + 0.002;
  }
  if (!list.length) return;
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.85 }), list.length);
  const mt = new THREE.Matrix4(), col = new THREE.Color();
  list.forEach((b, i) => {
    mt.makeScale(b.w, b.h, b.d).setPosition(b.x, y0 + b.h / 2, z0 + b.d / 2);
    im.setMatrixAt(i, mt); im.setColorAt(i, col.copy(M.books[b.c].color));
  });
  im.castShadow = im.receiveShadow = true; g.add(im);
}
function carcass(g, W, H, D, shelves, divX = []) {
  const t = 0.018, base = 0.05;
  for (const s of [-1, 1]) bx(g, M.white, t, H, D, s * (W / 2 - t / 2), 0, 0);
  bx(g, M.white, W - 2 * t, t, D, 0, H - t, 0);
  bx(g, M.white, W - 2 * t, base, D - 0.04, 0, 0, 0);
  bx(g, M.white, W - 2 * t, H - base - t, 0.008, 0, base, -D / 2 + 0.004);
  for (const y of shelves) bx(g, M.white, W - 2 * t, t, D - 0.01, 0, y, 0.005);
  for (const x of divX) bx(g, M.white, t, H - base - t, D - 0.01, x, base, 0.005);
}
function makeFurniture(id) {
  const f = FUR[id], W = f.w / 1000, D = f.d / 1000, H = f.h / 1000, g = new THREE.Group();
  fseed = 11 + id.length * 97;
  if (id === 'bed') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, M.oak, 0.05, 0.1, 0.05, sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.06));
    bx(g, M.oak, W, 0.15, D, 0, 0.1, 0, 0.01);
    bx(g, M.oak, W, 0.82, 0.04, 0, 0.1, -D / 2 + 0.02, 0.012);
    bx(g, M.linen, W - 0.04, 0.2, D - 0.07, 0, 0.25, 0.02, 0.05);
    bx(g, M.linen, 0.6, 0.11, 0.36, 0, 0.42, -D / 2 + 0.28, 0.05);
    bx(g, M.duvet, W + 0.02, 0.07, D * 0.6, 0, 0.42, D / 2 - D * 0.3 - 0.01, 0.03);
  } else if (id === 'shelf') {
    const s = [0.43, 0.81]; carcass(g, W, H, D, s);
    for (const y of [0.05, ...s.map(v => v + 0.018)]) addBooks(g, -W / 2 + 0.018, W / 2 - 0.018, y, 0.36, -D / 2 + 0.012, D - 0.04);
  } else if (id === 'lowshelf') {
    carcass(g, W, H, D, [0.31], [0]);
    addBooks(g, -W / 2 + 0.018, -0.009, 0.05, 0.25, -D / 2 + 0.012, D - 0.04);
    addBooks(g, 0.009, W / 2 - 0.018, 0.328, 0.25, -D / 2 + 0.012, D - 0.04);
    bx(g, M.oak, W / 2 - 0.08, 0.2, D - 0.06, W / 4, 0.05, 0.01, 0.01); // 수납 바구니
    bx(g, M.oak, W / 2 - 0.08, 0.2, D - 0.06, -W / 4, 0.328, 0.01, 0.01);
  } else if (id === 'sofa') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, M.dark, 0.04, 0.08, 0.04, sx * (W / 2 - 0.08), 0, sz * (D / 2 - 0.08));
    bx(g, M.sofa, W, 0.2, D, 0, 0.08, 0, 0.04);
    for (const s of [-1, 1]) bx(g, M.sofa, 0.18, 0.4, D, s * (W / 2 - 0.09), 0.26, 0, 0.06);
    const cw = (W - 0.36) / 2;
    for (const s of [-1, 1]) bx(g, M.sofa, cw - 0.01, 0.16, D - 0.22, s * cw / 2, 0.27, 0.1, 0.06);
    bx(g, M.sofa, W - 0.36, 0.52, 0.2, 0, 0.27, -D / 2 + 0.11, 0.07);
  } else if (id === 'desk') {
    bx(g, M.oak, W, 0.025, D, 0, H - 0.025, 0, 0.004);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, M.white, 0.035, H - 0.025, 0.035, sx * (W / 2 - 0.04), 0, sz * (D / 2 - 0.04));
    bx(g, M.white, W - 0.12, 0.08, 0.018, 0, H - 0.13, -D / 2 + 0.05);
  } else if (id === 'table') {
    bx(g, M.oak, W, 0.028, D, 0, H - 0.028, 0, 0.012);
    const leg = new THREE.CylinderGeometry(0.022, 0.02, H - 0.028, 16);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const m = new THREE.Mesh(leg, M.white); m.position.set(sx * (W / 2 - 0.09), (H - 0.028) / 2, sz * (D / 2 - 0.09)); m.castShadow = true; g.add(m);
    }
  } else {
    if (!furnGeo[id]) { furnGeo[id] = new RoundedBoxGeometry(W, H, D, 3, 0.025); furnGeo[id].userData.shared = true; }
    const m = new THREE.Mesh(furnGeo[id], furnMat); m.position.y = H / 2; m.castShadow = m.receiveShadow = true; g.add(m);
  }
  return g;
}

const objs = new Map();
let dropIds = new Set(), dropAll = false;
function makeObj(it) {
  const g = new THREE.Group(); g.userData.uid = it.uid;
  const o = { obj: g, kind: it.k + it.id, c: it.c, mat: null, num: null, held: null, wait: 0 };
  if (it.k === 'm') {
    const m = MOD[it.id];
    o.mat = feltMat(COL[it.c].hex); setXray(o.mat);
    const shell = new THREE.Mesh(geo[it.id].shell, o.mat); shell.castShadow = shell.receiveShadow = true; g.add(shell);
    if (geo[it.id].ribs) { const rb = new THREE.Mesh(geo[it.id].ribs, ribMat); rb.visible = view.xray; rb.userData.rib = true; g.add(rb); }
    o.num = new CSS2DObject(mkLabel(String(m.no), 'lbl num')); o.num.position.set(0, m.H / 1000 + 0.05, 0); o.num.visible = view.mode === 'plan'; g.add(o.num);
  } else if (isPerson(it)) {
    g.add(makePerson(it.id));
  } else if (it.id === 'door') {
    const arc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 36, 0, Math.PI / 2), doorMat); arc.rotation.x = Math.PI / 2; arc.position.set(-0.45, 0.004, -0.45); g.add(arc);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 0.9), doorLeafMat); leaf.position.set(-0.43, 0.02, 0); leaf.castShadow = true; g.add(leaf);
    o.lbl = new CSS2DObject(mkLabel('문', 'lbl')); o.lbl.position.set(0, 0.1, 0); g.add(o.lbl);
  } else {
    const f = FUR[it.id];
    g.add(makeFurniture(it.id));
    o.lbl = new CSS2DObject(mkLabel(f.name, 'lbl')); o.lbl.position.set(0, f.h / 1000 + 0.12, 0); g.add(o.lbl);
  }
  if (o.lbl) o.lbl.visible = view.mode === 'plan';
  return o;
}
function setXray(mat) { mat.transparent = view.xray; mat.opacity = view.xray ? 0.2 : 1; mat.depthWrite = !view.xray; mat.needsUpdate = true; }
function removeObj(id) { const o = objs.get(id); if (!o) return; disposeTree(o.obj, false); itemsG.remove(o.obj); o.mat?.dispose(); objs.delete(id); }
function targetOf(it) {
  if (it.k === 'm') { const { w, d } = cellsOf(it); return { x: (it.gx + w / 2) * CELL, z: (it.gz + d / 2) * CELL }; }
  return { x: it.x, z: it.z };
}
function place(o, it, fresh, idx) {
  const t = targetOf(it);
  o.tx = t.x; o.tz = t.z;
  if (fresh) {
    o.r = it.r; o.trot = -it.r * Math.PI / 2;
    const drop = !reduced && (dropIds.has(it.uid) || dropAll);
    o.s = { p: { x: t.x, z: t.z, y: drop ? 0.7 : 0, r: o.trot }, v: { x: 0, z: 0, y: 0, r: 0 } };
    o.dropping = drop; o.wait = drop && dropAll ? idx * 0.06 : 0;
    o.obj.visible = !o.wait;
    o.obj.position.set(o.s.p.x, o.s.p.y, o.s.p.z); o.obj.rotation.y = o.trot;
  } else if (o.r !== it.r) {
    let dl = ((it.r - o.r) % 4 + 4) % 4; if (dl === 3) dl = -1; if (dl === 2) dl = 2;
    o.trot -= dl * Math.PI / 2; o.r = it.r;
  }
}
function frameGeo(w, d, t) {
  const o = 0.035, W = w / 2 + o, D = d / 2 + o, iw = W - t, id = D - t;
  const s = new THREE.Shape(); s.moveTo(-W, -D); s.lineTo(W, -D); s.lineTo(W, D); s.lineTo(-W, D); s.lineTo(-W, -D);
  const h = new THREE.Path(); h.moveTo(-iw, -id); h.lineTo(-iw, id); h.lineTo(iw, id); h.lineTo(iw, -id); h.lineTo(-iw, -id); s.holes.push(h);
  return new THREE.ShapeGeometry(s);
}

function sync() {
  if (loading) return;
  if (roomKey !== state.room.w + 'x' + state.room.d) { buildRoom(); setView(view.mode); }
  const bad = validate(), seen = new Set();
  let fresh = 0;
  for (const it of state.items) {
    seen.add(it.uid);
    let o = objs.get(it.uid), isNew = false;
    if (o && o.kind !== it.k + it.id) { removeObj(it.uid); o = null; }
    if (!o) { o = makeObj(it); objs.set(it.uid, o); itemsG.add(o.obj); isNew = true; }
    if (o.mat && o.c !== it.c) { const c = new THREE.Color(COL[it.c].hex); o.mat.color.copy(c); o.mat.sheenColor.copy(c.clone().lerp(new THREE.Color(0xffffff), 0.35)); o.c = it.c; }
    if (o.mat) o.mat.emissive.set(bad.has(it.uid) ? 0x5a0a00 : 0x000000);
    place(o, it, isNew, isNew && it.k === 'm' ? fresh++ : 0);
  }
  dropIds.clear(); dropAll = false;
  for (const id of [...objs.keys()]) if (!seen.has(id)) removeObj(id);
  clearGroup(marksG);
  for (const it of state.items) {
    const sel = it.uid === selected, b = bad.has(it.uid);
    if (!sel && !b) continue;
    const r = rectOf(it), m = new THREE.Mesh(frameGeo(r.x1 - r.x0, r.z1 - r.z0, b && !sel ? 0.03 : 0.04), b ? badMat : selMat);
    m.rotation.x = -Math.PI / 2; m.position.set((r.x0 + r.x1) / 2, 0.006, (r.z0 + r.z1) / 2); marksG.add(m);
  }
  keyList = computeKeys();
  clearGroup(keysG, true);
  if (view.keys) for (const k of keyList) {
    const m = new THREE.Mesh(geo.key.key, keyMat); m.position.set(k.x, 0.0006, k.z); m.rotation.y = k.ax === 'x' ? 0 : Math.PI / 2; m.castShadow = m.receiveShadow = true; keysG.add(m);
  }
  renderStats(bad); renderSelCard(bad);
  lastBad = bad; renderPlan();
  $('#emptyHint').hidden = state.items.some(i => i.k === 'm');
  needs = true;
}

/* 카메라: 기본은 정투영 아이소 (건축 축측도) */
const persp = new THREE.PerspectiveCamera(60, 1, 0.08, 80);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 140);
let camera = ortho, controls = null, needs = true;
const ISO = isoDir(D2R(38), D2R(34));

/* 후처리: 화면 공간 AO(GTAO)로 모듈 밑, 벽 모서리, 가구 사이에 접촉 그림자를 넣는다.
   카메라가 바뀌면 GTAO 셰이더의 투영 정의가 달라지므로 다시 만든다. */
let composer = null, gtao = null;
// 그림자 받이 바닥처럼 AO에 끼면 벽 바깥에 헤일로를 만드는 것은 법선·깊이 패스에서 뺀다 (userData.noAO)
class RoomAOPass extends GTAOPass {
  overrideVisibility() { super.overrideVisibility(); this.scene.traverse(o => { if (o.userData.noAO) o.visible = false; }); }
}
function buildComposer() {
  const w = Math.max(1, viewport.clientWidth), h = Math.max(1, viewport.clientHeight), pr = renderer.getPixelRatio();
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); gtao?.dispose(); }
  const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new RoomAOPass(scene, camera, w * pr, h * pr);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 1;
  const small = w < 700;
  gtao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.6, thickness: 1.2, scale: 1.25, samples: small ? 12 : 16, distanceFallOff: 1, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 7, radiusExponent: 1.5, rings: 2, samples: small ? 12 : 16 });
  gtao.enabled = !view.xray;
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
  composer.setSize(w, h);
}
function draw() { if (!viewport.clientWidth) return; if (composer) composer.render(); else renderer.render(scene, camera); }

/* 아이소 화면 맞춤: 바닥판과 보이는 벽 높이(뒤 벽 CUT, 앞 벽 CURB)를 카메라 좌표로 옮겨
   그 상자의 가운데가 화면 가운데에 오도록 절두체를 잡는다. 카메라가 목표를 본 뒤에 불러야 한다. */
function fitOrtho() {
  const vw = viewport.clientWidth, vh = viewport.clientHeight; if (!vw || !vh) return;
  const a = vw / vh;
  ortho.updateMatrixWorld(true);
  const inv = ortho.matrixWorldInverse, { w, d } = state.room, t = WALL_T;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const add = (x, y, z) => { _v.set(x, y, z).applyMatrix4(inv); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); };
  for (const x of [-t, w + t]) for (const z of [-t, d + t]) add(x, -0.06, z);
  if (view.mode !== 'plan') for (const wl of walls) {
    const h = wallTarget(wl), { x, z } = wl.center;
    for (const sx of [-wl.sx / 2, wl.sx / 2]) for (const sz of [-wl.sz / 2, wl.sz / 2]) add(x + sx, h, z + sz);
  }
  const pad = view.mode === 'plan' ? 0.7 : 0.5;
  const hw = (x1 - x0) / 2 + pad, hh = (y1 - y0) / 2 + pad;
  const half = Math.max(hh, hw / a), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  ortho.left = cx - half * a; ortho.right = cx + half * a; ortho.top = cy + half; ortho.bottom = cy - half;
  ortho.updateProjectionMatrix();
}
function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h); labelR.setSize(w, h); composer?.setSize(w, h);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  if (camera === ortho) fitOrtho();
  needs = true;
}
function makeControls() {
  if (controls) controls.dispose();
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.1;
  controls.addEventListener('change', () => { needs = true; });
  controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
}
function setView(mode) {
  view.mode = mode;
  const { w, d } = state.room, cx = w / 2, cz = d / 2;
  if (mode === 'plan' || mode === 'iso') {
    camera = ortho; ortho.zoom = 1; ortho.up.set(0, 1, 0);
    const tgt = new THREE.Vector3(cx, mode === 'plan' ? 0 : 0.3, cz);
    if (mode === 'plan') ortho.position.set(cx, 60, cz + 0.0001); else ortho.position.copy(tgt).addScaledVector(ISO, 60);
    ortho.lookAt(tgt);
    makeControls(); controls.target.copy(tgt); controls.minZoom = 0.5; controls.maxZoom = 6; controls.zoomToCursor = true;
    if (mode === 'plan') { controls.enableRotate = false; controls.screenSpacePanning = true; }
    else { controls.maxPolarAngle = Math.PI * 0.46; controls.minPolarAngle = Math.PI * 0.12; }
  } else {
    camera = persp; persp.fov = 62; persp.updateProjectionMatrix();
    persp.position.set(Math.min(0.45, w * 0.12), 0.95, d - Math.min(0.45, d * 0.12));
    makeControls(); controls.target.set(cx, 0.45, cz); controls.maxPolarAngle = Math.PI * 0.62; controls.minDistance = 0.4; controls.maxDistance = Math.hypot(w, d);
  }
  // OrbitControls는 만들 때 원점을 보도록 카메라를 돌려 놓으므로, 목표를 다시 보게 한 뒤에 화면을 맞춘다
  controls.update(); buildComposer(); resize();
  for (const o of objs.values()) { if (o.num) o.num.visible = mode === 'plan'; if (o.lbl) o.lbl.visible = mode === 'plan'; }
  $$('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === mode)));
  needs = true;
}
new ResizeObserver(resize).observe(viewport);

function animate(dt) {
  let busy = false;
  const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
  for (const o of objs.values()) {
    if (!o.s) continue;
    if (o.wait > 0) { o.wait -= dt; busy = true; if (o.wait > 0) continue; o.obj.visible = true; }
    for (let i = 0; i < n; i++) {
      if (o.held) { o.s.p.x = o.held.x; o.s.p.z = o.held.z; }
      else { busy = spring(o.s, 'x', o.tx, h, SP.move) | busy; busy = spring(o.s, 'z', o.tz, h, SP.move) | busy; }
      const yb = spring(o.s, 'y', o.held ? LIFT : 0, h, o.dropping ? SP.drop : SP.lift); busy = yb | busy;
      if (!yb && !o.held) o.dropping = false;
      busy = spring(o.s, 'r', o.trot, h, SP.rot) | busy;
    }
    if (o.held) busy = true;
    o.obj.position.set(o.s.p.x, Math.max(0, o.s.p.y), o.s.p.z); o.obj.rotation.y = o.s.p.r;
  }
  for (const wl of walls) {
    const tg = wallTarget(wl);
    let b = false; for (let i = 0; i < n; i++) b = spring(wl.s, 'h', tg, h, SP.wall) || b;
    if (b || wl.mesh.scale.y !== wl.s.p.h / FULL) { wl.mesh.scale.y = Math.max(0.01, wl.s.p.h / FULL); busy = busy || b; }
  }
  return busy;
}
let lastT = performance.now(), plannerVisible = true;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000)); lastT = t;
  const sr = stage.getBoundingClientRect(), near = sr.width > 0 && sr.bottom > -120 && sr.top < innerHeight + 120;   // 다른 페이지에 있으면(크기 0) 쉰다
  if (near && !plannerVisible) {
    needs = true;
    // 화면 밖에 있는 동안 벽은 움직이지 않았다: 들어올 때 이미 제 높이로 둔다
    for (const wl of walls) { wl.s.p.h = wallTarget(wl); wl.s.v.h = 0; wl.mesh.scale.y = Math.max(0.01, wl.s.p.h / FULL); }
  }
  plannerVisible = near;
  if (!plannerVisible && !document.fullscreenElement) return;
  const moved = controls ? controls.update() : false;
  const anim = animate(dt);
  if (moved || needs || anim) { draw(); labelR.render(scene, camera); needs = false; }
}

/* 휠은 페이지 스크롤이 먼저. Ctrl/⌘ + 휠이나 트랙패드 핀치일 때만 확대 */
let wheelHintT = 0;
canvas.addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey || document.fullscreenElement) return;
  e.stopImmediatePropagation();
  const now = performance.now();
  if (now - wheelHintT > 4000) { wheelHintT = now; toast(navigator.platform.includes('Mac') ? '확대하려면 ⌘를 누른 채 스크롤하세요' : '확대하려면 Ctrl을 누른 채 스크롤하세요'); }
}, { passive: true });

/* ---------- 조작: 1:1로 따라오고, 놓으면 칸으로 스프링 ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitV = new THREE.Vector3();
function setRay(e) { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
function pick() {
  for (const h of ray.intersectObjects(itemsG.children, true)) {
    if (!h.object.visible || h.object.userData.rib) continue;
    let o = h.object; while (o && !o.userData.uid) o = o.parent;
    if (o) return o.userData.uid;
  }
  return null;
}
const floorHit = () => (ray.ray.intersectPlane(floorPlane, hitV) ? hitV : null);
let drag = null, down = null, hoverEv = null;

canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 || loading) return;
  setRay(e); const id = pick();
  down = { x: e.clientX, y: e.clientY, id, sy: e.clientY, touch: e.pointerType === 'touch' };
  if (!id) return;
  const p = floorHit(), o = objs.get(id);
  drag = { id, ox: p ? p.x - o.s.p.x : 0, oz: p ? p.z - o.s.p.z : 0, moved: false, t: performance.now() };
  o.held = { x: o.s.p.x, z: o.s.p.z }; o.s.v.x = o.s.v.z = 0;
  controls.enabled = false; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing';
  if (selected !== id) { selected = id; sync(); } else needs = true;
});
canvas.addEventListener('pointermove', e => {
  if (!drag) {
    if (down && down.touch && !down.id && e.isPrimary) { scrollBy(0, down.sy - e.clientY); down.sy = e.clientY; return; }
    if (e.pointerType === 'mouse' && !e.buttons && !loading) {
      if (!hoverEv) requestAnimationFrame(() => { setRay(hoverEv); canvas.style.cursor = pick() ? 'grab' : ''; hoverEv = null; });
      hoverEv = e;
    }
    return;
  }
  setRay(e); const p = floorHit(), it = find(drag.id), o = objs.get(drag.id); if (!p || !it || !o) return;
  const r0 = rectOf(it), hw = (r0.x1 - r0.x0) / 2, hd = (r0.z1 - r0.z0) / 2, slack = it.k === 'm' ? CELL : 0.4;
  const cx = rubber(p.x - drag.ox, hw - slack, state.room.w - hw + slack), cz = rubber(p.z - drag.oz, hd - slack, state.room.d - hd + slack);
  const now = performance.now(), dts = Math.max(0.008, (now - drag.t) / 1000); drag.t = now;
  o.s.v.x = o.s.v.x * 0.4 + ((cx - o.held.x) / dts) * 0.6; o.s.v.z = o.s.v.z * 0.4 + ((cz - o.held.z) / dts) * 0.6;
  o.held.x = cx; o.held.z = cz;
  if (it.k === 'm') {
    const { w, d } = cellsOf(it), cw = Math.ceil(state.room.w / CELL - 1e-6), cd = Math.ceil(state.room.d / CELL - 1e-6);
    const gx = Math.min(cw - w + 1, Math.max(-1, Math.round(cx / CELL - w / 2))), gz = Math.min(cd - d + 1, Math.max(-1, Math.round(cz / CELL - d / 2)));
    if (gx !== it.gx || gz !== it.gz) { it.gx = gx; it.gz = gz; drag.moved = true; sync(); }
  } else {
    const x = +Math.min(state.room.w + 0.4, Math.max(-0.4, Math.round(cx / 0.05) * 0.05)).toFixed(2);
    const z = +Math.min(state.room.d + 0.4, Math.max(-0.4, Math.round(cz / 0.05) * 0.05)).toFixed(2);
    if (x !== it.x || z !== it.z) { it.x = x; it.z = z; drag.moved = true; sync(); }
  }
  needs = true;
});
function endPointer(e) {
  if (drag) {
    const o = objs.get(drag.id);
    if (o) { o.held = null; if (performance.now() - drag.t > 80) { o.s.v.x = 0; o.s.v.z = 0; } }
    controls.enabled = true; canvas.style.cursor = 'grab'; if (drag.moved) commit(); drag = null; needs = true;
  } else if (down && !down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && selected) { selected = null; sync(); }
  down = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
document.addEventListener('pointerdown', e => { appActive = !!e.target.closest('#app'); }, true);
document.addEventListener('focusin', e => { appActive = !!e.target.closest('#app'); });

function addModule(id, color) {
  const s = freeSpot(id, 0), it = { uid: newId(), k: 'm', id, gx: s.gx, gz: s.gz, r: s.r, c: color || curColor };
  state.items.push(it); selected = it.uid; dropIds.add(it.uid); commit();
  toast(s.ok ? `${MOD[id].name}${josa(MOD[id].name, '을', '를')} 벽 쪽 빈 자리에 놓았어요. 평면에서 끌어 옮길 수 있어요.` : '빈 자리가 없어 겹친 채로 놓았어요. 평면에서 끌어 옮겨 주세요.');
}
function addFurn(id) {
  const p = freeSpotFurn(id), it = { uid: newId(), k: 'f', id, ...p };
  state.items.push(it); selected = it.uid; dropIds.add(it.uid); commit();
}
function rotateSel() {
  const it = find(selected); if (!it) return;
  if (it.k === 'm') {
    const a = cellsOf(it), cx = it.gx + a.w / 2, cz = it.gz + a.d / 2;
    it.r = (it.r + 1) % 4; const b = cellsOf(it), rnd = it.r % 2 ? Math.floor : Math.ceil;
    it.gx = rnd(cx - b.w / 2); it.gz = rnd(cz - b.d / 2);
  } else it.r = (it.r + 1) % 4;
  commit();
}
function dupSel() {
  const it = find(selected); if (!it) return;
  const c = { ...it, uid: newId() };
  if (c.k === 'm') { const s = freeSpot(c.id, c.r); c.gx = s.gx; c.gz = s.gz; c.r = s.r; }
  else { c.x = +(c.x + 0.3).toFixed(2); c.z = +(c.z + 0.3).toFixed(2); }
  state.items.push(c); selected = c.uid; dropIds.add(c.uid); commit();
}
function delSel() { if (!selected) return; state.items = state.items.filter(i => i.uid !== selected); selected = null; commit(); }
function nudge(key) {
  const it = find(selected); if (!it) return;
  const [dx, dz] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (it.k === 'm') { it.gx += dx; it.gz += dz; } else { it.x = +(it.x + dx * 0.1).toFixed(2); it.z = +(it.z + dz * 0.1).toFixed(2); }
  commit();
}
function setRoom(w, d, name) {
  state.room = { name: name || '직접 입력', w: +Math.min(15, Math.max(1.8, w)).toFixed(2), d: +Math.min(15, Math.max(1.8, d)).toFixed(2) };
  commit();
}

/* 기록 */
const hist = []; let hi = -1;
function save(s) { try { localStorage.setItem(STORE, s); } catch (e) { /* 저장 불가 환경 */ } }
function commit() {
  const s = JSON.stringify(state);
  if (hist[hi] !== s) { hist.splice(hi + 1); hist.push(s); if (hist.length > 120) hist.shift(); hi = hist.length - 1; save(s); }
  sync(); refreshPanels();
}
function restore(s) { state = JSON.parse(s); if (selected && !find(selected)) selected = null; save(s); sync(); refreshPanels(); }
function undo() { if (hi > 0) { hi--; restore(hist[hi]); toast('되돌렸어요'); } }
function redo() { if (hi < hist.length - 1) { hi++; restore(hist[hi]); } }

window.addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
  if ($('#dlg').open || !appActive) return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (palDrag && palDrag.moved) {
    if (k === 'r' || k === 'R' || k === 'ㄱ') { e.preventDefault(); toolR = (toolR + 1) % 2; if (palDrag.p) { ghost = ghostAt(palDrag.p, toolR); renderPlan(); } }
    else if (k === 'Escape') endPalDrag(null, true);
    return;
  }
  if (!selected) return;
  if (k === 'r' || k === 'R' || k === 'ㄱ') rotateSel();
  else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); delSel(); }
  else if (mod && k.toLowerCase() === 'd') { e.preventDefault(); dupSel(); }
  else if (k === 'Escape') { selected = null; sync(); }
  else if (k.startsWith('Arrow')) { e.preventDefault(); nudge(k); }
});

/* ---------- 화면 UI ---------- */
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }

function stats() {
  const mods = state.items.filter(i => i.k === 'm');
  const area = mods.reduce((s, i) => s + MOD[i.id].L * MOD[i.id].W / 1e6, 0);
  const vol = mods.reduce((s, i) => s + MOD[i.id].vol, 0);
  return { mods, area, vol, floor: state.room.w * state.room.d };
}
function renderStats(bad) {
  const s = stats(), pct = Math.round(s.area / s.floor * 100);
  $('#stats').innerHTML = `<span>모듈<b>${s.mods.length}</b></span><span>나비키<b>${keyList.length}</b></span><span>바닥<b>${fmt(s.area)}㎡</b> ${pct}%</span>` +
    (bad.size ? `<span class="bad">겹침·벽 밖 ${bad.size}</span>` : '');
}
let selSig = '';
function renderSelCard(bad) {
  const card = $('#selCard'), it = selected && find(selected);
  const sig = it ? [it.uid, it.id, it.c, bad.has(it.uid), thumbs[it.id] ? 1 : 0].join('|') : '';
  if (sig === selSig) return; selSig = sig;
  if (!it) { card.hidden = true; card.innerHTML = ''; return; }
  let h = '';
  const warn = bad.has(it.uid) ? '<small class="bad">겹침 또는 벽 밖</small>' : '';
  if (it.k === 'm') {
    const m = MOD[it.id], e = entryOf(it.id), fam = e.ids.length > 1;
    h = `${thumbs[it.id] ? `<img src="${thumbs[it.id]}" alt="">` : ''}<div class="t"><b>${esc(fam ? e.name : m.name)}</b><small>${m.L} × ${m.W} × ${m.H} mm</small>${warn}</div>${fam ? sizeSeg(e, it.id, 'data-resize') : ''}
      <div class="swatches">${COLORS.map(c => `<button type="button" class="sw" data-recolor="${c.id}" style="background:${c.hex}" aria-label="${c.name}" title="${c.name}" aria-pressed="${c.id === it.c}"></button>`).join('')}</div>`;
  } else {
    const f = FUR[it.id];
    h = `<div class="t"><b>${esc(f.name)}</b><small>${f.h ? `${f.w} × ${f.d} × ${f.h} mm` : `${f.w} × ${f.d} mm`}</small>${warn}</div>`;
  }
  h += `<div class="acts"><button type="button" class="icon" data-act="rot" aria-label="회전 (R)" title="회전 (R)"><svg><use href="#i-rot"/></svg></button>
    <button type="button" class="icon" data-act="dup" aria-label="복제" title="복제"><svg><use href="#i-copy"/></svg></button>
    <button type="button" class="icon" data-act="del" aria-label="삭제" title="삭제 (Delete)"><svg><use href="#i-del"/></svg></button></div>`;
  card.innerHTML = h; card.hidden = false;
}
$('#selCard').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const it = find(selected); if (!it) return;
  if (b.dataset.resize) { if (it.id !== b.dataset.resize) { it.id = b.dataset.resize; famPick[entryOf(it.id).key] = it.id; commit(); renderPalette(); } }
  else if (b.dataset.recolor) { it.c = b.dataset.recolor; curColor = it.c; commit(); renderCurColors(); }
  else if (b.dataset.act === 'rot') rotateSel();
  else if (b.dataset.act === 'dup') dupSel();
  else if (b.dataset.act === 'del') delSel();
});

// 탭
$$('.tab').forEach(t => t.addEventListener('click', () => {
  $$('.tab').forEach(x => x.setAttribute('aria-selected', String(x === t)));
  $$('.tab-body').forEach(b => { b.hidden = b.dataset.body !== t.dataset.tab; });
}));

// 모듈 탭
const thumbs = {}, pictos = {};
let modGroup = 'all';
function renderCurColors() {
  $('#curColors').innerHTML = COLORS.map(c => `<button type="button" class="sw" data-c="${c.id}" style="background:${c.hex}" aria-label="${c.name}" title="${c.name}" aria-pressed="${c.id === curColor}"></button>`).join('');
}
$('#curColors').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; curColor = b.dataset.c; renderCurColors(); });
const GROUP_HUE = { pass: 'var(--c-blue)', rest: 'var(--c-green)', climb: 'var(--c-orange)', hide: 'var(--c-lilac)' };
const chipsHtml = (cur) => GROUPS.map(g => `<button type="button" class="chip" data-g="${g.id}" aria-pressed="${g.id === cur}">${GROUP_HUE[g.id] ? `<i class="dot" style="background:${GROUP_HUE[g.id]}"></i>` : ''}${g.name}</button>`).join('');
const thumbHtml = (id, alt) => thumbs[id] ? `<img src="${thumbs[id]}" alt="${esc(alt)}">` : `<div class="ph" aria-hidden="true"></div>`;

// 크기만 다른 모듈(family)은 한 줄로 묶고, 안에서 크기를 고른다 (USM 구성기의 높이 고르기처럼)
const ENTRIES = [];
for (const m of MODULES) {
  if (m.family) {
    let e = ENTRIES.find(x => x.key === m.family);
    if (!e) ENTRIES.push(e = { key: m.family, name: m.family, group: m.group, ids: [] });
    e.ids.push(m.id);
  } else ENTRIES.push({ key: m.id, name: m.name, group: m.group, ids: [m.id] });
}
for (const e of ENTRIES) e.ids.sort((a, b) => MOD[a].H - MOD[b].H);
const entryOf = id => ENTRIES.find(e => e.ids.includes(id));
const famPick = {};
const pickOf = e => famPick[e.key] || e.ids[e.ids.length > 1 ? 1 : 0];
function sizeSeg(e, cur, attr) {
  return `<div class="size-seg" role="group" aria-label="${esc(e.name)} 크기">${e.ids.map(id => `<button type="button" ${attr}="${id}" aria-pressed="${id === cur}" aria-label="${MOD[id].size}, 높이 ${MOD[id].H}mm">${MOD[id].size}<small>H ${MOD[id].H}</small></button>`).join('')}</div>`;
}
// 목록에서 끌어 오는 중인 모듈 (tool)과 그 방향, 평면 위 미리보기 (ghost)
let tool = null, toolR = 0, ghost = null;
function renderPalette() {
  let h = '';
  for (const g of GROUPS.filter(g => g.id !== 'all')) {
    h += `<p class="pal-group"><i class="dot" style="background:${GROUP_HUE[g.id]}"></i>${g.name}</p>`;
    for (const e of ENTRIES.filter(x => x.group === g.id)) {
      const id = pickOf(e), m = MOD[id], on = !!tool && e.ids.includes(tool.id), fam = e.ids.length > 1;
      const dims = fam ? `${m.L} × ${m.W} · H ${MOD[e.ids[0]].H}~${MOD[e.ids.at(-1)].H}` : `${m.L} × ${m.W} · H ${m.H}`;
      h += `<div class="pal${on ? ' on' : ''}${fam ? ' fam' : ''}"><button type="button" class="pal-main" data-tool="${id}" aria-pressed="${on}" title="${esc(e.name)} ${dims}">${thumbHtml(id, '')}<span><b>${esc(e.name)}</b><small>${dims}</small></span></button>${fam ? sizeSeg(e, id, 'data-size') : ''}</div>`;
    }
  }
  $('#palette').innerHTML = h;
}
$('#palette').addEventListener('click', e => {
  if (palJustDropped) { palJustDropped = false; return; }
  const s = e.target.closest('[data-size]');
  if (s) { famPick[entryOf(s.dataset.size).key] = s.dataset.size; renderPalette(); renderCatalog(); return; }
  const b = e.target.closest('[data-tool]'); if (!b || loading) return;
  addModule(b.dataset.tool);
});
// 끌어 놓기: 목록에서 평면 위로 끌어 오면 놓일 칸이 미리 보이고, 놓으면 그 칸에 놓인다
let palDrag = null, palJustDropped = false;
$('#palette').addEventListener('dragstart', e => e.preventDefault());
const dragChip = document.createElement('div'); dragChip.className = 'drag-chip'; dragChip.hidden = true; document.body.append(dragChip);
$('#palette').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-tool]'); if (!b || e.button !== 0 || loading || e.pointerType === 'touch') return;
  palDrag = { id: b.dataset.tool, sx: e.clientX, sy: e.clientY, moved: false, p: null };
});
addEventListener('pointermove', e => {
  if (!palDrag) return;
  if (!palDrag.moved) {
    if (Math.hypot(e.clientX - palDrag.sx, e.clientY - palDrag.sy) < 8) return;
    palDrag.moved = true; tool = { id: palDrag.id }; toolR = 0; appActive = true;
    dragChip.innerHTML = thumbs[palDrag.id] ? `<img src="${thumbs[palDrag.id]}" alt="">` : ''; dragChip.hidden = false;
    document.documentElement.classList.add('dragging');
  }
  dragChip.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  const b = planEl.getBoundingClientRect(), over = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
  palDrag.p = over ? planPt(e) : null;
  const g = palDrag.p ? ghostAt(palDrag.p, toolR) : null;
  dragChip.classList.toggle('over', !!g);
  if (JSON.stringify(g) !== JSON.stringify(ghost)) { ghost = g; renderPlan(); }
});
function endPalDrag(e, cancel) {
  if (!palDrag) return;
  const was = palDrag; palDrag = null;
  if (!was.moved) return;
  palJustDropped = true; setTimeout(() => { palJustDropped = false; }, 0);
  dragChip.hidden = true; document.documentElement.classList.remove('dragging');
  const g = ghost; ghost = null; tool = null;
  if (!cancel && g) {
    if (g.ok) { const it = { uid: newId(), k: 'm', id: g.id, gx: g.gx, gz: g.gz, r: g.r, c: curColor }; state.items.push(it); selected = it.uid; dropIds.add(it.uid); commit(); return; }
    toast('그 칸에는 자리가 모자라요. 빈 칸에 놓거나, 끄는 동안 R 키로 방향을 바꿔 보세요.');
  }
  renderPlan();
}
addEventListener('pointerup', e => endPalDrag(e, false));
addEventListener('pointercancel', e => endPalDrag(e, true));

// 조합 탭
function comboSvg(c, cs = 16) {
  let s = `<svg viewBox="-1 -1 ${c.w * cs + 2} ${c.d * cs + 2}" role="img" aria-label="${esc(c.name)} 배치도">`;
  for (const t of c.items) for (let i = 0; i < lenCells(MOD[t.m]); i++) {
    const x = (t.gx + (t.r % 2 ? 0 : i)) * cs, z = (t.gz + (t.r % 2 ? i : 0)) * cs;
    s += `<rect x="${x + 0.7}" y="${z + 0.7}" width="${cs - 1.4}" height="${cs - 1.4}" rx="2" fill="${COL[t.c].hex}"/>`;
  }
  return s + '</svg>';
}
$('#comboList').innerHTML = COMBOS.map(c => `<button type="button" class="combo" data-combo="${c.id}">${comboSvg(c)}<span><b>${c.name}</b><p>${c.desc} 모듈 ${c.items.length}개, ${fmt(c.w * CELL)} × ${fmt(c.d * CELL)} m</p></span></button>`).join('');
$('#comboList').addEventListener('click', e => {
  const b = e.target.closest('[data-combo]'); if (!b || loading) return;
  const r = comboItems(b.dataset.combo, null, state.room);
  state.items = state.items.filter(i => i.k !== 'm').concat(r.items); selected = null; dropAll = true; commit();
  toast(r.tight ? '공간보다 조합이 커서 일부가 벽 밖으로 나갔어요.' : `${COMBOS.find(c => c.id === b.dataset.combo).name} 배치를 놓았어요`);
});
$('#clearMods').addEventListener('click', () => { state.items = state.items.filter(i => i.k !== 'm'); selected = null; commit(); });

// 공간 탭
$('#furnList').innerHTML = FURNITURE.map(f => `<button type="button" class="chip furn" data-furn="${f.id}">${f.name}</button>`).join('');
$('#furnList').addEventListener('click', e => { const b = e.target.closest('[data-furn]'); if (b && !loading) addFurn(b.dataset.furn); });
$('#clearFurn').addEventListener('click', () => { state.items = state.items.filter(i => i.k !== 'f' || isPerson(i)); selected = null; commit(); });
for (const [id, key] of [['#roomW', 'w'], ['#roomD', 'd']]) $(id).addEventListener('change', e => {
  const v = parseFloat(e.target.value) / 100; if (!(v > 0)) { refreshPanels(); return; }
  setRoom(key === 'w' ? v : state.room.w, key === 'd' ? v : state.room.d);
});

// 구성표
function bomRows() {
  const map = new Map();
  for (const i of state.items) if (i.k === 'm') { const k = i.id + '|' + i.c; map.set(k, (map.get(k) || 0) + 1); }
  return [...map.entries()].sort().map(([k, n]) => { const [id, c] = k.split('|'); return { m: MOD[id], c: COL[c], n }; });
}
function furnCounts() {
  const map = new Map(); for (const i of state.items) if (i.k === 'f' && !isPerson(i)) map.set(i.id, (map.get(i.id) || 0) + 1);
  return [...map.entries()].map(([id, n]) => FUR[id].name + (n > 1 ? ` ${n}` : ''));
}
function bomHtml() {
  const s = stats(), rows = bomRows();
  if (!rows.length) return '<p class="note">아직 놓인 모듈이 없어요.</p>';
  return `<div class="bom"><table><tbody>${rows.map(r => `<tr><td><span class="dot" style="background:${r.c.hex}"></span>${r.m.no} ${esc(r.m.name)}<span class="muted">${r.c.name}, ${r.m.L} × ${r.m.W} × ${r.m.H}</span></td><td>${r.n}개</td></tr>`).join('')}
    <tr><td>나비키<span class="muted">${KEY.L} × ${KEY.W} × ${KEY.H}</span></td><td>${keyList.length}개</td></tr>
    <tr class="sum"><td>모듈 합계</td><td>${s.mods.length}개</td></tr></tbody></table>
    <p class="note" style="margin-top:8px">바닥 점유 ${fmt(s.area)}㎡ (공간 ${fmt(s.floor)}㎡의 ${Math.round(s.area / s.floor * 100)}%), 펠트 쉘 부피 합계 ${fmt(s.vol, 1)}L</p></div>`;
}
function bomText() {
  const s = stats(), rows = bomRows(), f = furnCounts();
  return [`[PLAYCE 배치 구성표]`, `공간: ${state.room.name} ${fmt(state.room.w)} × ${fmt(state.room.d)} m (${fmt(s.floor)}㎡)`, '',
    ...rows.map(r => `- ${r.m.no} ${r.m.name} (${r.m.L}×${r.m.W}×${r.m.H}mm), ${r.c.name} × ${r.n}`),
    `- 나비키 (${KEY.L}×${KEY.W}×${KEY.H}mm) × ${keyList.length}`, '',
    `모듈 ${s.mods.length}개, 바닥 점유 ${fmt(s.area)}㎡ (${Math.round(s.area / s.floor * 100)}%)`, f.length ? `기존 가구: ${f.join(', ')}` : ''].join('\n').trim();
}
const CODE_PREFIX = 'PLAYCE1:';
function layoutCode() {
  const plain = { room: state.room, items: state.items.map(({ uid, ...r }) => r) };
  return CODE_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(plain))));
}
function copyText(text, okMsg) {
  const fallback = () => openDialog('복사하기', `<p class="note">아래 내용을 선택해 복사해 주세요.</p><textarea readonly>${esc(text)}</textarea>`, [{ t: '닫기' }]);
  if (!navigator.clipboard) return fallback();
  navigator.clipboard.writeText(text).then(() => toast(okMsg), fallback);
}
$('#openBom').addEventListener('click', () => openDialog('배치 구성표', `${bomHtml()}<p class="note">견적 문의에 그대로 붙여 넣을 수 있어요. 배치 코드로는 다른 기기에서 같은 배치를 엽니다.</p>`,
  [{ t: '닫기' }, { t: '구성표 복사', primary: true, onClick: () => { copyText(bomText(), '구성표를 복사했어요'); } }]));
$('#copyCode').addEventListener('click', () => copyText(layoutCode(), '배치 코드를 복사했어요'));
$('#openImport').addEventListener('click', () => {
  openDialog('배치 코드 불러오기', `<p class="note">복사해 둔 배치 코드(PLAYCE1:로 시작)를 붙여 넣으세요. 지금 배치는 바뀌지만 되돌리기로 돌아올 수 있어요.</p><textarea id="importTxt" aria-label="배치 코드"></textarea><p class="note" id="importErr" style="color:var(--bad)"></p>`,
    [{ t: '취소' }, { t: '불러오기', primary: true, onClick: () => {
      try {
        const raw = $('#importTxt').value.trim().replace(/^(PLAYCE1|MOMO1):/, '');
        const st = sanitize(JSON.parse(decodeURIComponent(escape(atob(raw)))));
        if (!st) throw new Error('bad');
        state = st; selected = null; dropAll = true; commit(); setView(view.mode); toast('배치를 불러왔어요');
      } catch (err) { $('#importErr').textContent = '코드를 읽을 수 없어요. 처음부터 끝까지 그대로 붙여 넣었는지 확인해 주세요.'; return false; }
    } }]);
});

const dlg = $('#dlg');
function openDialog(title, body, buttons) {
  $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = body;
  const bb = $('#dlgBtns'); bb.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button'); el.className = 'btn ' + (b.primary ? 'btn-primary' : 'btn-quiet'); el.textContent = b.t; el.value = 'x';
    if (b.onClick) el.addEventListener('click', ev => { if (b.onClick() === false) ev.preventDefault(); });
    bb.appendChild(el);
  }
  dlg.showModal();
}

function refreshPanels() {
  const { w, d, name } = state.room;
  if (document.activeElement !== $('#roomW')) $('#roomW').value = Math.round(w * 100);
  if (document.activeElement !== $('#roomD')) $('#roomD').value = Math.round(d * 100);
  if (!roomDirty) syncRoomStep(w, d);
  const preset = ROOMS.find(r => r.w === w && r.d === d);
  $$('#spaceBar [data-room]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.room === preset?.id)));
  const cw = Math.floor(w / CELL + 1e-6), cd = Math.floor(d / CELL + 1e-6);
  $('#roomInfo').textContent = `${name}${preset ? `, ${preset.note}` : ''}`;
  $('#planInfo').textContent = `${fmt(w)} × ${fmt(d)} m, 600 그리드 ${cw} × ${cd}칸${w - cw * CELL > 0.01 || d - cd * CELL > 0.01 ? ', 회색 띠는 한 칸이 안 되는 벽 쪽 여유' : ''}`;
  $('#undoBtn').disabled = hi <= 0; $('#redoBtn').disabled = hi >= hist.length - 1;
  $('[data-tog=people]').setAttribute('aria-pressed', String(state.items.some(isPerson)));
}

// 보기 / 토글
$$('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
$$('[data-tog]').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.tog;
  if (k === 'people') {
    if (state.items.some(isPerson)) state.items = state.items.filter(i => !isPerson(i));
    else { const pr = peoplePair(state.items, state.room, state.room.w / 2 - 0.25, state.room.d / 2); pr.forEach(i => dropIds.add(i.uid)); state.items.push(...pr); toast('성인(170cm)과 아이(105cm)를 함께 세웠어요'); }
    if (selected && !find(selected)) selected = null;
    commit(); return;
  }
  view[k] = !view[k]; b.setAttribute('aria-pressed', String(view[k]));
  if (k === 'grid' && gridLines) gridLines.visible = view.grid;
  if (k === 'xray' && gtao) gtao.enabled = !view.xray;
  if (k === 'xray') for (const o of objs.values()) if (o.mat) { setXray(o.mat); o.obj.traverse(c => { if (c.userData.rib) c.visible = view.xray; }); }
  sync();
}));
$('#undoBtn').addEventListener('click', undo);
$('#redoBtn').addEventListener('click', redo);
$('#fullBtn').addEventListener('click', () => {
  const app = $('#app');
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  if (!app.requestFullscreen) { toast('이 화면에서는 크게 보기를 쓸 수 없어요'); return; }
  app.requestFullscreen().catch(() => toast('이 화면에서는 크게 보기를 쓸 수 없어요'));
});
$('#shotBtn').addEventListener('click', () => {
  if (loading) return;
  const prev = selected; selected = null; sync();
  draw(); const url = canvas.toDataURL('image/png');
  selected = prev; sync();
  openDialog('배치 이미지', `<img src="${url}" alt="현재 배치를 찍은 이미지"><p class="note">이미지를 길게 누르거나 마우스 오른쪽 버튼으로 저장할 수 있어요.</p>`, [{ t: '닫기', primary: true }]);
});

/* ---------- 평면: 600 그리드에서 고르고 놓기 (왼쪽), 3D는 오른쪽에서 따라 바뀐다 ---------- */
const planEl = $('#planSvg'), planBox = $('#planBox');
let lastBad = new Set(), pd = null;
const FURN_SHORT = { bed: '침대', shelf: '책장', lowshelf: '낮은 책장', sofa: '소파', desk: '책상', table: '테이블' };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lightHex = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255 > 0.62; };
const gridCount = () => ({ cw: Math.floor(state.room.w / CELL + 1e-6), cd: Math.floor(state.room.d / CELL + 1e-6) });

function ghostAt(p, r) {
  if (!p || !tool) return null;
  const L = lenCells(MOD[tool.id]), w = r % 2 ? 1 : L, d = r % 2 ? L : 1, { cw, cd } = gridCount();
  const gx = clamp(Math.round(p.x / CELL - w / 2), 0, Math.max(0, cw - w)), gz = clamp(Math.round(p.z / CELL - d / 2), 0, Math.max(0, cd - d));
  const t = { k: 'm', id: tool.id, gx, gz, r };
  return { ...t, ok: fits(t) };
}
function renderPlan() {
  const { w, d } = state.room, t = WALL_T, { cw, cd } = gridCount();
  const L = -0.62, T = -0.56, VW = w - L + 0.24, VH = d - T + 0.24;
  const bw = planBox.clientWidth, bh = planBox.clientHeight;
  const ppm = bw && bh ? Math.min(bw / VW, bh / VH) : 120, px = n => +(n / ppm).toFixed(4);
  const fs = px(12.5), cellPx = CELL * ppm;
  let s = `<defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="${px(6)}" height="${px(6)}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${px(6)}" stroke="rgba(29,29,27,.3)" stroke-width="${px(1)}"/></pattern></defs>`;
  s += `<rect class="pl-floor" x="0" y="0" width="${w}" height="${d}"/>`;
  if (w - cw * CELL > 0.01) s += `<rect class="pl-spare" x="${cw * CELL}" y="0" width="${w - cw * CELL}" height="${d}"/>`;
  if (d - cd * CELL > 0.01) s += `<rect class="pl-spare" x="0" y="${cd * CELL}" width="${cw * CELL}" height="${d - cd * CELL}"/>`;
  let gp = '';
  for (let i = 1; i * CELL < w - 1e-6; i++) gp += `M${+(i * CELL).toFixed(3)} 0V${d}`;
  for (let j = 1; j * CELL < d - 1e-6; j++) gp += `M0 ${+(j * CELL).toFixed(3)}H${w}`;
  s += `<path class="pl-grid" d="${gp}"/>`;
  const label = (x, y, txt, cls = '') => `<text class="pl-t ${cls}" x="${x}" y="${y}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${esc(txt)}</text>`;
  const sel = it => it.uid === selected, bad = it => lastBad.has(it.uid);
  // 가구: 빗금 = 모듈을 놓을 수 없는 자리
  for (const it of state.items) {
    if (it.k !== 'f' || isPerson(it)) continue;
    const cls = `pl-item pl-furn${sel(it) ? ' sel' : ''}${bad(it) ? ' bad' : ''}`;
    if (it.id === 'door') {
      s += `<g class="${cls}" data-uid="${it.uid}"><g transform="translate(${it.x} ${it.z}) rotate(${it.r * 90})"><path class="pl-door" d="M-0.45 -0.45 L0.45 -0.45 A0.9 0.9 0 0 1 -0.45 0.45 Z"/><path class="pl-leaf" d="M-0.45 -0.45 V0.45"/></g>${label(it.x, it.z, '문', 'sub')}</g>`;
      continue;
    }
    const r = rectOf(it);
    s += `<g class="${cls}" data-uid="${it.uid}"><rect x="${r.x0}" y="${r.z0}" width="${+(r.x1 - r.x0).toFixed(3)}" height="${+(r.z1 - r.z0).toFixed(3)}" fill="url(#hatch)"/>${label((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, FURN_SHORT[it.id] || FUR[it.id].name, 'sub')}</g>`;
  }
  // 모듈: 펠트 색 면, 칸 경계, 이름
  for (const it of state.items) {
    if (it.k !== 'm') continue;
    const r = rectOf(it), m = MOD[it.id], e = entryOf(it.id), hex = COL[it.c].hex, ins = 0.012;
    let g = `<g class="pl-item pl-mod${sel(it) ? ' sel' : ''}${bad(it) ? ' bad' : ''}" data-uid="${it.uid}"><rect x="${r.x0 + ins}" y="${r.z0 + ins}" width="${+(r.x1 - r.x0 - 2 * ins).toFixed(3)}" height="${+(r.z1 - r.z0 - 2 * ins).toFixed(3)}" rx="${px(5)}" fill="${hex}"/>`;
    let cp = '';
    for (let k = 1; k < lenCells(m); k++) cp += it.r % 2 ? `M${r.x0 + 0.06} ${r.z0 + k * CELL}H${r.x1 - 0.06}` : `M${r.x0 + k * CELL} ${r.z0 + 0.06}V${r.z1 - 0.06}`;
    if (cp) g += `<path class="pl-cell" d="${cp}"/>`;
    const name = e.ids.length > 1 ? `${e.name} ${m.size}` : m.name;
    const vert = it.r % 2 === 1, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const fitsName = cellPx >= 20 && lenCells(m) * cellPx >= [...name].length * 12.5 + 14;
    const txt = fitsName ? name : (e.ids.length > 1 ? m.size : String(m.no));
    if (cellPx >= 14) g += `<text class="pl-t on-mod${lightHex(hex) ? '' : ' inv'}" x="${cx}" y="${cz}" font-size="${fs}" text-anchor="middle" dominant-baseline="central"${vert && fitsName ? ` transform="rotate(-90 ${cx} ${cz})"` : ''}>${esc(txt)}</text>`;
    g += '</g>';
    s += g;
  }
  // 나비키: 마주 본 홈에 들어간 키
  if (view.keys) for (const k of keyList) {
    const a = 0.085, b = 0.07, c = 0.03;
    const pts = k.ax === 'x' ? [[-a, -b], [0, -c], [a, -b], [a, b], [0, c], [-a, b]] : [[-b, -a], [-c, 0], [-b, a], [b, a], [c, 0], [b, -a]];
    s += `<polygon class="pl-key" points="${pts.map(([x, z]) => `${+(k.x + x).toFixed(3)},${+(k.z + z).toFixed(3)}`).join(' ')}"/>`;
  }
  // 사람
  for (const it of state.items) {
    if (!isPerson(it)) continue;
    const rr = it.id === 'adult' ? 0.17 : 0.12;
    s += `<g class="pl-item pl-person ${it.id}${sel(it) ? ' sel' : ''}" data-uid="${it.uid}"><circle cx="${it.x}" cy="${it.z}" r="${rr}"/>${label(it.x, it.z + rr + px(10), it.id === 'adult' ? '성인' : '아이', 'sub')}</g>`;
  }
  // 고른 모듈이 놓일 자리
  if (tool && ghost) {
    const r = rectOf(ghost);
    s += `<rect class="pl-ghost${ghost.ok ? '' : ' no'}" x="${r.x0 + 0.012}" y="${r.z0 + 0.012}" width="${+(r.x1 - r.x0 - 0.024).toFixed(3)}" height="${+(r.z1 - r.z0 - 0.024).toFixed(3)}" rx="${px(5)}" fill="${COL[curColor].hex}"/>`;
  }
  // 벽과 치수
  s += `<rect class="pl-wall" x="${-t / 2}" y="${-t / 2}" width="${w + t}" height="${d + t}" stroke-width="${t}"/>`;
  const dy = -t - px(16), dx = -t - px(16), tk = px(4);
  s += `<path class="pl-dim" d="M0 ${dy}H${w}M0 ${dy - tk}V${dy + tk}M${w} ${dy - tk}V${dy + tk}M${dx} 0V${d}M${dx - tk} 0H${dx + tk}M${dx - tk} ${d}H${dx + tk}"/>`;
  s += `<text class="pl-t dim" x="${w / 2}" y="${dy - px(9)}" font-size="${fs}" text-anchor="middle">${fmt(w)} m</text>`;
  s += `<text class="pl-t dim" x="${dx - px(9)}" y="${d / 2}" font-size="${fs}" text-anchor="middle" transform="rotate(-90 ${dx - px(9)} ${d / 2})">${fmt(d)} m</text>`;
  planEl.setAttribute('viewBox', `${L} ${T} ${+VW.toFixed(3)} ${+VH.toFixed(3)}`);
  planEl.innerHTML = s;
  planEl.classList.toggle('placing', !!tool);
}
new ResizeObserver(() => renderPlan()).observe(planBox);

function planPt(e) {
  const m = planEl.getScreenCTM(); if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { x: p.x, z: p.y };
}
planEl.addEventListener('pointerdown', e => {
  if (loading || e.button !== 0) return;
  const p = planPt(e); if (!p) return;
  planEl.focus({ preventScroll: true });
  const hit = e.target.closest('[data-uid]'), it = hit && find(hit.dataset.uid);
  if (it) {
    const c = targetOf(it);
    pd = { uid: it.uid, ox: p.x - c.x, oz: p.z - c.z, moved: false, wasSel: selected === it.uid, sx: e.clientX, sy: e.clientY };
    planEl.setPointerCapture(e.pointerId);
    if (selected !== it.uid) { selected = it.uid; sync(); }
    return;
  }
  if (selected) { selected = null; sync(); }
});
planEl.addEventListener('pointermove', e => {
  const p = planPt(e); if (!p) return;
  if (pd) {
    if (!pd.moved && Math.hypot(e.clientX - pd.sx, e.clientY - pd.sy) < 4) return;
    pd.moved = true;
    const it = find(pd.uid); if (!it) return;
    const cx = p.x - pd.ox, cz = p.z - pd.oz;
    if (it.k === 'm') {
      const { w, d } = cellsOf(it), { cw, cd } = gridCount();
      const gx = clamp(Math.round(cx / CELL - w / 2), 0, Math.max(0, cw - w)), gz = clamp(Math.round(cz / CELL - d / 2), 0, Math.max(0, cd - d));
      if (gx !== it.gx || gz !== it.gz) { it.gx = gx; it.gz = gz; sync(); }
    } else {
      const r = rectOf(it), hw = (r.x1 - r.x0) / 2, hd = (r.z1 - r.z0) / 2;
      const x = +clamp(Math.round(cx / 0.05) * 0.05, hw, Math.max(hw, state.room.w - hw)).toFixed(2), z = +clamp(Math.round(cz / 0.05) * 0.05, hd, Math.max(hd, state.room.d - hd)).toFixed(2);
      if (x !== it.x || z !== it.z) { it.x = x; it.z = z; sync(); }
    }
    return;
  }
});
function endPlanPointer() {
  if (!pd) return;
  const it = find(pd.uid), { moved, wasSel } = pd; pd = null;
  if (!it) return;
  if (moved) commit(); else if (wasSel) rotateSel();
}
planEl.addEventListener('pointerup', endPlanPointer);
planEl.addEventListener('pointercancel', endPlanPointer);
planEl.addEventListener('pointerleave', () => { if (ghost && !pd && !palDrag) { ghost = null; renderPlan(); } });
planEl.addEventListener('contextmenu', e => {
  const hit = e.target.closest('[data-uid]'); if (!hit) return;
  e.preventDefault();
  state.items = state.items.filter(i => i.uid !== hit.dataset.uid);
  if (selected === hit.dataset.uid) selected = null;
  commit();
});

/* ---------- 아래 섹션 ---------- */
// 첫 화면에 4개, 둘째 화면에 8개 (섹션 두 화면). 모듈은 흰 바탕에 그대로 (회색 판 없이)
let catGroup = 'all';
const groupOf = e => MOD[e.ids[0]].group;
function renderCatalog() {
  const cards = ENTRIES.map(e => {
    const id = pickOf(e), m = MOD[id], fam = e.ids.length > 1, g = groupOf(e);
    return `<article class="mod spot" data-id="${id}" data-group="${g}"${catGroup !== 'all' && catGroup !== g ? ' hidden' : ''}>
    <div class="pic">${thumbHtml(id, `${m.name} 모듈`)}${pictos[id] ? `<img class="picto" src="${pictos[id]}" alt="">` : ''}</div>
    <div class="bd"><div class="tt"><h3>${esc(fam ? e.name : m.name)}</h3><span class="badge"><i class="dot" style="background:${GROUP_HUE[g]}"></i>${GROUPS.find(x => x.id === g).name}</span></div><p>${esc(fam ? '들어가 숨는 굴. 아이 키에 맞춰 세 가지 높이에서 고릅니다.' : m.desc)}</p>
      <div class="spec"><span><b>${m.L} × ${m.W} × ${m.H}</b> mm</span><span>${m.ribs ? `리브 ${m.ribs}장` : '리브 없는 쉘'}</span></div>
      <div class="acts">${fam ? sizeSeg(e, id, 'data-csize') : ''}<button type="button" class="btn btn-line btn-sm" data-place="${id}">플래너에 놓기</button></div></div></article>`;
  });
  $('#catalog').innerHTML = cards.join('');
  $('#catTabs').innerHTML = GROUPS.map(g => `<button type="button" role="tab" class="ctab" data-cg="${g.id}" aria-selected="${g.id === catGroup}" tabindex="${g.id === catGroup ? 0 : -1}">${g.id === 'all' ? '' : `<i class="dot" style="background:${GROUP_HUE[g.id]}"></i>`}${g.name}<small>${g.id === 'all' ? ENTRIES.length : ENTRIES.filter(e => groupOf(e) === g.id).length}</small></button>`).join('');
}
// 탭: 누르거나 좌우 화살표로 고른다. 카드를 다시 그리지 않고 숨김만 바꾼다
function pickGroup(id, focus) {
  catGroup = id;
  for (const b of $$('#catTabs .ctab')) { const on = b.dataset.cg === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }
  for (const c of $$('#catalog .mod')) c.hidden = id !== 'all' && c.dataset.group !== id;
}
$('#catTabs').addEventListener('click', e => { const b = e.target.closest('[data-cg]'); if (b) pickGroup(b.dataset.cg); });
$('#catTabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const ids = GROUPS.map(g => g.id), i = ids.indexOf(catGroup);
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
  e.preventDefault(); pickGroup(ids[j], true);
});
// 히어로 밑 모듈 띠 (Magic UI Marquee): 같은 줄 두 벌이 끝없이 흐른다. 썸네일이 생기면 다시 그린다
function renderMarquee() {
  const host = $('#marquee'); if (!host) return;
  const items = ENTRIES.map(e => {
    const id = pickOf(e), m = MOD[id];
    return `<div class="mq-item">${thumbs[id] ? `<img src="${thumbs[id]}" alt="">` : '<span class="mq-ph"></span>'}<span class="mq-t"><b>${esc(e.ids.length > 1 ? e.name : m.name)}</b><small>${m.L} × ${m.W} mm</small></span></div>`;
  }).join('');
  host.innerHTML = `<div class="mq-track">${items}</div><div class="mq-track">${items}</div>`;
}
$('#modules').addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const c = e.target.closest('.mod'); logoPicto(c ? c.dataset.id : null); });
$('#modules').addEventListener('pointerleave', () => logoPicto(null));
$('#modules').addEventListener('click', e => {
  const z = e.target.closest('[data-csize]');
  if (z) { famPick[entryOf(z.dataset.csize).key] = z.dataset.csize; renderCatalog(); renderPalette(); return; }
  const b = e.target.closest('[data-place]'); if (!b || loading) return;
  addModule(b.dataset.place, MOD[b.dataset.place].color); goPage('planner');
});

function planSvg(st) {
  const { w, d } = st.room, p = 0.3;
  let s = `<svg viewBox="${-p} ${-p} ${w + 2 * p} ${d + 2 * p}" role="img" aria-label="${esc(st.room.name)} 예시 배치 평면">`;
  s += `<rect class="p-room" x="0" y="0" width="${w}" height="${d}"/>`;
  for (let x = CELL; x < w - 1e-6; x += CELL) s += `<line class="p-grid" x1="${x}" y1="0" x2="${x}" y2="${d}"/>`;
  for (let z = CELL; z < d - 1e-6; z += CELL) s += `<line class="p-grid" x1="0" y1="${z}" x2="${w}" y2="${z}"/>`;
  for (const it of st.items) {
    if (it.k === 'm') {
      for (let i = 0; i < lenCells(MOD[it.id]); i++) {
        const x = (it.gx + (it.r % 2 ? 0 : i)) * CELL, z = (it.gz + (it.r % 2 ? i : 0)) * CELL;
        s += `<rect x="${x + 0.02}" y="${z + 0.02}" width="${CELL - 0.04}" height="${CELL - 0.04}" rx="0.04" fill="${COL[it.c].hex}"/>`;
      }
    } else if (it.id === 'kid') s += `<circle class="p-kid" cx="${it.x}" cy="${it.z}" r="0.12"/>`;
    else if (it.id === 'adult') s += `<circle class="p-adult" cx="${it.x}" cy="${it.z}" r="0.17"/>`;
    else if (it.id === 'door') s += `<g transform="translate(${it.x} ${it.z}) rotate(${it.r * 90})"><path class="p-door" d="M-0.45 -0.45 L0.45 -0.45 A0.9 0.9 0 0 1 -0.45 0.45 Z"/></g>`;
    else { const r = rectOf(it); s += `<rect class="p-furn" x="${r.x0}" y="${r.z0}" width="${r.x1 - r.x0}" height="${r.z1 - r.z0}" rx="0.04"/>`; }
  }
  return s + '</svg>';
}
const WHO = { home: '아파트', daycare: '어린이집' };
// 공간 예시: 왼쪽 목록에서 고르면 오른쪽에 그 평면을 크게 보여 준다
let placeCur = SCENES.some(s => s.id === 'apt30') ? 'apt30' : SCENES[0].id;
function renderPlaces() {
  $('#placeList').innerHTML = SCENES.map(sc => {
    const st = sceneState(sc.id), mods = st.items.filter(i => i.k === 'm').length;
    return `<button type="button" class="place-pick" data-pick="${sc.id}" aria-pressed="${sc.id === placeCur}"><span class="who ${sc.who}">${WHO[sc.who]}</span><b>${esc(sc.name)}</b><small>${fmt(st.room.w)} × ${fmt(st.room.d)} m, 모듈 ${mods}개</small></button>`;
  }).join('');
  const sc = SCENES.find(s => s.id === placeCur), st = sceneState(sc.id);
  $('#placeView').innerHTML = `<div class="plan">${planSvg(st)}</div><div class="place-txt"><h3>${esc(sc.name)}</h3><p>${esc(sc.text)}</p><button type="button" class="btn btn-primary" data-room="${sc.id}">플래너에서 열기</button></div>`;
}
renderPlaces();
$('#placeList').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; placeCur = b.dataset.pick; renderPlaces(); });
$('#placeView').addEventListener('click', e => {
  const b = e.target.closest('[data-room]'); if (!b || loading) return;
  openScene(b.dataset.room);
  goPage('planner');
});
function openScene(id) {
  state = sceneState(id); selected = null; dropAll = true; commit(); setView('iso');
  toast(`${SCENES.find(s => s.id === id).name} 예시를 열었어요. 되돌리기로 이전 배치에 돌아갈 수 있어요.`);
}
// 플래너 위 공간 고르기: 아파트 아이방 세 평형과 어린이집 두 반
$('#spaceBar').innerHTML = [['home', '아파트 아이방'], ['daycare', '어린이집']].map(([g, label]) =>
  `<div class="sp-group" role="group" aria-label="${label}"><span class="sp-label">${label}</span>${ROOMS.filter(r => r.group === g).map(r =>
    `<button type="button" class="chip sp" data-room="${r.id}" aria-pressed="false" title="${esc(r.note)}">${esc(r.name.replace('어린이집 ', '').replace(' 아이방', ''))} <small>${fmt(r.w, 1)} × ${fmt(r.d, 1)} m</small></button>`).join('')}</div>`).join('');
$('#spaceBar').addEventListener('click', e => { const b = e.target.closest('[data-room]'); if (b && !loading) openScene(b.dataset.room); });

/* ---------- 첫 페이지: 각 페이지로 가는 타일의 그림 (그 페이지에서 쓰는 것을 그대로 가져온다) ---------- */
const HOME_MODS = ['m02', 'm03', 'm08', 'm09'];   // 네 동작에서 하나씩, 색이 겹치지 않게
function renderHomeTiles() {
  const hm = $('#homeMods');
  if (hm) hm.innerHTML = HOME_MODS.map(id => `<span class="hm">${thumbs[id] ? `<img src="${thumbs[id]}" alt="">` : '<span class="ph"></span>'}</span>`).join('');
  // 공간 예시 다섯 곳: 작은 평면과 이름, 치수 (공간 예시 페이지의 목록과 같은 내용)
  const hp = $('#homePlaces');
  if (hp) hp.innerHTML = SCENES.map(sc => {
    const st = sceneState(sc.id);
    return `<span class="hp-row"><span class="hp-plan">${planSvg(st)}</span><b>${esc(sc.name)}</b><small>${fmt(st.room.w)} × ${fmt(st.room.d)} m</small></span>`;
  }).join('');
}
renderHomeTiles();
// 플래너 타일: 지금 플래너에 놓인 방을 같은 아이소 각도로 한 장 찍는다 (첫 페이지로 돌아올 때마다 새로)
function plannerShot() {
  const host = $('#homePlan'); if (!host || loading) return;
  const W = 960, H = 640, { w, d } = state.room, c = new THREE.Vector3(w / 2, 0, d / 2);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  cam.position.copy(c).addScaledVector(ISO, 50); cam.up.set(0, 1, 0); cam.lookAt(c); cam.updateMatrixWorld(true);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of [-WALL_T, w + WALL_T]) for (const z of [-WALL_T, d + WALL_T]) for (const y of [0, CUT]) {
    _v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
  }
  const a = W / H; let hw = (x1 - x0) / 2 * 1.1, hh = (y1 - y0) / 2 * 1.1;
  if (hw / hh > a) hh = hw / a; else hw = hh * a;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  Object.assign(cam, { left: cx - hw, right: cx + hw, top: cy + hh, bottom: cy - hh }); cam.updateProjectionMatrix();
  // 벽은 이 사진의 카메라 기준으로 자른다: 앞쪽 벽은 낮게(CURB), 뒤쪽 벽은 허리 높이(CUT). 찍고 나면 플래너의 벽 높이로 되돌린다
  for (const wl of walls) { _v.copy(cam.position).sub(wl.center).setY(0).normalize(); wl.mesh.scale.y = (_v.dot(wl.out) > 0.15 ? CURB : CUT) / FULL; }
  try { host.innerHTML = `<img src="${snap(scene, cam, W, H)}" alt="">`; } catch (e) { /* 그림 없이 둔다 */ }
  for (const wl of walls) wl.mesh.scale.y = Math.max(0.01, wl.s.p.h / FULL);
}
addEventListener('playce:view', e => { if (e.detail === 'home') plannerShot(); });

// 600 그리드 · 나비키 평면도 (실제 치수)
const PROF = [[-68, 0], [-56, 12], [-89, 55], [-74, 75], [74, 75], [89, 55], [56, 12], [68, 0]];
function modOutline(x0, y0, L) {
  const pts = [];
  const edge = (ax, ay, tx, ty, nx, ny, len, cs) => {
    pts.push([ax, ay]);
    for (const c of cs) for (const [s, dp] of PROF) pts.push([ax + tx * (c + s) + nx * dp, ay + ty * (c + s) + ny * dp]);
  };
  edge(x0, y0, 1, 0, 0, 1, L, [300, L - 300]);
  edge(x0 + L, y0, 0, 1, -1, 0, 600, [300]);
  edge(x0 + L, y0 + 600, -1, 0, 0, -1, L, [300, L - 300]);
  edge(x0, y0 + 600, 0, -1, 1, 0, 600, [300]);
  return pts;
}
function keyOutline(px, py, ux, uy) {
  const vx = -uy, vy = ux, k = 0.95, a = [], b = [];
  for (const [s, dp] of PROF) { a.push([px + vx * s * k + ux * dp * k, py + vy * s * k + uy * dp * k]); b.unshift([px + vx * s * k - ux * dp * k, py + vy * s * k - uy * dp * k]); }
  return a.concat(b);
}
function drawGridFig() {
  const host = $('#gridFig'), W = host.clientWidth, H = host.clientHeight; if (!W || !H) return;
  const TW = 4200, TH = 1200, padX = 34, padT = 30, padB = 46;
  const k = Math.min((W - padX * 2) / TW, (H - padT - padB) / TH), ox = (W - TW * k) / 2, oy = padT + (H - padT - padB - TH * k) / 2;
  const P = pts => pts.map(([x, y]) => `${(ox + x * k).toFixed(1)},${(oy + y * k).toFixed(1)}`).join(' ');
  const X = x => ox + x * k, Y = y => oy + y * k;
  const mods = [[0, 0, 2400, COL.blue.hex, '4칸'], [2400, 0, 1800, COL.green.hex, '3칸'], [0, 600, 2400, COL.orange.hex, '4칸']];
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="모듈 세 개를 나비키로 이은 평면도">`;
  for (const [x0, y0, L, c, cells] of mods) {
    s += `<polygon points="${P(modOutline(x0, y0, L))}" fill="${c}" stroke="#1d1d1b" stroke-width="1"/>`;
    s += `<text class="g-in" x="${X(x0 + L / 2)}" y="${Y(y0 + 300) + 4}" text-anchor="middle">${cells}</text>`;
    for (let x = x0 + 600; x < x0 + L; x += 600) s += `<line x1="${X(x)}" y1="${Y(y0) + 5}" x2="${X(x)}" y2="${Y(y0 + 600) - 5}" stroke="rgba(255,255,255,.5)" stroke-dasharray="3 4"/>`;
  }
  for (const [px, py, ux, uy] of [[2400, 300, 1, 0], [300, 600, 0, 1], [2100, 600, 0, 1]])
    s += `<polygon points="${P(keyOutline(px, py, ux, uy))}" fill="#fbf7ef" stroke="#1d1d1b" stroke-width="1.2"/>`;
  const dim = (x1, x2, yy, label) => {
    const a = X(x1), b = X(x2);
    return `<g class="g-dim"><line x1="${a}" y1="${yy}" x2="${b}" y2="${yy}"/><line x1="${a}" y1="${yy - 5}" x2="${a}" y2="${yy + 5}"/><line x1="${b}" y1="${yy - 5}" x2="${b}" y2="${yy + 5}"/><text x="${(a + b) / 2}" y="${yy + 17}" text-anchor="middle">${label}</text></g>`;
  };
  s += dim(0, 2400, Y(1200) + 14, '2400');
  s += dim(2400, 4200, Y(600) + 14, '1800');
  const vx = X(0) - 14;
  s += `<g class="g-dim"><line x1="${vx}" y1="${Y(0)}" x2="${vx}" y2="${Y(600)}"/><line x1="${vx - 5}" y1="${Y(0)}" x2="${vx + 5}" y2="${Y(0)}"/><line x1="${vx - 5}" y1="${Y(600)}" x2="${vx + 5}" y2="${Y(600)}"/>
    <text x="${vx - 6}" y="${(Y(0) + Y(600)) / 2}" text-anchor="middle" transform="rotate(-90 ${vx - 6} ${(Y(0) + Y(600)) / 2})" dy="-2">600</text></g>`;
  const kx = X(2400), ky = Y(300);
  s += `<g class="g-call"><line x1="${kx}" y1="${ky - 12}" x2="${kx + 26}" y2="${Y(0) - 14}"/><text x="${kx + 30}" y="${Y(0) - 10}">나비키</text></g>`;
  host.innerHTML = s + '</svg>';
}
new ResizeObserver(drawGridFig).observe($('#gridFig'));

// 내비 아래 경계: 내용이 겹칠 때만
const nav = $('#nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true }); onScroll();


/* ---------- 히어로: 14종 라인업 (정투영 축측) ---------- */
const hero = { r: null };
function initHero() {
  const host = $('#heroStage'); if (!host) return;
  let r;
  try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return; }
  setupRenderer(r, 1.0);
  r.domElement.setAttribute('aria-hidden', 'true');
  host.prepend(r.domElement);
  // 셰이더가 거부되면(엄격한 GPU) 정지 이미지를 그대로 둔다
  let glFail = false;
  r.debug.onShaderError = () => { glFail = true; host.classList.remove('live'); };
  const s = new THREE.Scene();
  const { sun: hs } = lightRig(r, s, 0.5);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const items = MODULES.map(m => {
    const g = new THREE.Group(), mat = feltMat(COL[m.color].hex);
    const mesh = new THREE.Mesh(geo[m.id].shell, mat); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    g.userData.m = m; g.rotation.y = -Math.PI / 2; g.visible = false; s.add(g);
    return { g, m, s: { p: { y: 0 }, v: { y: 0 } }, wait: 0, live: false, drop: true, cx: 0, cy: 0 };
  });
  let rows = 1, needsH = true, entered = false, visible = true;
  // 모듈마다 화면 위 가운데 자리 (놓인 높이 0 기준). 카드를 그 자리에서 키우고, 카드 안에서 움직일 때 가장 가까운 모듈을 고른다
  function centers() {
    const w = host.clientWidth, h = host.clientHeight, b = new THREE.Box3();
    for (const it of items) {
      const y = it.g.position.y; it.g.position.y = 0; it.g.updateMatrixWorld(true);
      b.setFromObject(it.g); b.getCenter(_v).project(cam);
      it.cx = (_v.x + 1) / 2 * w; it.cy = (1 - _v.y) / 2 * h;
      it.g.position.y = y; it.g.updateMatrixWorld(true);
    }
  }
  function layout() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    r.setSize(w, h);
    rows = w / h > 1.9 ? 1 : 2;
    const per = Math.ceil(items.length / rows), gap = rows === 1 ? 0.5 : 0.55, step = 0.6 + gap;
    items.forEach((it, i) => {
      const row = Math.floor(i / per), col = i % per;
      const n = Math.min(per, items.length - row * per);
      it.g.position.x = (col - (n - 1) / 2) * step + (rows > 1 && row ? step / 2 : 0);
      it.g.position.z = rows === 1 ? 0 : (row - (rows - 1) / 2) * 3.0;
    });
    const dir = rows === 1 ? isoDir(D2R(13), D2R(28)) : isoDir(D2R(24), D2R(30));
    cam.position.copy(dir).multiplyScalar(60); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const box = new THREE.Box3();
    for (const it of items) {
      box.setFromObject(it.g, true);
      for (const x of [box.min.x, box.max.x]) for (const y of [0, box.max.y + 0.08]) for (const z of [box.min.z, box.max.z]) {
        _v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
      }
    }
    const a = w / h, mx = 0.03, my = 0.06;
    let hw = (x1 - x0) / 2 * (1 + mx), hh = (y1 - y0) / 2 * (1 + my);
    if (hw / hh > a) hh = hw / a; else hw = hh * a;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    Object.assign(cam, { left: cx - hw, right: cx + hw, top: cy + hh, bottom: cy - hh }); cam.updateProjectionMatrix();
    const span = Math.max(x1 - x0, 6);
    hs.position.set(-span * 0.35, span * 0.9 + 4, span * 0.25); hs.target.position.set(0, 0, 0);
    Object.assign(hs.shadow.camera, { left: -span * 0.75, right: span * 0.75, top: span * 0.75, bottom: -span * 0.75, near: 0.5, far: span * 4 + 20 }); hs.shadow.camera.updateProjectionMatrix();
    centers();
    if (cur) placeCard(cur, true);
    needsH = true;
  }
  function enter() {
    if (entered) return; entered = true;
    let started = false;
    const start = () => {
      if (started) return; started = true;
      items.forEach((it, i) => {
        if (reduced) { it.g.visible = true; it.live = true; it.drop = false; return; }
        // 쫘라락: 왼쪽부터 45ms 간격으로, 모듈 높이의 두 배 넘는 곳에서 떨어진다
        it.wait = 0.22 + i * 0.045; it.s.p.y = 1.5; it.s.v.y = 0; it.g.position.y = 1.5;
      });
      needsH = true;
    };
    const de = document.documentElement;
    if (de.classList.contains('intro') && !de.classList.contains('intro-go')) {
      addEventListener('playce:intro-go', start, { once: true });
      setTimeout(start, 4000);   // 막 스크립트가 멈춰도 모듈은 나온다
    } else start();
  }
  const hray = new THREE.Raycaster(), hv = new THREE.Vector2();
  function pickHero(e) {
    const rc = r.domElement.getBoundingClientRect();
    hv.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    hray.setFromCamera(hv, cam);
    const hit = hray.intersectObjects(items.filter(i => i.live).map(i => i.g), true)[0];
    if (!hit) return null;
    let o = hit.object; while (o && !o.userData.m) o = o.parent;
    return items.find(i => i.g === o) || null;
  }

  /* 가리키면 모듈이 카드 한 장이 된다.
     참고: Aceternity UI Expandable Card (항목이 제자리에서 그림·이름·설명·버튼을 가진 카드로 자라난다, 뒤는 물러난다)
          + Focus Cards (나머지는 blur 4px, scale .98: 색은 그대로 두고 초점만 뺀다).
     카드는 모듈 자리에서 자라나고, 카드 안에서 마우스를 옆으로 옮기면 가장 가까운 모듈로 미끄러져 바뀐다. 나가면 그 자리로 줄어든다. */
  const card = $('#heroCard');
  let cur = null;
  function fillCard(it) {
    const m = it.m, g = GROUPS.find(x => x.id === m.group);
    card.innerHTML = `<div class="hc-pic">${thumbs[m.id] ? `<img src="${thumbs[m.id]}" alt="">` : '<span class="ph"></span>'}${pictos[m.id] ? `<img class="picto" src="${pictos[m.id]}" alt="">` : ''}</div>
      <div class="hc-bd"><div class="hc-tt"><b>${m.no} ${esc(m.name)}</b><span class="badge"><i class="dot" style="background:${GROUP_HUE[m.group]}"></i>${esc(g ? g.name : '')}</span></div>
      <p>${esc(m.desc || '')}</p>
      <div class="hc-row"><span class="hc-spec"><b>${m.L} × ${m.W} × ${m.H}</b> mm</span><span class="btn btn-primary btn-sm">플래너에 놓기</span></div></div>`;
  }
  function placeCard(it, jump) {
    const w = host.clientWidth, h = host.clientHeight;
    card.classList.toggle('compact', h < 330);   // 무대가 낮으면(작은 노트북) 설명 줄을 빼서 카드가 잘리지 않게
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const pic = card.querySelector('.hc-pic'), ph = pic ? pic.offsetTop + pic.offsetHeight / 2 : ch / 3;
    // 카드 그림의 가운데가 모듈 가운데에 오게. 옆과 아래로는 무대 밖으로 나가지 않고(아래는 히어로 여백 16px까지),
    // 위로는 버튼 줄 쪽으로 올라갈 수 있다. 둘이 부딪히면 아래가 잘리지 않는 쪽을 고른다
    const x = clamp(it.cx - cw / 2, 0, Math.max(0, w - cw)), maxY = h - ch + 16;
    const y = Math.min(maxY, Math.max(-Math.min(220, host.offsetTop), it.cy - ph));
    if (jump) card.classList.add('jump');
    card.style.setProperty('--x', x + 'px'); card.style.setProperty('--y', y + 'px');
    card.style.setProperty('--ox', (it.cx - x) + 'px'); card.style.setProperty('--oy', (it.cy - y) + 'px');
    if (jump) { void card.offsetWidth; card.classList.remove('jump'); }
  }
  function showCard(it) {
    if (it === cur) return;
    if (!it) {
      card.classList.remove('on'); host.classList.remove('focus'); cur = null; logoPicto(null); return;
    }
    const was = !!cur; cur = it;
    fillCard(it);
    placeCard(it, !was);   // 처음 뜰 때는 그 모듈 자리에서 바로 자라나고, 떠 있을 때는 다음 모듈로 미끄러진다
    card.classList.add('on'); host.classList.add('focus'); logoPicto(it.m.id);
  }
  const inCard = e => { if (!cur) return false; const b = card.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };
  function nearest(e) {
    const rc = host.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
    let best = null, bd = Infinity;
    for (const it of items) { if (!it.live) continue; const d = Math.hypot(it.cx - x, (it.cy - y) * (rows > 1 ? 1 : 0.35)); if (d < bd) { bd = d; best = it; } }
    // 가운데쯤에서 왔다 갔다 하지 않도록, 지금 카드보다 10px 넘게 가까워야 바꾼다
    if (best && cur && best !== cur && Math.hypot(cur.cx - x, (cur.cy - y) * (rows > 1 ? 1 : 0.35)) - bd < 10) return cur;
    return best;
  }
  host.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (inCard(e)) { showCard(nearest(e)); return; }
    showCard(pickHero(e));
  });
  host.addEventListener('pointerleave', () => showCard(null));
  host.addEventListener('click', e => {
    const it = cur || pickHero(e); if (!it || loading) return;
    showCard(null); addModule(it.m.id, it.m.color); goPage('planner');
  });
  let last = performance.now();
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
    const hr = host.getBoundingClientRect(), near = hr.bottom > 0 && hr.top < innerHeight;
    if (near && !visible) needsH = true;
    visible = near;
    if (!visible) return;
    let busy = false;
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    for (const it of items) {
      if (it.wait > 0) { it.wait -= dt; busy = true; if (it.wait > 0) continue; it.g.visible = true; it.live = true; }
      if (!it.g.visible) continue;
      for (let i = 0; i < n; i++) { const b = spring(it.s, 'y', 0, h, it.drop ? SP.drop : SP.lift); busy = b || busy; if (!b) it.drop = false; }
      it.g.position.y = Math.max(0, it.s.p.y);
    }
    if (busy || needsH) { r.render(s, cam); needsH = false; if (!glFail) host.classList.add('live'); }
  }
  new ResizeObserver(layout).observe(host);
  layout(); enter(); requestAnimationFrame(frame);
  hero.r = r;
}

/* ---------- 모델 불러오기 ---------- */
async function fetchBytes(url, onBytes) {
  const res = await fetch(url); if (!res.ok) throw new Error(url + ' ' + res.status);
  if (!res.body || !res.body.getReader) { const b = await res.arrayBuffer(); onBytes(b.byteLength); return b; }
  const rd = res.body.getReader(), chunks = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}
// 모델은 버퍼를 base64로 품은 glTF JSON(.json)으로 둔다. data: 주소를 다시 불러오지 않도록 메모리에서 GLB로 묶어 파싱한다.
function jsonToGlb(json) {
  json = structuredClone(json);
  const uri = json.buffers?.[0]?.uri;
  if (!uri || !uri.startsWith('data:')) throw new Error('model buffer');
  const s = atob(uri.slice(uri.indexOf(',') + 1)), bin = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
  delete json.buffers[0].uri;
  const js = new TextEncoder().encode(JSON.stringify(json)), jp = (4 - js.length % 4) % 4, bp = (4 - bin.length % 4) % 4;
  const total = 28 + js.length + jp + bin.length + bp, out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length + jp, true); dv.setUint32(16, 0x4e4f534a, true); u8.set(js, 20); u8.fill(0x20, 20 + js.length, 20 + js.length + jp);
  const o = 20 + js.length + jp; dv.setUint32(o, bin.length + bp, true); dv.setUint32(o + 4, 0x004e4942, true); u8.set(bin, o + 8);
  return out;
}
async function loadModels() {
  const ids = [...MODULES.map(m => m.id), 'key'], loader = new GLTFLoader();
  let bytes = 0, done = 0;
  const prog = () => { $('#loadTxt').textContent = `모델 불러오는 중 ${done}/${ids.length}, ${(bytes / 1048576).toFixed(1)} MB`; $('#loadBar').style.width = (done / ids.length * 100) + '%'; };
  prog();
  // 폴더에서 바로 연 페이지(file://)는 fetch가 막히므로, 같은 모델을 담은 일반 스크립트 models.js로 읽는다
  let pack = window.PLAYCE_MODELS || null;
  const loadPack = () => pack ? Promise.resolve(pack) : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'assets/models/models.js';
    s.onload = () => { pack = window.PLAYCE_MODELS; pack ? ok(pack) : no(new Error('models.js empty')); };
    s.onerror = () => no(new Error('models.js')); document.head.append(s);
  });
  if (location.protocol === 'file:') await loadPack();
  await Promise.all(ids.map(async id => {
    let json;
    if (pack) json = pack[id];
    else {
      try { json = JSON.parse(new TextDecoder().decode(await fetchBytes(`assets/models/${id}.json`, n => { bytes += n; prog(); }))); }
      catch (err) { json = (await loadPack())[id]; }
    }
    const gltf = await loader.parseAsync(jsonToGlb(json), '');
    const out = {}; gltf.scene.traverse(o => { if (o.isMesh) { o.geometry.userData.shared = true; out[o.name] = o.geometry; } });
    geo[id] = out; done++; prog();
  }));
}

// 썸네일은 플래너 렌더러로 그린다: WebGL 컨텍스트를 하나 더 만들지 않는다.
// 렌더러에 알파가 없으니 흰 바탕에 그리고, 회색 칸 위에서는 multiply로 얹는다.
// 플래너 렌더러로 한 장 찍고 화면을 되돌린다 (같은 작업 안: 화면에는 비치지 않는다)
function snap(s, cam, w, h) {
  const r = renderer, pr = r.getPixelRatio(), sz = r.getSize(new THREE.Vector2());
  r.setPixelRatio(1); r.setSize(w, h, false);
  r.render(s, cam);
  const url = r.domElement.toDataURL('image/webp', 0.92);
  r.setPixelRatio(pr); r.setSize(sz.x, sz.y, false);
  draw(); labelR.render(scene, camera);
  return url;
}
function thumbRig(w, h) {
  const r = renderer;
  const s = new THREE.Scene(), { sun: l, pm } = lightRig(r, s, 0.5);
  s.background = new THREE.Color('#ffffff');
  l.position.set(-2.5, 6, 2.2);
  Object.assign(l.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 20 }); l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(1024, 1024);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.12 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  return { r, s, cam, shot(target, dir, half) {
      const a = w / h; Object.assign(cam, { left: -half * a, right: half * a, top: half, bottom: -half }); cam.updateProjectionMatrix();
      cam.position.copy(target).addScaledVector(dir.clone().normalize(), 30); cam.lookAt(target);
      return snap(s, cam, w, h); },
    dispose() { s.environment?.dispose(); pm.dispose(); } };
}
async function makeThumbs() {
  const rig = thumbRig(480, 320), dir = isoDir(D2R(40), D2R(30)), tgt = new THREE.Vector3(0, 0.3, 0);
  for (const m of MODULES) {
    const mat = feltMat(COL[m.color].hex), mesh = new THREE.Mesh(geo[m.id].shell, mat); mesh.castShadow = mesh.receiveShadow = true;
    rig.s.add(mesh); thumbs[m.id] = rig.shot(tgt, dir, 0.88); rig.s.remove(mesh); mat.dispose();
    await new Promise(r => setTimeout(r, 0));
  }
  // 나비키 분해 렌더는 assets/img/joint.webp (같은 장면을 1600×900으로 미리 렌더한 파일)
  rig.dispose();
  makePictos();
}
// 픽토그램: 모듈의 실루엣을 흰색으로, 검은 정사각형에 (BIG의 프로젝트 아이콘처럼).
// 모두 짧은 변(폭 600) 쪽에서 본다: 굴은 아치의 입구가, 나머지는 경사·계단의 단면이 보인다.
// 길고 낮은 모양은 작은 크기에서도 읽히게 높이를 최대 2.2배까지 키운다.
function makePictos() {
  const ps = new THREE.Scene(); ps.background = new THREE.Color('#111111');
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  const sz = new THREE.Vector3(), c = new THREE.Vector3();
  for (const m of MODULES) {
    const g = geo[m.id].shell; if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox.getSize(sz); g.boundingBox.getCenter(c);
    const look = sz.x >= sz.z ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const wv = look.x ? sz.z : sz.x;
    let hw = wv / 2 * 1.2, hh = sz.y / 2 * 1.3;
    if (hh >= hw) hw = hh; else hh = Math.max(hh, hw / 2.2);
    Object.assign(pc, { left: -hw, right: hw, top: hh, bottom: -hh }); pc.updateProjectionMatrix();
    pc.position.copy(c).addScaledVector(look, 20); pc.up.set(0, 1, 0); pc.lookAt(c);
    const mesh = new THREE.Mesh(g, mat); ps.add(mesh);
    pictos[m.id] = snap(ps, pc, 160, 160);
    ps.remove(mesh);
  }
  mat.dispose();
}
// 좌상단 로고가 가리킨 모듈의 픽토그램으로 바뀐다 (BIG처럼). null이면 로고로 돌아간다
const navLogoA = $('#nav .logo'), navPicto = $('#nav .logo-picto');
function logoPicto(id) {
  if (!navLogoA || !navPicto) return;
  if (id && pictos[id]) { navPicto.style.backgroundImage = `url(${pictos[id]})`; navLogoA.classList.add('pic'); }
  else navLogoA.classList.remove('pic');
}

/* ---------- 줄자로 방 재기 (#room) ----------
   숫자 칸, ±1cm 버튼, 끌어서 맞추는 줄자가 한 값을 함께 쓴다. 줄자는 놓을 때의 속도로 조금 더 미끄러진다.
   미리보기 평면은 플래너와 같은 규칙(600mm 칸, 오른쪽과 아래의 회색 여유 띠)으로 그린다. */
const RM = { min: 180, max: 1500 }, PXCM = 6;
const mIn = { w: $('#mW'), d: $('#mD') };
let roomDirty = false, pendingRoom = null;
const clampCm = v => Math.min(RM.max, Math.max(RM.min, Math.round(v)));
const tapeOf = key => $(`.tape[data-for="${mIn[key].id}"]`);
const tapePos = { w: 320, d: 330 };
function placeTape(key) {
  const t = tapeOf(key); if (!t) return;
  t.querySelector('.tape-strip').style.transform = `translateX(${t.clientWidth / 2 - (tapePos[key] - RM.min) * PXCM}px)`;
}
function setCm(key, v, opt = {}) {
  const exact = Math.min(RM.max, Math.max(RM.min, v)), cm = Math.round(exact);
  tapePos[key] = opt.float ? exact : cm;
  if (!opt.fromInput) mIn[key].value = cm;
  const t = tapeOf(key); t.setAttribute('aria-valuenow', cm); t.setAttribute('aria-valuetext', cm + 'cm');
  placeTape(key);
  if (!opt.quiet) roomDirty = true;
  drawRoomPrev();
}
function syncRoomStep(w, d) { setCm('w', w * 100, { quiet: true }); setCm('d', d * 100, { quiet: true }); }
function buildTapes() {
  // 첫 페이지 '방 크기 재기' 타일의 줄자도 같은 눈금 (320cm에 멈춰 있는 그림)
  for (const key of ['w', 'd', 'home']) {
    const strip = key === 'home' ? $('.pt-tape .tape-strip') : tapeOf(key).querySelector('.tape-strip');
    if (!strip) continue;
    let h = '';
    for (let v = RM.min; v <= RM.max; v += 10) h += `<span class="${v % 100 ? '' : 'm'}" style="left:${(v - RM.min) * PXCM}px">${v}</span>`;
    strip.innerHTML = h; strip.style.width = `${(RM.max - RM.min) * PXCM + 1}px`;
  }
}
function drawRoomPrev() {
  const w = clampCm(tapePos.w), d = clampCm(tapePos.d), c = 60;
  const cw = Math.floor(w / c), cd = Math.floor(d / c), sw = w - cw * c, sd = d - cd * c;
  const big = Math.max(w, d), fs = big / 15, pad = fs * 2.6;
  let g = `<rect class="rp-floor" x="0" y="0" width="${w}" height="${d}"/>`;
  if (sw) g += `<rect class="rp-spare" x="${cw * c}" y="0" width="${sw}" height="${d}"/>`;
  if (sd) g += `<rect class="rp-spare" x="0" y="${cd * c}" width="${cw * c}" height="${sd}"/>`;
  let p = '';
  for (let i = 1; i <= cw; i++) p += `M${i * c} 0V${cd * c}`;
  for (let j = 1; j <= cd; j++) p += `M0 ${j * c}H${cw * c}`;
  g += `<path class="rp-grid" d="${p}"/><rect class="rp-wall" x="0" y="0" width="${w}" height="${d}"/>`;
  const ty = -pad * .45, tx = -pad * .45;
  g += `<path class="rp-dim" d="M0 ${ty}H${w}M0 ${ty - fs * .35}V${ty + fs * .35}M${w} ${ty - fs * .35}V${ty + fs * .35}M${tx} 0V${d}M${tx - fs * .35} 0H${tx + fs * .35}M${tx - fs * .35} ${d}H${tx + fs * .35}"/>`;
  g += `<text class="rp-t" x="${w / 2}" y="${ty - fs * .5}" font-size="${fs}" text-anchor="middle">가로 ${w}cm</text>`;
  g += `<text class="rp-t" x="${tx - fs * .5}" y="${d / 2}" font-size="${fs}" text-anchor="middle" transform="rotate(-90 ${tx - fs * .5} ${d / 2})">세로 ${d}cm</text>`;
  const svg = $('#roomPrev');
  svg.setAttribute('viewBox', `${-pad * 1.25} ${-pad * 1.25} ${w + pad * 1.6} ${d + pad * 1.6}`);
  svg.innerHTML = g;
  const hs = $('#homeRoom'); if (hs) { hs.setAttribute('viewBox', svg.getAttribute('viewBox')); hs.innerHTML = g; }
  $('#mHint').textContent = `바닥 ${fmt(w * d / 10000, 1)}㎡, 600mm 칸 ${cw} × ${cd}${sw || sd ? `, 벽 쪽 여유 가로 ${sw}cm 세로 ${sd}cm` : ', 칸이 딱 맞아요'}`;
}
for (const key of ['w', 'd']) {
  const inp = mIn[key], t = tapeOf(key);
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (v >= RM.min && v <= RM.max) setCm(key, v, { fromInput: true }); });
  inp.addEventListener('change', () => { const v = parseFloat(inp.value); setCm(key, v > 0 ? v : tapePos[key]); });
  // 줄자: 끌면 1:1로 따라오고(왼쪽으로 끌면 값이 커진다), 놓으면 손의 속도로 조금 더 간 뒤 1cm에 선다
  let drag = null, fling = 0;
  t.addEventListener('pointerdown', e => {
    cancelAnimationFrame(fling); t.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, v0: tapePos[key], hist: [[e.timeStamp, e.clientX]] }; t.classList.add('drag');
  });
  t.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.hist.push([e.timeStamp, e.clientX]); if (drag.hist.length > 6) drag.hist.shift();
    setCm(key, drag.v0 - (e.clientX - drag.x) / PXCM, { float: true });
  });
  const end = () => {
    if (!drag) return;
    const h = drag.hist, a = h[0], b = h[h.length - 1], dt = b[0] - a[0];
    let vel = dt > 0 ? -(b[1] - a[1]) / dt / PXCM : 0; // cm/ms
    drag = null; t.classList.remove('drag');
    if (reduced || Math.abs(vel) < 0.02) { setCm(key, tapePos[key]); return; }
    let last = performance.now();
    const step = now => {
      const k = now - last; last = now; vel *= Math.pow(0.996, k);
      const nv = tapePos[key] + vel * k;
      if (Math.abs(vel) < 0.005 || nv <= RM.min || nv >= RM.max) { setCm(key, nv); return; }
      setCm(key, nv, { float: true }); fling = requestAnimationFrame(step);
    };
    fling = requestAnimationFrame(step);
  };
  t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end);
  t.addEventListener('keydown', e => {
    const m = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key];
    if (m) { e.preventDefault(); setCm(key, tapePos[key] + m * (e.shiftKey ? 10 : 1)); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setCm(key, e.key === 'Home' ? RM.min : RM.max); }
  });
}
$('#roomForm').addEventListener('click', e => {
  const b = e.target.closest('[data-d]'); if (b) { const key = b.dataset.for === 'mW' ? 'w' : 'd'; setCm(key, clampCm(tapePos[key]) + +b.dataset.d); return; }
  const p = e.target.closest('[data-rp]'); if (p) { const r = ROOMS.find(x => x.id === p.dataset.rp); setCm('w', r.w * 100); setCm('d', r.d * 100); }
});
$('#roomPresets').innerHTML = ROOMS.map(r => `<button type="button" class="chip" data-rp="${r.id}">${esc(r.name)} <small>${Math.round(r.w * 100)} × ${Math.round(r.d * 100)}</small></button>`).join('');
$('#roomForm').addEventListener('submit', e => {
  e.preventDefault();
  const w = clampCm(tapePos.w), d = clampCm(tapePos.d);
  setCm('w', w, { quiet: true }); setCm('d', d, { quiet: true }); roomDirty = false;
  if (loading) pendingRoom = [w, d];
  else { setRoom(w / 100, d / 100, '우리 방'); toast(`가로 ${w} × 세로 ${d}cm 방으로 바꿨어요. 벽 밖으로 나간 것은 빨간 점선으로 보여요.`); }
  goPage('planner');
});
new ResizeObserver(() => { placeTape('w'); placeTape('d'); }).observe($('#roomForm'));
buildTapes(); syncRoomStep(3.2, 3.3); renderMarquee();

/* ---------- 시작 ---------- */
renderCurColors(); renderPalette(); renderCatalog(); refreshPanels();
(async () => {
  try {
    await loadModels();
  } catch (err) {
    $('#loadTxt').textContent = '모델을 불러오지 못했어요. 페이지를 새로 고쳐 주세요.';
    console.error(err); return;
  }
  initHero();
  loading = false;
  let st = null;
  try { st = sanitize(JSON.parse(localStorage.getItem(STORE) || 'null')); } catch (e) { st = null; }
  state = st || sceneState('apt30');
  if (pendingRoom) { state.room = { name: '우리 방', w: pendingRoom[0] / 100, d: pendingRoom[1] / 100 }; pendingRoom = null; }
  buildRoom(); setView('iso'); commit();
  $('#loading').classList.add('off');
  requestAnimationFrame(loop);
  try { await makeThumbs(); } catch (err) { console.warn('thumbs', err); }
  renderPalette(); renderCatalog(); renderMarquee(); renderHomeTiles(); selSig = ''; sync();
  plannerShot();
})();
