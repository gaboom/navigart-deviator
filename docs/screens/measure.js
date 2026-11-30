/* 3 · Measure: steer a compass course, read the chartplotter COG, step through the headings of one round.
   The raw COG is stored; deviation is derived from it (session.js). Edits are staged in `draft` until FINISH. */
import { fmt3, fmtSigned } from '../core/math.js';
import {
  withSetup, goTo, setCog, markMeasured, finishDraft, abortDraft,
  draftCc, draftCogAt, draftMeasuredAt, draftComplete, draftDevAt
} from '../core/session.js';
import { $ as q, Tape, stepper, hold, HOLD_MS, onResize, renderTapeMarks } from '../ui/kit.js';
import { flash } from '../ui/common.js';

export function mount({ root, go, sess, detectVariation }) {
  let s = sess.load();
  if (!s || s.screen !== 'measure' || !s.draft) { go('start'); return; }
  const n = s.setup.n, step = 360 / n;
  let ctrlOpen = false, closedByOutside = false, edited = false, disposed = false;
  const cleanup = [];
  const commit = next => { s = next; sess.save(s); };
  const $ = sel => q(sel, root);

  root.innerHTML = `
    <div class="t" id="steerT">
      <div class="k">Steer · compass course</div>
      <div class="v hero-cc" id="steer"></div>
    </div>
    <div class="t" id="cogZone">
      <div class="k cog-title">Measure · course over ground</div>
      <div class="cog-mid">
        <div class="cog-side-lbl">COG</div>
        <div class="cog-mag-wrap">
          <div class="cog-mag" id="cogMag"><span class="mag-num" id="cogNum"></span><span class="mag-unit" id="cogUnit" title="Tap T/M when measured to toggle GNSS & Variation"></span></div>
          <div class="mag-stem"></div>
        </div>
        <div class="gnss-wrap">
          <div class="dev-amb" id="devAmb"><div class="dev-amb-k" id="devAmbKey">VARIATION</div><div class="dev-amb-v" id="devAmbVal"></div></div>
          <div class="gnss-box" id="cogCtrl">
            <div class="gnss-toggle"><button class="gnss-seg" id="refM">°M</button><button class="gnss-seg" id="refT">°T</button></div>
            <div class="gnss-var-lbl" id="varLbl">VARIATION</div>
            <div class="gnss-var" id="varChips"><button class="var-mini" id="vm">−</button><span class="var-mini-val" id="varVal"></span><button class="var-mini" id="vp">+</button></div>
          </div>
        </div>
      </div>
      <div id="tapeT">
        <button id="minus" aria-label="minus one degree">−</button>
        <canvas id="tape"></canvas>
        <button id="plus" aria-label="plus one degree">+</button>
        <div class="tape-marks" id="tapeMarks" aria-hidden="true"><span class="tape-mark cc">CC</span><span class="tape-mark mc">MC</span><span class="tape-mark tc">TC</span></div>
      </div>
    </div>
    <div class="t lights" id="lights"></div>
    <div id="nav">
      <button class="t alt" id="prev">◀ PREV</button>
      <button class="t acc" id="next">NEXT ▶</button>
      <button class="t alt" id="exit" type="button"></button>
    </div>`;

  const K = () => s.draft.k;
  const ref = () => s.setup.ref, vr = () => s.setup.vr;

  const tape = Tape(
    $('#tape'),
    () => draftCogAt(s, K()),
    v => { commit(setCog(s, K(), v)); render(); },
    () => ({ cc: draftCc(s, K()), varDeg: ref() === 'T' ? vr() : 0, isTrue: ref() === 'T' }),
    b => renderTapeMarks($('#tapeMarks'), b, ref() === 'T')
  );
  cleanup.push(() => tape.dispose());

  function render() {
    const k = K(), isMeas = draftMeasuredAt(s, k), T = ref() === 'T', dir = s.draft.dir, isPort = dir === 'port';
    const showAmb = !ctrlOpen && (isMeas || T), ambCanOpen = showAmb && !isMeas && T;
    $('#steer').innerHTML = `<span class="cc-num">${fmt3(draftCc(s, k))}</span><span class="cc-unit">C</span>`;
    $('#cogNum').textContent = fmt3(draftCogAt(s, k));
    $('#cogUnit').textContent = ref();
    $('#cogMag').classList.toggle('measured', isMeas);
    $('#devAmb').classList.toggle('show', showAmb);
    $('#devAmb').classList.toggle('clickable', ambCanOpen);
    $('#devAmbKey').textContent = isMeas ? 'DEVIATION' : 'VARIATION';
    $('#devAmbVal').textContent = isMeas ? fmtSigned(draftDevAt(s, k)) : fmtSigned(vr());
    $('#cogCtrl').classList.toggle('open', ctrlOpen);
    $('#cogCtrl').inert = !ctrlOpen;
    $('#refM').disabled = !ctrlOpen; $('#refT').disabled = !ctrlOpen;
    $('#refM').classList.toggle('on', !T); $('#refT').classList.toggle('on', T);
    $('#varLbl').classList.toggle('show', ctrlOpen && T);
    $('#varChips').classList.toggle('show', ctrlOpen && T);
    $('#vm').disabled = !ctrlOpen || !T; $('#vp').disabled = !ctrlOpen || !T;
    $('#varVal').textContent = T ? fmtSigned(vr()) : '';

    const triPts = !isPort ? '4,3 24,14 4,25' : '24,3 4,14 24,25';
    const tri = filled => `<svg viewBox="0 0 28 28" aria-hidden="true"><polygon points="${triPts}" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
    $('#lights').classList.toggle('port', isPort);
    $('#lights').innerHTML = Array.from({ length: n }, (_, j) =>
      `<span class="lt ${isPort ? 'p' : 's'}${draftMeasuredAt(s, j) ? ' meas' : ''}${j === k ? ' cur' : ''}" data-j="${j}">${tri(draftMeasuredAt(s, j))}</span>`).join('');
    $('#lights').querySelectorAll('[data-j]').forEach(el => el.onclick = () => { ctrlOpen = false; commit(goTo(s, +el.dataset.j)); render(); });

    $('#nav').classList.toggle('port', isPort);
    $('#prev').textContent = isPort ? 'PREV ▶' : '◀ PREV';
    $('#next').textContent = `TURN ${Math.round(step)}° ` + (isPort ? 'PORT ◀' : 'STARBOARD ▶');
    const all = draftComplete(s), ex = $('#exit');
    $('#next').className = 't ' + (isMeas && !all ? 'acc' : 'alt');
    ex.textContent = all ? 'FINISH' : 'ABORT';
    ex.className = 't hold ' + (all ? 'acc' : 'alt abort-hold');
    if (!ex.classList.contains('holding')) ex.style.setProperty('--p', 0);
    tape.draw();
  }

  /* Touching anywhere outside the variation editor closes it and returns to the ambient readout. */
  const onOutside = e => {
    closedByOutside = false;
    if (!ctrlOpen) return;
    if ($('#cogCtrl').contains(e.target)) return;
    ctrlOpen = false; closedByOutside = true; render();
  };
  document.addEventListener('pointerdown', onOutside, true);
  cleanup.push(() => document.removeEventListener('pointerdown', onOutside, true));

  /* Tapping the white COG box marks the step measured (blue). T/M on a measured value opens the editor. */
  $('#cogMag').onclick = e => {
    if (closedByOutside) { closedByOutside = false; return; }
    if (!draftMeasuredAt(s, K())) { ctrlOpen = false; commit(markMeasured(s, K())); render(); return; }
    if ($('#cogUnit').contains(e.target)) { ctrlOpen = true; render(); }
  };
  $('#devAmb').onclick = () => { if (draftMeasuredAt(s, K()) || ref() !== 'T' || ctrlOpen) return; ctrlOpen = true; render(); };
  $('#refM').onclick = () => { if (!ctrlOpen) return; commit(withSetup(s, { ref: 'M' })); render(); };
  $('#refT').onclick = () => {
    if (!ctrlOpen) return;
    commit(withSetup(s, { ref: 'T' }));
    if (!s.setup.geoTried && vr() === 0 && !edited) {
      commit(withSetup(s, { geoTried: true }));
      detectVariation().then(r => {
        if (disposed || edited || r.source !== 'wmm') return;
        commit(withSetup(s, { vr: r.variation })); render();
      });
    }
    render();
  };
  const pulseVar = (btn, d) => {
    if (!ctrlOpen || ref() !== 'T') return;
    edited = true;
    commit(withSetup(s, { vr: vr() + d })); render(); flash(btn);
  };
  $('#vm').onclick = () => pulseVar($('#vm'), -1);
  $('#vp').onclick = () => pulseVar($('#vp'), 1);

  $('#prev').onclick = () => { ctrlOpen = false; commit(goTo(s, K() - 1)); render(); };
  $('#next').onclick = () => { ctrlOpen = false; commit(goTo(s, K() + 1)); render(); };

  cleanup.push(stepper($('#minus'), () => { commit(setCog(s, K(), draftCogAt(s, K()) - 1)); render(); }));
  cleanup.push(stepper($('#plus'), () => { commit(setCog(s, K(), draftCogAt(s, K()) + 1)); render(); }));

  /* ABORT is a deliberate hold; FINISH (all measured) is a single tap. */
  cleanup.push(hold($('#exit'), HOLD_MS, () => {
    const next = abortDraft(s);
    if (next === null) { sess.clear(); go('start'); } else { sess.save(next); go('review'); }
  }, () => !draftComplete(s)));
  $('#exit').addEventListener('click', () => {
    if (!draftComplete(s)) return;
    sess.save(finishDraft(s)); go('review');
  });

  cleanup.push(onResize(root, render));
  render();
  return () => { disposed = true; cleanup.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } }); };
}
