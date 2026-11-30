/* 6 · Saved tables: open, rename inline, hold to delete. */
import { fmtDev, roundDev } from '../core/math.js';
import { fmtTime } from '../core/time.js';
import { esc, renameHtml, bindRename } from '../ui/common.js';
import { hold, HOLD_MS } from '../ui/kit.js';

const stats = t => {
  const rd = t.rounds === 'port' ? 'PORT' : t.rounds === 'stbd' ? 'STBD' : 'PORT-STBD';
  const avg = t.dev.length ? Math.round(t.dev.reduce((a, v) => a + Math.abs(v), 0) / t.dev.length) : 0;
  const worst = t.dev.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  return `${rd} ${t.n}x HEADING · D AVG ${roundDev(avg)}° MAX ${fmtDev(worst)}`;
};

export function mount({ root, go, store }) {
  let editId = null, showUtc = false;
  const cleanup = [];

  function render() {
    cleanup.splice(0).forEach(fn => fn());
    const items = store.listTables();
    const body = !items.length
      ? '<div class="t empty"><div class="k">No saved deviations</div><div class="sub">Complete a compass swing to save one automatically.</div></div>'
      : items.map(t => {
          if (editId === t.id) return `<div class="t edit-box" data-edit="${esc(t.id)}">${renameHtml(t.title)}</div>`;
          const has = Boolean(t.title && t.title.trim());
          const ts = sec => `<span class="ts-toggle" title="Switch local +TZ / UTC Z">${esc(fmtTime(t.createdAt, { utc: showUtc, sec }))}</span>`;
          return `<div class="item">
            <button type="button" class="t alt card" data-open="${esc(t.id)}">
              <div class="k">${esc(stats(t))}</div>
              <div class="title">${has ? esc(t.title) : ts(true)}</div>
              <div class="sub">${has ? ts(false) : '&nbsp;'}</div>
            </button>
            <div class="side-acts">
              <button type="button" class="t" data-ren="${esc(t.id)}">RENAME</button>
              <button type="button" class="t danger" data-del="${esc(t.id)}">DELETE</button>
            </div>
          </div>`;
        }).join('') + '<div class="spacer"></div>';
    root.innerHTML = `<div id="list">${body}</div><button class="t acc" id="close" type="button"><div class="v md">CLOSE</div></button>`;

    root.querySelectorAll('.ts-toggle').forEach(el => { el.onclick = e => { e.stopPropagation(); showUtc = !showUtc; render(); }; });
    root.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => go('deviation', { id: b.dataset.open, from: 'saved' }); });
    root.querySelectorAll('[data-ren]').forEach(b => {
      b.onclick = () => { editId = b.dataset.ren; render(); const i = root.querySelector('#renIn'); if (i) { i.focus(); i.select(); } };
    });
    root.querySelectorAll('[data-del]').forEach(b => {
      cleanup.push(hold(b, HOLD_MS, () => { store.deleteTable(b.dataset.del); editId = null; render(); }));
    });
    const box = root.querySelector('[data-edit]');
    if (box) bindRename(box, {
      onSave: title => { store.renameTable(editId, title); editId = null; render(); },
      onCancel: () => { editId = null; render(); }
    });
    root.querySelector('#close').onclick = () => go('start');
  }

  render();
  return () => cleanup.splice(0).forEach(fn => fn());
}
