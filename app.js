'use strict';

// How close (metres) the phone must be to the station to light it up.
// Measured to the nearest of the station's per-line points, so a big
// interchange like Châtelet counts from any of its lines.
const RADIUS_M = 200;
const KEY = 'metrodraw:v1';

const $ = (id) => document.getElementById(id);

let DATA = null;        // { lines: [...], stations: [...] }
const LINE = {};        // line id -> { color, text }
const BY_ID = {};       // station id -> station
let state = load();     // { v: 1, draws: [{ id, name, lines, drawnAt, arrivedAt }] }
let lastLitId = null;   // station just lit in this session, for the celebration screen
let rolling = false;
let pendingImport = null;

/* ---------- storage ---------- */

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (isValidState(s)) return s;
  } catch (e) { /* fall through */ }
  return { v: 1, draws: [] };
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

function isValidState(s) {
  if (!s || s.v !== 1 || !Array.isArray(s.draws)) return false;
  const ids = new Set();
  let pending = 0;
  for (const d of s.draws) {
    if (!d || typeof d.id !== 'string' || typeof d.name !== 'string') return false;
    if (typeof d.drawnAt !== 'string' || isNaN(Date.parse(d.drawnAt))) return false;
    if (d.arrivedAt !== null && (typeof d.arrivedAt !== 'string' || isNaN(Date.parse(d.arrivedAt)))) return false;
    if (!Array.isArray(d.lines) || !d.lines.every((l) => typeof l === 'string')) return false;
    if (ids.has(d.id)) return false;
    ids.add(d.id);
    if (d.arrivedAt === null) pending++;
  }
  return pending <= 1;
}

function requestPersist() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

/* ---------- helpers ---------- */

const current = () => state.draws.find((d) => d.arrivedAt === null) || null;
const litDraws = () => state.draws.filter((d) => d.arrivedAt !== null);

function remaining() {
  const used = new Set(state.draws.map((d) => d.id));
  return DATA.stations.filter((s) => !used.has(s.id));
}

function randomIndex(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return Math.floor((a[0] / 4294967296) * n);
}

function fmtDate(iso) {
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtDist(m) {
  return m < 1000 ? `${Math.round(m / 10) * 10} 米` : `${(m / 1000).toFixed(1)} 公里`;
}

function distanceM([lat1, lon1], [lat2, lon2]) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function center(station) {
  const n = station.points.length;
  return [
    station.points.reduce((a, p) => a + p[0], 0) / n,
    station.points.reduce((a, p) => a + p[1], 0) / n,
  ];
}

// An uneven, hand-drawn-looking round: the same badge always gets the same shape.
function wobblyRadius(seed) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  const v = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return 42 + ((h >>> 0) % 17); };
  return `${v()}% ${v()}% ${v()}% ${v()}% / ${v()}% ${v()}% ${v()}% ${v()}%`;
}

function fillBadges(el, lines, seed = '') {
  el.replaceChildren(...lines.map((id) => {
    const b = document.createElement('span');
    b.className = 'badge';
    b.textContent = id;
    const l = LINE[id];
    b.style.background = l ? l.color : '#ddd';
    b.style.color = l ? l.text : '#000';
    b.style.borderRadius = wobblyRadius(`${seed}/${id}`);
    b.title = `${id} 号线`;
    return b;
  }));
}

function progressLine(el, lit, total) {
  const m = document.createElement('span');
  m.className = 'mono';
  m.textContent = `${lit} / ${total}`;
  el.replaceChildren('已点亮 ', m);
}

/* ---------- actions ---------- */

function draw() {
  if (current() || rolling) return;
  const pool = remaining();
  if (!pool.length) return;
  const s = pool[randomIndex(pool.length)];
  // Commit before the animation, so reloading mid-roll can't produce a second draw.
  state.draws.push({ id: s.id, name: s.name, lines: s.lines, drawnAt: new Date().toISOString(), arrivedAt: null });
  save();
  requestPersist();
  lastLitId = null;
  $('status').textContent = '';
  roll();
}

