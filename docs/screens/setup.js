/* 2 · Setup: precision, starting heading, direction, chartplotter reference and variation. */
import { fmt3, fmtDev, headingsFor } from '../core/math.js';
import { APP_N } from '../core/store.js';
import { withSetup, startMeasure } from '../core/session.js';
import { TRI_RIGHT, TRI_LEFT, flash } from '../ui/common.js';

const chips = (arr, on, fmt, key) =>
  `<div class="chips">${arr.map(v => `<button class="chip${v === on ? ' on' : ''}" data-k="${key}" data-v="${v}">${fmt(v)}</button>`).join('')}</div>`;

export function mount({ root, go, sess, detectVariation }) {
  let s = sess.load();
  if (!s || s.screen !== 'setup') { go('start'); return; }
  let disposed = false, edited = false;
  const $ = q => root.querySelector(q);
  const commit = next => { s = next; sess.save(s); };

  const goSubHtml = () => {
    const { n, start, dir } = s.setup;
    return `STEER ${fmt3(start)} COMPASS · MEASURE COG<br>${n}x · TURN ${dir === 'stbd' ? 'STARBOARD +' : 'PORT −'}${String(360 / n).padStart(2, '0')}° COMPASS`;
  };

  function render() {
    const { n, start, dir, ref, vr } = s.setup, H = headingsFor(n);
    const initIdx = Math.max(0, H.indexOf(start));
    const T = ref === 'T';
    root.innerHTML = `
      <div class="t" id="prec"><div class="k">Precision · measure COG</div>${chips(APP_N, n, v => v + 'x', 'n')}</div>
      <div class="t" id="head">
        <div class="k">Starting from · compass course</div>
        <div class="dslider${n >= 10 ? ' dense' : ''}" id="hslider" style="--n:${n};--pos:${H.length > 1 ? initIdx / (H.length - 1) : 0}">
          ${H.map(v => `<div class="dstop"><span>${String(v).padStart(3, '0')}</span><span class="tick"></span></div>`).join('')}
          <div class="dthumb" id="hthumb">${fmt3(start)}</div>
        </div>
      </div>
      <div class="t" id="dir">
        <div class="k">Direction · turn to</div>
        <div class="chips">
          <button class="chip${dir === 'port' ? ' on' : ''}" data-k="dir" data-v="port"><span class="dir-lbl">${TRI_LEFT}<span>PORT</span></span></button>
          <button class="chip${dir === 'stbd' ? ' on' : ''}" data-k="dir" data-v="stbd"><span class="dir-lbl"><span>STARBOARD</span>${TRI_RIGHT}</span></button>
        </div>
      </div>
      <div class="t" id="refT">
        <div class="k">Course over ground · chartplotter COG GNSS °</div>
        <div class="chips">
          <button class="chip${ref === 'M' ? ' on' : ''}" data-k="ref" data-v="M">MAGNETIC</button>
          <button class="chip${T ? ' on' : ''}" data-k="ref" data-v="T">TRUE</button>
        </div>
      </div>
      <div class="t" id="varT" style="${T ? '' : 'opacity:.38'}">
        <div class="k">Variation</div>
        <div class="chips">
          <button class="chip var-btn${T && vr < 0 ? ' on' : ''}" id="vm"${T ? '' : ' disabled'}>−</button>
          <div class="chip" id="varVal" style="display:flex;align-items:center;justify-content:center;background:transparent">${T ? fmtDev(vr) : '—'}</div>
          <button class="chip var-btn${T && vr > 0 ? ' on' : ''}" id="vp"${T ? '' : ' disabled'}>+</button>
        </div>
      </div>
      <div id="goRow">
        <button class="t alt" id="back" type="button">◀ BACK</button>
        <button class="t acc" id="go" type="button">
          <div class="v start-row"><span>START</span>${TRI_RIGHT}</div>
          <div class="sub" id="goSub">${goSubHtml()}</div>
        </button>
      </div>`;

    root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const k = b.dataset.k, v = b.dataset.v;
      commit(withSetup(s, { [k]: k === 'n' ? +v : v }));
      if (k === 'ref' && v === 'T' && !s.setup.geoTried && !edited) {
        commit(withSetup(s, { geoTried: true }));
        detectVariation().then(r => {
          if (disposed || edited || r.source !== 'wmm') return;
          commit(withSetup(s, { vr: r.variation }));
          render();
        });
      }
      render();
    });

    /* Tactile discrete slider: the thumb tracks the pointer 1:1 and snaps to the nearest stop on release. */
    const headTile = $('#head'), hs = $('#hslider'), thumb = $('#hthumb');
    const sync = () => { thumb.textContent = fmt3(s.setup.start); $('#goSub').innerHTML = goSubHtml(); };
    const update = (clientX, snap) => {
      const r = hs.getBoundingClientRect(), seg = r.width / H.length;
      const clamped = Math.max(0, Math.min(1, (clientX - r.left - seg / 2) / Math.max(1, r.width - seg)));
      const idx = Math.round(clamped * (H.length - 1));
      s = { ...s, setup: { ...s.setup, start: H[idx] } };
      hs.style.setProperty('--pos', snap ? idx / (H.length - 1) : clamped);
      sync();
    };
    let dragging = false;
    headTile.onpointerdown = e => { headTile.setPointerCapture(e.pointerId); dragging = true; hs.classList.add('dragging'); update(e.clientX, false); };
    headTile.onpointermove = e => { if (dragging) update(e.clientX, false); };
    headTile.onpointerup = e => { if (!dragging) return; dragging = false; hs.classList.remove('dragging'); update(e.clientX, true); sess.save(s); };
    headTile.onpointercancel = () => { dragging = false; hs.classList.remove('dragging'); hs.style.setProperty('--pos', H.indexOf(s.setup.start) / (H.length - 1)); };

    if (T) {
      const pulse = (btn, delta) => {
        edited = true;
        commit(withSetup(s, { vr: s.setup.vr + delta }));
        $('#varVal').textContent = fmtDev(s.setup.vr);
        $('#vm').classList.toggle('on', s.setup.vr < 0);
        $('#vp').classList.toggle('on', s.setup.vr > 0);
        flash(btn);
      };
      $('#vm').onclick = () => pulse($('#vm'), -1);
      $('#vp').onclick = () => pulse($('#vp'), 1);
    }
    $('#back').onclick = () => { sess.clear(); go('start'); };
    $('#go').onclick = () => { sess.save(startMeasure(s)); go('measure'); };
  }

  render();
  return () => { disposed = true; };
}
