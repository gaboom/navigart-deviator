/* Cockpit UI kit: hold-to-confirm, ± steppers, cylindrical heading tape, deviation-curve chart.
   Ported from the signed-off mocks; DOM and canvas only (no storage, no routing). Every instrument that owns
   a timer or animation frame returns a dispose/cancel function so a screen can clean up when it is replaced. */

import { norm, fmt3, roundDev, RAD } from '../core/math.js';

export const HOLD_MS = 1200;
export const $ = (s, r) => (r || document).querySelector(s);
export const css = k => getComputedStyle(document.body).getPropertyValue(k).trim();
export const accent = () => document.body.classList.contains('night') ? css('--fg') : css('--acc');

/** Run `fn` whenever `el` changes size; returns the disconnect function. */
export function onResize(el, fn) {
  const ro = new ResizeObserver(() => fn());
  ro.observe(el);
  return () => ro.disconnect();
}

export function renderTapeMarks(box, b, showTrue) {
  if (!box) return;
  const show = b && (showTrue ? b.visible : b.devVisible);
  if (!show) { box.classList.remove('show'); return; }
  const rawMarks = [];
  if (b.pCc && b.pCc.onTape) rawMarks.push({ label: 'CC', x: b.pCc.x, isMc: false });
  if (b.pMc && b.pMc.onTape) rawMarks.push({ label: 'MC', x: b.pMc.x, isMc: true });
  if (showTrue && b.pTc && b.pTc.onTape) rawMarks.push({ label: 'TC', x: b.pTc.x, isMc: false });
  if (!rawMarks.length) { box.classList.remove('show'); return; }
  rawMarks.sort((a, c) => a.x - c.x);
  const groups = [];
  rawMarks.forEach(m => {
    const last = groups[groups.length - 1];
    if (last && Math.abs(m.x - last.x) < 4) {
      last.labels.push(m.label);
      last.x = (last.x * (last.labels.length - 1) + m.x) / last.labels.length;
      last.isMc = last.isMc || m.isMc;
    } else {
      groups.push({ labels: [m.label], x: m.x, isMc: m.isMc });
    }
  });
  const minSep = 17;
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < groups.length; i++) {
      const d = groups[i].x - groups[i - 1].x;
      if (d < minSep) {
        const push = (minSep - d) / 2;
        groups[i - 1].x -= push;
        groups[i].x += push;
      }
    }
  }
  const slots = [...box.children]; // fixed order: three label slots, whose classes are rewritten on every render
  slots.forEach((el, i) => {
    if (!el) return;
    const gr = groups[i];
    if (!gr) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.innerHTML = gr.labels.map(lbl => `<span class="${lbl === 'MC' ? 'tm-mc' : ''}">${lbl}</span>`).join('');
    el.className = 'tape-mark' + (gr.isMc ? ' mc' : '');
    el.style.left = `${gr.x}px`;
  });
  box.classList.add('show');
}

/* ---------- Canvas helper ---------- */
export function prep(cv) {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [g, w, h];
}