function roll() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { render(); return; }
  rolling = true;
  render();
  const names = DATA.stations;
  let delay = 40;
  const step = () => {
    if (delay > 260) { rolling = false; render(); return; }
    $('plaque-name').textContent = names[randomIndex(names.length)].name;
    delay *= 1.15;
    setTimeout(step, delay);
  };
  step();
}

function arrive() {
  const c = current();
  if (!c) return;
  const station = BY_ID[c.id];
  const status = $('status');
  if (!station) { status.textContent = '数据里找不到这一站的位置。'; return; }
  if (!window.isSecureContext || !navigator.geolocation) {
    status.textContent = '要用 https 网址打开，手机才能定位。';
    return;
  }
  const btn = $('btn-arrive');
  const label = $('arrive-label');
  btn.disabled = true;
  label.textContent = '定位中…';
  status.textContent = '';
  const done = () => { btn.disabled = false; label.textContent = '我到了，点亮'; };

  navigator.geolocation.getCurrentPosition((pos) => {
    done();
    const here = [pos.coords.latitude, pos.coords.longitude];
    const d = Math.min(...station.points.map((p) => distanceM(here, p)));
    const acc = Math.round(pos.coords.accuracy);
    if (d <= RADIUS_M) {
      c.arrivedAt = new Date().toISOString();
      save();
      lastLitId = c.id;
      render();
      return;
    }
    let msg = `离 ${c.name} 还有约 ${fmtDist(d)}（定位误差约 ±${acc} 米）。走到 ${RADIUS_M} 米以内再点。`;
    if (acc > RADIUS_M) msg += '现在定位不太准，到地面上开阔一点的地方再试。';
    status.textContent = msg;
  }, (err) => {
    done();
    const msgs = {
      1: '没有位置权限：在手机设置里允许浏览器使用位置，再点一次。',
      2: '暂时拿不到位置。在地下的话，到地面上再试。',
      3: '定位超时，再点一次。',
    };
    status.textContent = msgs[err.code] || '定位失败，再点一次。';
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}

async function exportBackup() {
  const json = JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
  const name = `choosemetro-backup-${fmtDate(new Date().toISOString())}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function chooseImport(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const msg = $('import-msg');
  pendingImport = null;
  $('import-confirm').hidden = true;
  try {
    const s = JSON.parse(await f.text());
    if (!isValidState(s)) throw new Error('invalid');
    pendingImport = {
      v: 1,
      draws: s.draws.map(({ id, name, lines, drawnAt, arrivedAt }) => ({ id, name, lines, drawnAt, arrivedAt })),
    };
    const lit = pendingImport.draws.filter((d) => d.arrivedAt).length;
    msg.textContent = `备份里抽过 ${pendingImport.draws.length} 站、点亮 ${lit} 站，会替换现在的 ${state.draws.length} 站记录。`;
    $('import-confirm').hidden = false;
  } catch (err) {
    msg.textContent = '这个文件不是本工具导出的备份。';
  }
}

function confirmImport() {
  if (!pendingImport) return;
  state = pendingImport;
  pendingImport = null;
  save();
  lastLitId = null;
  $('import-confirm').hidden = true;
  $('import-msg').textContent = '已导入。';
  render();
}

function cancelImport() {
  pendingImport = null;
  $('import-confirm').hidden = true;
  $('import-msg').textContent = '';
}

/* ---------- rendering ---------- */

function render() {
  const total = DATA.stations.length;
  const lit = litDraws();
  const c = current();
  const justLit = !c && lastLitId ? state.draws.find((d) => d.id === lastLitId) : null;

  // draw view
  progressLine($('draw-progress'), lit.length, total);
  $('idle').hidden = !!c || !!justLit;
  $('current').hidden = !c;
  $('lit').hidden = !justLit;

  if (!c && !justLit) {
    const left = remaining().length;
    $('btn-draw').hidden = left === 0;
    $('remaining').textContent = left === 0 ? `${total} 站全部点亮。` : `还剩 ${left} 站没抽过`;
  }

  if (c) {
    $('current').classList.toggle('rolling', rolling);
    if (!rolling) $('plaque-name').textContent = c.name;
    fillBadges($('current-lines'), c.lines, c.id);
    $('current-date').textContent = `抽中 · ${fmtDate(c.drawnAt)}`;
    const st = BY_ID[c.id];
    if (st) {
      const [lat, lon] = center(st);
      $('map-link').href = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`;
    }
  }

  if (justLit) {
    $('lit-name').textContent = justLit.name;
    fillBadges($('lit-lines'), justLit.lines, justLit.id);
    $('lit-label').textContent = `点亮 · 第 ${lit.length} 站`;
    $('lit-dates').textContent = `抽中 ${fmtDate(justLit.drawnAt)} · 点亮 ${fmtDate(justLit.arrivedAt)}`;
    $('btn-next').hidden = remaining().length === 0;
  }

  // achievements view
  progressLine($('ach-progress'), lit.length, total);
  const bar = $('ach-bar');
  bar.dataset.progress = String(lit.length / total);
  Sketch.refresh(bar);
  $('ach-empty').hidden = state.draws.length > 0;

  const order = new Map(
    [...lit].sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt)).map((d, i) => [d.id, i + 1]),
  );
  const cards = [...state.draws]
    .sort((a, b) => b.drawnAt.localeCompare(a.drawnAt))
    .map((d) => card(d, order.get(d.id)));
  $('ach-list').replaceChildren(...cards);
  Sketch.scan();
}

