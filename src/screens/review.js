/* 4 · Review: harmonic curve, per-heading table, hold to measure again, save. */
import { fit, fmt3, fmtDev, headingsFor } from '../core/math.js';
import { roundDevs, tableFromSession, hasBothRounds, missingRound, startRemeasure, startSecondRound, gridIndex } from '../core/session.js';
import { $ as q, drawCurve, hold, HOLD_MS, onResize } from '../ui/kit.js';

export function mount({ root, go, store, sess, notify }) {
  let s = sess.load();
  if (!s || s.screen !== 'review') { go('start'); return; }
  const $ = sel => q(sel, root);
  const { n } = s.setup, H = headingsFor(n), step = 360 / n;
  const devs = roundDevs(s), table = tableFromSession(s), F = fit(H, table.dev);
  const hasS = Boolean(devs.stbd), hasP = Boolean(devs.port);
  const cleanup = [];

  root.innerHTML = `
    <div class="t dev-chart" id="chartT"><canvas id="chart"></canvas></div>
    <div id="rows"></div>
    <div class="row head subhead">HOLD · MEASURE AGAIN</div>
    <div class="action-row" id="dirBar">
      <button class="t re-hold" id="rePort" type="button"><div class="btn"><span class="p">◀</span> PORT</div></button>
      <button class="t re-hold" id="reStbd" type="button"><div class="btn">STARBOARD <span class="s">▶</span></div></button>
    </div>
    <div class="action-row" id="navBar">
      <button class="t alt abort-hold" id="abort" type="button"><div class="btn">ABORT</div></button>
      <button class="t acc" id="save" type="button"><div class="btn">SAVE DEVIATION</div></button>
    </div>`;

  const cell = (v, on, cls) => on ? `<span class="${cls}">${fmtDev(v)}</span>` : '<span class="off">—</span>';
  $('#rows').style.gridTemplateRows = `auto repeat(${n}, 1fr)`;
  $('#rows').innerHTML = `<div class="row head"><span>Steer</span><span><span class="p">◀</span> Port</span><span>Δ</span><span><span class="s">▶</span> Stbd</span><span>Deviation</span></div>` +
    H.map((h, i) => {
      const delta = hasS && hasP ? `${Math.round(Math.abs(devs.port[i] - devs.stbd[i]))}°` : '—';
      return `<button type="button" class="row" data-idx="${i}"><b>${fmt3(h)}</b>${cell(devs.port && devs.port[i], hasP, 'p')}<span class="delta">${delta}</span>${cell(devs.stbd && devs.stbd[i], hasS, 's')}<b>${fmtDev(table.dev[i])}</b></button>`;
    }).join('');

  const cv = $('#chart'), rowEls = [...root.querySelectorAll('#rows button.row')];
  /* Pick the nearest measured heading on the chart (snaps within a few degrees, otherwise a free cursor). */
  const pick = rawDeg => {
    const c = Math.max(0, Math.min(360, rawDeg));
    let bestIdx = 0, bestDist = Infinity;
    H.forEach((h, i) => { const d = Math.abs(((c - h + 540) % 360) - 180); if (d < bestDist) { bestDist = d; bestIdx = i; } });
    const snapped = bestDist <= Math.min(8, step * 0.22);
    return { c: snapped ? (c > 350 && H[bestIdx] === 0 ? 360 : H[bestIdx]) : Math.round(c), activeIdx: snapped ? bestIdx : null };
  };
  let hover = null, pinned = null;
  const cur = () => pinned || hover;

  function draw() {
    const st = cur();
    rowEls.forEach((el, i) => el.classList.toggle('active', st != null && st.activeIdx === i));
    const sets = [];
    if (hasP) sets.push({ pts: H.map((h, i) => [h, devs.port[i]]), color: '--port', shape: 'rose', size: 7.5 });
    if (hasS) sets.push({ pts: H.map((h, i) => [h, devs.stbd[i]]), color: '--stbd', shape: 'rose', size: 7.5 });
    const diffLinks = hasS && hasP ? H.map((h, i) => ({ h, d1: devs.port[i], d2: devs.stbd[i] })) : [];
    drawCurve(cv, {
      fit: F, title: false, overlapColor: '--ovl', diffLinks, sets,
      activeHeading: st && st.activeIdx != null ? H[st.activeIdx] : null,
      cursor: st ? st.c : null, readout: st != null, pinned: pinned != null
    });
  }

  /* Holding a round's button re-measures the pinned heading (or the start heading) of a swung round, or swings the missing round. */
  const remeasureIdx = () => { const st = cur(); return st && st.activeIdx != null ? st.activeIdx : gridIndex(n, s.setup.start); };
  const holdRound = dir => {
    const have = Boolean(s.rounds[dir]);
    const next = have ? startRemeasure(s, dir, remeasureIdx()) : startSecondRound(s);
    sess.save(next); go('measure');
  };
  /* A round that was never swung can only be started as the second round (its direction is fixed by Setup). */
  const canHold = dir => Boolean(s.rounds[dir]) || (!hasBothRounds(s) && missingRound(s) === dir);
  cleanup.push(hold($('#rePort'), HOLD_MS, () => holdRound('port'), () => canHold('port')));
  cleanup.push(hold($('#reStbd'), HOLD_MS, () => holdRound('stbd'), () => canHold('stbd')));
  cleanup.push(hold($('#abort'), HOLD_MS, () => { sess.clear(); go('start'); }));

  $('#save').onclick = () => {
    try {
      const t = store.addTable(table);
      if (!store.writeOk) notify();
      sess.clear();
      go('deviation', { id: t.id, from: 'start' });
    } catch (e) { console.error(e); notify('Could not save this table.'); }
  };

  rowEls.forEach((el, i) => {
    el.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse' || pinned) return; hover = { c: H[i], activeIdx: i }; draw(); });
    el.addEventListener('click', () => {
      if (pinned && pinned.activeIdx === i) { pinned = null; hover = null; } else pinned = { c: H[i], activeIdx: i };
      draw();
    });
  });
  $('#rows').addEventListener('pointerleave', () => { if (pinned) return; hover = null; draw(); });

  const hit = e => {
    const b = cv._plotBounds, r = cv.getBoundingClientRect();
    return b && b.pw ? pick(((e.clientX - r.left - b.padL) / b.pw) * 360) : null;
  };
  cv.addEventListener('pointermove', e => { if (pinned) return; hover = hit(e); draw(); });
  cv.addEventListener('pointerleave', () => { if (pinned) return; hover = null; draw(); });
  cv.addEventListener('click', e => {
    if (pinned) { pinned = null; hover = e.pointerType === 'mouse' ? hit(e) : null; } else pinned = hit(e);
    draw();
  });

  cleanup.push(onResize(root, draw));
  draw();
  return () => cleanup.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
}
