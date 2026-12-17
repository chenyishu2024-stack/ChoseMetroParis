'use strict';

// Hand-drawn frames. Any element with data-sketch gets a wobbly ink outline
// drawn as an SVG behind its content, redrawn when its size changes.
//   data-sketch="box"        double-stroked outline
//   data-sketch="fill"       ink-filled shape (primary buttons)
//   data-sketch="dashed"     single dashed outline (things not reached yet)
//   data-sketch="underline"  one line under the element
//   data-sketch="topline"    one line along the top edge
//   data-sketch="bar"        outline + hatching up to data-progress (0..1)
// The shape is seeded from data-seed (or the text), so it stays the same
// between redraws instead of jittering every time.
const Sketch = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const INK = '#151515';
  const PAD = 5;
  const sizes = new WeakMap();

  function hash(str) {
    let h = 2166136261;
    for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function rng(seed) {
    let s = seed || 1;
    return () => {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }

  const n = (x) => x.toFixed(1);

  // One stroke from a to b that bows a little and over/undershoots its ends.
  function line(r, x1, y1, x2, y2, wob = 1.4) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const amp = Math.min(wob, 0.6 + len * 0.012);
    const j = () => (r() - 0.5) * 2 * amp;
    const s = (r() - 0.7) * 3, e = (r() - 0.3) * 3;
    const b1 = j() * 1.4, b2 = j() * 1.4;
    const ax = x1 - ux * s + nx * j() * 0.5, ay = y1 - uy * s + ny * j() * 0.5;
    const bx = x2 + ux * e + nx * j() * 0.5, by = y2 + uy * e + ny * j() * 0.5;
    const c1x = x1 + (x2 - x1) * 0.33 + nx * b1, c1y = y1 + (y2 - y1) * 0.33 + ny * b1;
    const c2x = x1 + (x2 - x1) * 0.66 + nx * b2, c2y = y1 + (y2 - y1) * 0.66 + ny * b2;
    return `M${n(ax)} ${n(ay)} C${n(c1x)} ${n(c1y)} ${n(c2x)} ${n(c2y)} ${n(bx)} ${n(by)}`;
  }

  function rect(r, x, y, w, h, wob) {
    return [
      line(r, x, y, x + w, y, wob),
      line(r, x + w, y, x + w, y + h, wob),
      line(r, x + w, y + h, x, y + h, wob),
      line(r, x, y + h, x, y, wob),
    ].join(' ');
  }

  // A closed, slightly irregular polygon for filled shapes.
  function blob(r, x, y, w, h) {
    const j = () => (r() - 0.5) * 2.4;
    const pts = [
      [x + j(), y + j()], [x + w * 0.5 + j(), y + j() * 0.6], [x + w + j(), y + j()],
      [x + w + j() * 0.6, y + h * 0.5 + j()], [x + w + j(), y + h + j()],
      [x + w * 0.5 + j(), y + h + j() * 0.6], [x + j(), y + h + j()], [x + j() * 0.6, y + h * 0.5 + j()],
    ];
    return 'M' + pts.map(([a, b]) => `${n(a)} ${n(b)}`).join(' L') + ' Z';
  }

  function path(d, { width = 1.3, color = INK, fill = 'none', dash = '' } = {}) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    p.setAttribute('stroke', color);
    p.setAttribute('stroke-width', width);
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    if (dash) p.setAttribute('stroke-dasharray', dash);
    return p;
  }

  function shapes(kind, r, w, h, el) {
    const x = PAD, y = PAD;
    switch (kind) {
      case 'box':
        return [path(rect(r, x, y, w, h, 1.6), { width: 1.4 }), path(rect(r, x, y, w, h, 1.8), { width: 0.8 })];
      case 'fill':
        return [path(blob(r, x, y, w, h), { fill: INK, width: 1 }), path(rect(r, x, y, w, h, 1.4), { width: 1 })];
      case 'dashed':
        return [path(rect(r, x, y, w, h, 1.4), { width: 1.1, color: '#8a8a8a', dash: '5 5' })];
      case 'underline':
        return [path(line(r, x + 2, y + h - 1, x + w - 2, y + h + 1, 1), { width: 1.6 })];
      case 'topline':
        return [path(line(r, x, y, x + w, y, 1.2), { width: 1 })];
      case 'bar': {
        const out = [path(rect(r, x, y, w, h, 0.8), { width: 1.2 })];
        const p = Math.max(0, Math.min(1, parseFloat(el.dataset.progress) || 0));
        const end = x + w * p;
        let d = '';
        for (let hx = x + 2; hx < end; hx += 4) d += line(r, hx, y + h - 1, Math.min(hx + h * 0.7, end), y + 1, 0.3) + ' ';
        if (p > 0) d += line(r, end, y, end, y + h, 0.3);
        if (d) out.push(path(d, { width: 1 }));
        return out;
      }
      default:
        return [];
    }
  }

  function paint(el) {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return;
    const kind = el.dataset.sketch;
    const key = `${w}x${h}:${kind}:${el.dataset.progress || ''}`;
    if (sizes.get(el) === key) return;
    sizes.set(el, key);

    let svg = el.querySelector(':scope > svg.sk');
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'sk');
      svg.setAttribute('aria-hidden', 'true');
      el.prepend(svg);
    }
    svg.setAttribute('width', w + PAD * 2);
    svg.setAttribute('height', h + PAD * 2);
    svg.setAttribute('viewBox', `0 0 ${w + PAD * 2} ${h + PAD * 2}`);
    const r = rng(hash(`${kind}|${el.dataset.seed || el.textContent.trim()}`));
    svg.replaceChildren(...shapes(kind, r, w, h, el));
  }

  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      if (!e.target.isConnected) { ro.unobserve(e.target); continue; }
      paint(e.target);
    }
  });

  // Watch every [data-sketch] under root (observing twice is harmless).
  function scan(root = document) {
    root.querySelectorAll('[data-sketch]').forEach((el) => ro.observe(el));
  }

  // Redraw now, e.g. after data-progress changed without a size change.
  function refresh(el) {
    sizes.delete(el);
    paint(el);
  }

  return { scan, refresh };
})();