function card(d, num) {
  const lit = d.arrivedAt !== null;
  const li = document.createElement('li');
  li.className = lit ? 'card' : 'card pending';
  li.dataset.sketch = lit ? 'box' : 'dashed';
  li.dataset.seed = d.id;

  const mark = document.createElement('img');
  mark.className = 'mark';
  mark.src = lit ? 'art/star-lit.svg' : 'art/star-empty.svg';
  mark.alt = lit ? '已点亮' : '未点亮';

  const n = document.createElement('div');
  n.className = 'num';
  n.textContent = lit ? `No. ${num}` : '待前往';
  const name = document.createElement('div');
  name.className = 'name';
  name.textContent = d.name;
  const badges = document.createElement('div');
  badges.className = 'badges small';
  fillBadges(badges, d.lines, d.id);
  const dates = document.createElement('div');
  dates.className = 'dates';
  dates.textContent = lit
    ? `抽中 ${fmtDate(d.drawnAt)}\n点亮 ${fmtDate(d.arrivedAt)}`
    : `抽中 ${fmtDate(d.drawnAt)}`;

  li.append(mark, n, name, badges, dates);
  return li;
}

function route() {
  const ach = location.hash === '#achievements';
  $('view-draw').hidden = ach;
  $('view-ach').hidden = !ach;
  document.querySelectorAll('.tabs a').forEach((a) => {
    a.classList.toggle('active', a.dataset.tab === (ach ? 'achievements' : 'draw'));
  });
  window.scrollTo(0, 0);
}

/* ---------- start ---------- */

$('btn-draw').addEventListener('click', draw);
$('btn-next').addEventListener('click', draw);
$('btn-arrive').addEventListener('click', arrive);
$('btn-export').addEventListener('click', exportBackup);
$('file-import').addEventListener('change', chooseImport);
$('btn-import-ok').addEventListener('click', confirmImport);
$('btn-import-cancel').addEventListener('click', cancelImport);
window.addEventListener('hashchange', route);
window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });

fetch('data/stations.json')
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => {
    DATA = d;
    for (const l of d.lines) LINE[l.id] = l;
    for (const s of d.stations) BY_ID[s.id] = s;
    route();
    render();
  })
  .catch(() => { $('load-error').hidden = false; });