/* ---------- Heading tape: physics-like 1:1 cylindrical barrel drag + smooth integer snap, taps do nothing ---------- */
export function Tape(cv, get, set, getAnchor, onBand) {
  let ppd = 16, drag = null, vFloat = get(), lastVal = vFloat, snapRaf = null;
  function draw() {
    const [g, w, h] = prep(cv), mid = w / 2, cur = get();
    if (!drag && cur !== lastVal) {
      if (snapRaf) { cancelAnimationFrame(snapRaf); snapRaf = null; }
      vFloat = lastVal = cur;
    } else if (!drag && !snapRaf) {
      vFloat = lastVal = cur;
    }
    const s = Math.max(1, h / 78); ppd = Math.min(16 * s, Math.max(11, w / 14.5));
    const fg = css('--fg'), muted = css('--muted'), line = css('--line'), tile2 = css('--tile2'), acc = accent();

    /* Subtle recessed barrel track & top/bottom grip rails */
    g.fillStyle = tile2;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 1.5 * s;
    g.beginPath();
    g.moveTo(0, 1 * s); g.lineTo(w, 1 * s);
    g.moveTo(0, h - 1 * s); g.lineTo(w, h - 1 * s);
    g.stroke();

    /* Cylindrical barrel projection: ticks compress and fade naturally toward the left/right edges */
    const maxDeg = Math.min(34, Math.ceil((mid / ppd) * 1.35) + 2);
    const R = mid * 1.08;

    /* Deviation band [CC, MC] (accent) and optional Variation band [MC, TC] (muted) */
    const wrapDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180;
    const degPos = val => {
      const d = wrapDiff(val, vFloat);
      const th = (d * ppd) / R;
      const rawX = mid + R * Math.sin(th);
      const onTape = Math.abs(th) < 1.32 && rawX > 0 && rawX < w;
      return { d, x: onTape ? rawX : (th < 0 ? 0 : w), onTape };
    };
    let band = { visible: false, devVisible: false, varVisible: false, w, mid };
    if (typeof getAnchor === 'function') {
      const refObj = getAnchor(vFloat);
      const ccVal = (refObj && typeof refObj === 'object') ? refObj.cc : refObj;
      const varDeg = (refObj && typeof refObj === 'object' && refObj.varDeg) ? refObj.varDeg : 0;
      const isTrue = !!(refObj && typeof refObj === 'object' && refObj.isTrue);
      const mcVal = (refObj && refObj.mc != null) ? refObj.mc : vFloat - varDeg;
      const tcVal = isTrue ? ((refObj && refObj.tc != null) ? refObj.tc : vFloat) : null;
      const hasDev = Math.abs(wrapDiff(mcVal, ccVal)) > 0.01;
      const hasVar = isTrue && Math.abs(wrapDiff(tcVal, mcVal)) > 0.01;
      const pCc = degPos(ccVal), pMc = degPos(mcVal), pTc = isTrue ? degPos(tcVal) : null;
      band = { visible: hasDev || hasVar, devVisible: hasDev, varVisible: hasVar, w, mid, pCc, pMc, pTc };

      if (hasVar) {
        const x0 = Math.min(pMc.x, pTc.x), bw = Math.abs(pTc.x - pMc.x);
        g.save();
        g.globalAlpha = 0.10;
        g.fillStyle = muted;
        g.fillRect(x0, 0, bw, h);
        g.globalAlpha = 0.45;
        g.strokeStyle = muted; g.lineWidth = 1.5 * s;
        g.beginPath();
        g.moveTo(x0, 1 * s); g.lineTo(x0 + bw, 1 * s);
        g.moveTo(x0, h - 1 * s); g.lineTo(x0 + bw, h - 1 * s);
        if (pMc.onTape && Math.abs(pMc.d) > 0.01) {
          g.moveTo(pMc.x, h); g.lineTo(pMc.x, h * 0.50);
        }
        g.stroke();
        g.restore();
      }
      if (hasDev) {
        const x0 = Math.min(pCc.x, pMc.x), bw = Math.abs(pMc.x - pCc.x);
        g.save();
        g.globalAlpha = 0.22;
        g.fillStyle = acc;
        g.fillRect(x0, 0, bw, h);
        g.restore();
        g.strokeStyle = acc; g.lineWidth = 2 * s;
        g.beginPath();
        g.moveTo(x0, 1 * s); g.lineTo(x0 + bw, 1 * s);
        g.moveTo(x0, h - 1 * s); g.lineTo(x0 + bw, h - 1 * s);
        [pCc, pMc].forEach(pt => {
          if (pt.onTape && Math.abs(pt.d) > 0.01) {
            g.moveTo(pt.x, 0); g.lineTo(pt.x, 10 * s);
            g.moveTo(pt.x, h); g.lineTo(pt.x, h * 0.50);
          }
        });
        g.stroke();
      }
    }
    if (typeof onBand === 'function') onBand(band);

    const baseDeg = Math.floor(vFloat);
    const frac = vFloat - baseDeg;

    g.font = `700 ${Math.round(14 * s)}px "Segoe UI", system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'top';

    for (let k = -maxDeg; k <= maxDeg; k++) {
      const dOff = k - frac;
      const theta = (dOff * ppd) / R;
      if (Math.abs(theta) >= 1.32) continue;
      const x = mid + R * Math.sin(theta);
      const cosT = Math.cos(theta);
      const deg = norm(baseDeg + k);
      const is10 = deg % 10 === 0, is5 = deg % 5 === 0;
      const len = (is10 ? h * 0.42 : is5 ? h * 0.29 : h * 0.17) * (0.72 + 0.28 * cosT);

      g.save();
      g.globalAlpha = Math.max(0.14, Math.pow(cosT, 1.4));
      g.strokeStyle = is5 ? fg : muted;
      g.lineWidth = (is10 ? 2.2 : is5 ? 1.6 : 1) * s * (0.65 + 0.35 * cosT);
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x, h - len);
      g.stroke();

      /* Subtle upper grip ticks */
      g.strokeStyle = muted;
      g.lineWidth = 1 * s;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, (is5 ? 5.5 : 3) * s * cosT);
      g.stroke();

      if (is10) {
        g.fillStyle = fg;
        g.translate(x, 13 * s);
        g.scale(0.8 + 0.2 * cosT, 1);
        g.fillText(String(deg).padStart(3, '0'), 0, 0);
      }
      g.restore();
    }

    /* Center lubber pointer at top & lower lubber line (stops below the degree numbers so it never strikes through 000) */
    g.fillStyle = acc; g.strokeStyle = acc; g.lineWidth = 3 * s;
    g.beginPath(); g.moveTo(mid, h); g.lineTo(mid, h * 0.50); g.stroke();
    g.beginPath();
    g.moveTo(mid - 8 * s, 0);
    g.lineTo(mid + 8 * s, 0);
    g.lineTo(mid, 10 * s);
    g.closePath();
    g.fill();
  }

  function animateSnap() {
    const target = get();
    let diff = ((target - vFloat + 540) % 360) - 180;
    if (Math.abs(diff) < 0.02) {
      vFloat = target;
      snapRaf = null;
      draw();
      return;
    }
    vFloat = norm(vFloat + diff * 0.32);
    draw();
    snapRaf = requestAnimationFrame(animateSnap);
  }

  cv.addEventListener('pointerdown', e => {
    if (snapRaf) { cancelAnimationFrame(snapRaf); snapRaf = null; }
    cv.setPointerCapture(e.pointerId);
    vFloat = get();
    drag = { x: e.clientX, v0: vFloat, moved: false };
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = drag.x - e.clientX;
    if (Math.abs(dx) > 2) drag.moved = true;
    if (!drag.moved) return;
    vFloat = norm(drag.v0 + dx / ppd);
    const nv = norm(Math.round(vFloat));
    lastVal = nv;
    set(nv);
  });
  const endDrag = () => {
    if (!drag) return;
    drag = null;
    if (snapRaf) cancelAnimationFrame(snapRaf);
    snapRaf = requestAnimationFrame(animateSnap);
  };
  ['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, endDrag));
  return { draw, dispose() { if (snapRaf) cancelAnimationFrame(snapRaf); snapRaf = null; drag = null; } };
}

/* ± buttons: one tap = 1 degree, holding repeats */
export function stepper(btn, step) {
  let t1, t2;
  const stop = () => { clearTimeout(t1); clearInterval(t2); };
  btn.addEventListener('pointerdown', e => {
    e.preventDefault(); step();
    t1 = setTimeout(() => t2 = setInterval(step, 90), 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => btn.addEventListener(t, stop));
  return stop;
}

export function rosePts(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8 - Math.PI / 2;
    const rad = (i % 4 === 0 ? 1 : i % 4 === 2 ? 0.62 : 0.28) * r;
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  return pts;
}
export function roseSvg(cls) {
  const pts = rosePts(12, 12, 11).map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  return `<svg class="rose${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true"><polygon points="${pts}" fill="currentColor"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/></svg>`;
}

/* ---------- Cartesian curve: heading across, deviation up/down ---------- */
export function drawCurve(cv, o) {
  const [g, w, h] = prep(cv);
  const s = Math.max(1, Math.min(w, h) / 300), fs = Math.round(11 * s);
  const padL = 34 * s, padR = 10 * s, padT = (o.title ? 30 : 10) * s, padB = 20 * s;
  const pw = w - padL - padR, ph = h - padT - padB;
  let m = 0;
  for (let c = 0; c <= 360; c += 2) m = Math.max(m, Math.abs(o.fit.dev(c)));
  (o.sets || []).forEach(S => S.pts.forEach(p => m = Math.max(m, Math.abs(p[1]))));
  m = Math.max(10, Math.ceil((m + 0.5) / 2) * 2);
  const X = c => padL + c / 360 * pw, Y = d => padT + ph / 2 - d / m * (ph / 2);
  cv._plotBounds = { padL, pw, padT, ph };

  g.font = `${fs}px "Segoe UI", system-ui, sans-serif`; g.textBaseline = 'middle';
  g.strokeStyle = css('--line'); g.lineWidth = 1; g.fillStyle = css('--muted');
  for (let d = -m; d <= m; d++) {
    g.beginPath(); g.moveTo(X(0), Y(d)); g.lineTo(X(360), Y(d)); g.stroke();
    if (d % 2 === 0) { g.textAlign = 'right'; g.fillText(d === 0 ? '0' : Math.abs(d) + (d > 0 ? 'E' : 'W'), padL - 5 * s, Y(d)); }
  }
  g.textAlign = 'center';
  for (let c = 0; c <= 360; c += 45) {
    g.beginPath(); g.moveTo(X(c), padT); g.lineTo(X(c), padT + ph); g.stroke();
    if (c % 90 === 0) g.fillText(String(c).padStart(3, '0'), X(c), h - padB / 2);
  }
  g.strokeStyle = css('--muted'); g.lineWidth = 1.5 * s;
  g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(360), Y(0)); g.stroke();

  if (o.diffLinks) {
    const night = document.body.classList.contains('night');
    o.diffLinks.forEach(({ h: hd, d1, d2 }) => {
      if (Math.abs(d1 - d2) <= 5) return;
      g.strokeStyle = night ? 'rgba(255,160,60,.85)' : 'rgba(217,119,6,.82)';
      g.lineWidth = 2 * s;
      (hd === 0 ? [0, 360] : [hd]).forEach(cc => {
        g.beginPath(); g.moveTo(X(cc), Y(d1)); g.lineTo(X(cc), Y(d2)); g.stroke();
      });
    });
  }

  if (o.activeHeading != null) {
    const ah = norm(o.activeHeading);
    g.strokeStyle = css('--muted'); g.lineWidth = 1.2 * s; g.setLineDash([4 * s, 3 * s]);
    (ah === 0 ? [0, 360] : [ah]).forEach(cc => {
      g.beginPath(); g.moveTo(X(cc), padT); g.lineTo(X(cc), padT + ph); g.stroke();
    });
    g.setLineDash([]);
  }

  g.strokeStyle = css('--curve'); g.lineWidth = 3 * s; g.beginPath();
  for (let c = 0; c <= 360; c++) { const x = X(c), y = Y(o.fit.dev(c)); c ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();

  const drawRose = (x, y, r, color) => {
    g.fillStyle = color;
    g.beginPath();
    rosePts(x, y, r).forEach(([px, py], idx) => idx ? g.lineTo(px, py) : g.moveTo(px, py));
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(x, y, 0.31 * r, 0, Math.PI * 2);
    g.fill();
  };
  const drawMarker = (x, y, r, shape, color, hi) => {
    const rad = hi ? r * 1.32 : r;
    if (hi) {
      const halo = document.body.classList.contains('night') ? 'rgba(255,140,120,.44)' : 'rgba(17,17,17,.30)';
      if (shape === 'rose') {
        drawRose(x, y, r * 2.15, halo);
      } else {
        g.fillStyle = halo; g.beginPath(); g.arc(x, y, rad + 5 * s, 0, Math.PI * 2); g.fill();
      }
    }
    if (shape === 'rose') { drawRose(x, y, rad, color); return; }
    g.fillStyle = color;
    g.beginPath();
    if (shape === 'tri-r')      { g.moveTo(x - rad, y - rad); g.lineTo(x + rad, y); g.lineTo(x - rad, y + rad); g.closePath(); }
    else if (shape === 'tri-l') { g.moveTo(x + rad, y - rad); g.lineTo(x - rad, y); g.lineTo(x + rad, y + rad); g.closePath(); }
    else                        { g.arc(x, y, rad, 0, Math.PI * 2); }
    g.fill();
  };

  const isActive = c => o.activeHeading != null && norm(c) === norm(o.activeHeading);
  const sets = o.sets || [];
  const overlapKeys = new Map();
  if (sets.length > 1) {
    const seen = new Map();
    sets.forEach((S, si) => S.pts.forEach(([c, d]) => {
      const prev = seen.get(c);
      if (prev && prev.si !== si && Math.abs(roundDev(prev.d) - roundDev(d)) <= 1) {
        overlapKeys.set(c, (prev.d + d) / 2);
      } else if (!prev) {
        seen.set(c, { si, d });
      }
    }));
  }

  sets.forEach(S => {
    const color = css(S.color || '--pt'), r = (S.size || 5) * s;
    S.pts.forEach(([c, d]) => {
      if (overlapKeys.has(c)) return;
      const hi = isActive(c);
      (c === 0 ? [0, 360] : [c]).forEach(cc => drawMarker(X(cc), Y(d), r, S.shape, color, hi));
    });
  });

  if (overlapKeys.size) {
    const ovlColor = css(o.overlapColor || '--ovl') || css('--acc');
    const refSet = sets.find(S => S.shape === 'rose') || sets[0];
    const r = ((refSet && refSet.size) || 7) * s;
    const shape = (refSet && refSet.shape) || 'rose';
    overlapKeys.forEach((d, c) => {
      const hi = isActive(c);
      (c === 0 ? [0, 360] : [c]).forEach(cc => drawMarker(X(cc), Y(d), r, shape, ovlColor, hi));
    });
  }

  if (o.cursor != null) {
    const x = X(o.cursor), devVal = o.fit.dev(o.cursor), y = Y(devVal);
    g.strokeStyle = accent(); g.lineWidth = (o.readout ? 1.5 : 2) * s; g.setLineDash([6 * s, 4 * s]);
    g.beginPath(); g.moveTo(x, padT); g.lineTo(x, padT + ph); g.stroke(); g.setLineDash([]);
    g.fillStyle = accent(); g.beginPath(); g.arc(x, y, (o.readout ? 5 : 7) * s, 0, Math.PI * 2); g.fill();
    if (o.readout) {
      const dv = Math.abs(devVal) < 0.05 ? '0.0°' : Math.abs(devVal).toFixed(1) + '°' + (devVal > 0 ? 'E' : 'W');
      const txt = `${fmt3(o.cursor)}  ${dv}`;
      g.font = `600 ${Math.round(10.5 * s)}px "Segoe UI", system-ui, sans-serif`;
      const tw = g.measureText(txt).width, px = 6 * s, bh = Math.round(17 * s), bw = tw + px * 2;
      const bx = x + bw + 8 * s <= padL + pw ? x + 6 * s : Math.max(padL + 2, x - bw - 6 * s);
      const by = Math.max(padT + 2, Math.min(padT + ph - bh - 2, y - bh - 6 * s));
      g.fillStyle = o.pinned ? accent() : css('--fg');
      g.fillRect(bx, by, bw, bh);
      g.fillStyle = o.pinned ? css('--accfg') : css('--tile');
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(txt, bx + px, by + bh / 2);
    }
  }
}

/* ---------- Hold-to-confirm: the fill grows while pressed, letting go cancels ---------- */
export function hold(el, ms, done, shouldHold) {
  const dur = ms || HOLD_MS;
  let raf = null, t0 = 0, fired = false;
  const active = () => !shouldHold || shouldHold();
  const set = p => el.style.setProperty('--p', p);
  const tick = () => {
    const p = Math.min(1, (performance.now() - t0) / dur); set(p);
    if (p >= 1) { fired = true; raf = null; el.classList.remove('holding'); done(); } else raf = requestAnimationFrame(tick);
  };
  el.classList.add('hold');
  el.addEventListener('pointerdown', e => {
    if (!active()) return;
    e.preventDefault(); fired = false; t0 = performance.now();
    el.classList.add('holding');
    raf = requestAnimationFrame(tick);
  });
  const cancel = () => {
    el.classList.remove('holding');
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (!fired) set(0);
  };
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => el.addEventListener(t, cancel));
  el.addEventListener('click', e => { if (active()) e.preventDefault(); });
  el.addEventListener('contextmenu', e => e.preventDefault());
  return cancel;
}
