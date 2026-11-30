/* 5 · Deviation & converter: chart, header with rename, barrel tape, Compass ↔ Magnetic ↔ True, share. */
import { fitTable, convert, norm, fmt3, fmtSigned } from '../core/math.js';
import { fmtTime } from '../core/time.js';
import { shareText } from '../core/share.js';
import { esc, renameHtml, bindRename, flash } from '../ui/common.js';
import { $ as q, Tape, stepper, drawCurve, onResize, renderTapeMarks } from '../ui/kit.js';

export function mount({ root, go, store, params, detectVariation }) {
  let table = params.id ? store.getTable(params.id) : null;
  if (!table) { go('start'); return; }
  const F = fitTable(table), H = Array.from({ length: table.n }, (_, i) => (i * 360) / table.n);
  const $ = sel => q(sel, root);
  const cleanup = [];

  let showUtc = false, varOpen = false, renOpen = false, geoTried = false, disposed = false, varEdited = false;
  let VAR = 0, mode = 'cc', ceMode = 0, value = H[1] ?? 45;

  root.innerHTML = `
    <div class="t dev-chart" id="chartT">
      <canvas id="chart"></canvas>
      <div class="ren-box" id="renBox" inert></div>
    </div>
    <div id="headBar"></div>
    <div class="t cog-zone" id="convZone">
      <div class="cog-mid">
        <div class="cog-side-lbl" id="inSideLbl">COMPASS</div>
        <div class="cog-mag-wrap">
          <div class="cog-mag" id="cogMag"><span class="mag-num" id="magNum"></span><span class="mag-unit" id="magUnit"></span></div>
          <div class="mag-stem"></div>
        </div>
        <div class="gnss-wrap">
          <div class="dev-amb show clickable" id="devAmb" title="Tap to edit conversion variation">
            <div class="dev-amb-k">VARIATION</div><div class="dev-amb-v" id="varAmbVal">0°</div>
          </div>
          <div class="gnss-box" id="cogCtrl">
            <div class="gnss-var-lbl show">VARIATION</div>
            <div class="gnss-var show"><button class="var-mini" id="vm" type="button">−</button><span class="var-mini-val" id="varVal">0°</span><button class="var-mini" id="vp" type="button">+</button></div>
          </div>
        </div>
      </div>
      <div id="tapeT">
        <button id="minus" type="button" aria-label="minus one degree">−</button>
        <canvas id="tape"></canvas>
        <button id="plus" type="button" aria-label="plus one degree">+</button>
        <div class="tape-marks" id="tapeMarks" aria-hidden="true"><span class="tape-mark cc">CC</span><span class="tape-mark mc">MC</span><span class="tape-mark tc">TC</span></div>
      </div>
    </div>
    <div id="outRow">
      <button class="t alt" id="out1" type="button"><div class="k" id="out1Lbl"></div><div class="out-v" id="out1Val"></div></button>
      <button class="t alt" id="out2" type="button"><div class="k" id="out2Lbl"></div><div class="out-v" id="out2Val"></div></button>
      <button class="t alt" id="out3" type="button"><div class="k" id="out3Lbl"></div><div class="out-v" id="out3Val"></div></button>
    </div>
    <div id="acts">
      <button class="t alt" id="share" type="button">SHARE</button>
      <button class="t alt" id="settings" type="button">SETTINGS</button>
      <button class="t alt" id="close" type="button">CLOSE</button>
    </div>`;

  /* ----- header & rename ----- */
  const renBox = $('#renBox');
  function setRen(open) {
    renOpen = open;
    renBox.classList.toggle('open', open);
    renBox.inert = !open;
    if (!open) { renBox.replaceChildren(); return; }
    renBox.innerHTML = renameHtml(table.title);
    const input = bindRename(renBox, {
      onSave: title => { table = store.renameTable(table.id, title) || table; setRen(false); renderHead(); },
      onCancel: () => setRen(false)
    });
    input.focus(); input.select();
  }
  function renderHead() {
    const has = Boolean(table.title);
    if (has) {
      const stack = esc(fmtTime(table.createdAt, { utc: showUtc })).replace(' ', '<br>');
      $('#headBar').innerHTML = `<span class="head-title editable" id="titleBtn">${esc(table.title)}</span><span class="ts-toggle ts-stack" id="tsBtn">${stack}</span>`;
      $('#titleBtn').onclick = () => setRen(!renOpen);
    } else {
      $('#headBar').innerHTML = `<span class="head-title ts-toggle" id="tsBtn">${esc(fmtTime(table.createdAt, { utc: showUtc, sec: true }))}</span>`;
    }
    $('#tsBtn').onclick = () => { showUtc = !showUtc; renderHead(); };
  }

  /* ----- conversion ----- */
  const courses = (m, v) => convert(F, m, v, VAR);
  const tape = Tape(
    $('#tape'),
    () => value,
    v => { value = v; render(); },
    vf => { const { cc, mc, tc } = courses(mode, vf); return { cc, mc, tc, varDeg: VAR, isTrue: VAR !== 0 || mode === 'tc' }; },
    b => renderTapeMarks($('#tapeMarks'), b, VAR !== 0 || mode === 'tc')
  );
  cleanup.push(() => tape.dispose());

  const tryAutoVar = () => {
    if (geoTried || varEdited || VAR !== 0) return;
    geoTried = true;
    detectVariation().then(r => { if (disposed || varEdited || r.source !== 'wmm') return; VAR = r.variation; render(); });
  };
  function setMode(next) {
    if (next === mode) return;
    const c = courses(mode, value);
    mode = next;
    value = Math.round(next === 'cc' ? c.cc : next === 'mc' ? c.mc : c.tc) % 360;
    if (next === 'tc') tryAutoVar();
    render();
  }
  $('#out1').onclick = () => { flash($('#out1'), 160); setMode(mode === 'cc' ? 'mc' : 'cc'); };
  $('#out2').onclick = () => { flash($('#out2'), 160); setMode(mode === 'tc' ? 'mc' : 'tc'); };
  $('#out3').onclick = () => { flash($('#out3'), 160); ceMode = (ceMode + 1) % 3; render(); };

  function render() {
    const { cc, mc, tc, dev, ce } = courses(mode, value);
    $('#inSideLbl').textContent = mode === 'cc' ? 'COMPASS' : mode === 'mc' ? 'MAGNETIC' : 'TRUE';
    $('#magNum').textContent = fmt3(value);
    $('#magUnit').textContent = mode === 'cc' ? 'C' : mode === 'mc' ? 'M' : 'T';
    $('#devAmb').classList.toggle('show', !varOpen);
    $('#varAmbVal').textContent = fmtSigned(VAR);
    $('#cogCtrl').classList.toggle('open', varOpen);
    $('#cogCtrl').inert = !varOpen;
    $('#varVal').textContent = fmtSigned(VAR);

    const [a, b] = mode === 'cc' ? [['Magnetic', `${fmt3(mc)}M`], ['True', `${fmt3(tc)}T`]]
      : mode === 'mc' ? [['Compass', `${fmt3(cc)}C`], ['True', `${fmt3(tc)}T`]]
      : [['Compass', `${fmt3(cc)}C`], ['Magnetic', `${fmt3(mc)}M`]];
    $('#out1Lbl').textContent = a[0]; $('#out1Val').textContent = a[1];
    $('#out2Lbl').textContent = b[0]; $('#out2Val').textContent = b[1];
    $('#out3Lbl').textContent = ['Compass error', 'Variation + deviation =', `${fmtSigned(VAR)} + ${fmtSigned(dev)} =`][ceMode];
    $('#out3Lbl').classList.toggle('eq-txt', ceMode === 1);
    $('#out3Val').textContent = fmtSigned(ce);

    const ccR = Math.round(norm(cc)) % 360;
    drawCurve($('#chart'), {
      fit: F, title: false, cursor: cc, readout: true, pinned: true,
      activeHeading: H.includes(ccR) ? ccR : null,
      sets: [{ pts: H.map((h, i) => [h, table.dev[i]]), color: '--ovl', shape: 'rose', size: 6.5 }]
    });
    tape.draw();
  }

  /* ----- variation editor ----- */
  const onOutside = e => {
    if (renOpen && !renBox.contains(e.target) && !e.target.closest('#titleBtn')) setRen(false);
    if (!varOpen || $('#cogCtrl').contains(e.target)) return;
    varOpen = false; render();
  };
  document.addEventListener('pointerdown', onOutside, true);
  cleanup.push(() => document.removeEventListener('pointerdown', onOutside, true));
  $('#devAmb').onclick = () => { varOpen = true; tryAutoVar(); render(); };
  const pulse = (btn, d) => { varEdited = true; VAR = Math.max(-30, Math.min(30, VAR + d)); render(); flash(btn); };
  $('#vm').onclick = () => pulse($('#vm'), -1);
  $('#vp').onclick = () => pulse($('#vp'), 1);
  cleanup.push(stepper($('#minus'), () => { value = norm(value - 1); render(); }));
  cleanup.push(stepper($('#plus'), () => { value = norm(value + 1); render(); }));

  /* ----- chart: drag to pick a compass course ----- */
  const cv = $('#chart');
  let chartDrag = false;
  const pickChart = e => {
    const bnd = cv._plotBounds, r = cv.getBoundingClientRect();
    if (!bnd || !bnd.pw) return;
    mode = 'cc';
    value = Math.max(0, Math.min(360, Math.round(((e.clientX - r.left - bnd.padL) / bnd.pw) * 360))) % 360;
    render();
  };
  cv.addEventListener('pointerdown', e => { chartDrag = true; cv.setPointerCapture(e.pointerId); pickChart(e); });
  cv.addEventListener('pointermove', e => { if (chartDrag) pickChart(e); });
  ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { chartDrag = false; }));

  /* ----- actions ----- */
  $('#share').onclick = async () => {
    const label = table.title || fmtTime(table.createdAt, { sec: true });
    const text = shareText(table, label);
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { return; } // user dismissed the sheet
    try { await navigator.clipboard.writeText(text); } catch (e) { /* clipboard blocked */ }
    $('#share').textContent = 'COPIED';
    setTimeout(() => { if (!disposed) $('#share').textContent = 'SHARE'; }, 1500);
  };
  $('#settings').onclick = () => go('settings', { from: 'deviation', id: table.id, origin: params.from });
  $('#close').onclick = () => (params.from === 'saved' ? go('saved', { from: 'start' }) : go('start'));

  cleanup.push(onResize(root, render));
  renderHead();
  render();
  return () => { disposed = true; cleanup.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } }); };
}
