/* 7 · Settings: appearance, language (placeholder), about, hold to erase everything. */
import { hold, HOLD_MS } from '../ui/kit.js';
import { applyTheme } from '../ui/shell.js';

const chips = (key, opts, cur) =>
  `<div class="chips">${opts.map(([v, l, dis]) => `<button class="chip${v === cur ? ' on' : ''}" data-k="${key}" data-v="${v}"${dis ? ' disabled' : ''}>${l}</button>`).join('')}</div>`;

export function mount({ root, go, store, params }) {
  const cleanup = [];
  /* CLOSE returns to whichever screen opened Settings (start, or a deviation that keeps its own origin). */
  const back = () => (params.from === 'deviation' && params.id ? go('deviation', { id: params.id, from: params.origin }) : go('start'));

  function render() {
    cleanup.splice(0).forEach(fn => fn());
    root.innerHTML = `
      <div class="t" id="theme"><div class="k">Appearance</div>${chips('theme', [['light', 'LIGHT'], ['night', 'NIGHT'], ['auto', 'AUTO']], store.getTheme())}
        <div class="sub">Night is dim red for night vision. Auto follows the device.</div></div>
      <div class="t" id="lang"><div class="k">Language</div>${chips('lang', [['en', 'ENGLISH'], ['more', 'MORE LATER', true]], 'en')}</div>
      <div class="t alt" id="about"><div class="k">About</div><div class="sub">Deviator works fully offline. Everything stays on this device; there is no account and no server.</div></div>
      <button type="button" class="t danger" id="erase"><div class="k">Hold to erase</div><div class="btn">ERASE ALL DATA</div></button>
      <button class="t acc" id="close" type="button"><div class="v md">CLOSE</div></button>`;
    root.querySelectorAll('[data-k="theme"]').forEach(b => {
      b.onclick = () => { store.setTheme(b.dataset.v); applyTheme(store.getTheme()); render(); };
    });
    cleanup.push(hold(root.querySelector('#erase'), HOLD_MS, () => { store.eraseAll(); applyTheme('auto'); go('start'); }));
    root.querySelector('#close').onclick = back;
  }

  render();
  return () => cleanup.splice(0).forEach(fn => fn());
}
