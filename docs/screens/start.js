/* 1 · Start */
import { GLYPH, TRI_RIGHT } from '../ui/common.js';
import { newSession } from '../core/session.js';

export function mount({ root, go, store, sess }) {
  const saved = store.listTables().length;
  root.classList.toggle('nosaved', !saved);
  root.innerHTML = `
    <div class="t" id="brand">
      <a class="headrow" id="brandLink" href="https://deviator.navigart.net" target="_blank" rel="noopener noreferrer">
        <div class="name">DEVIATOR</div>${GLYPH}
      </a>
      <div class="state">Swing your compass. Measure your deviation.<br>Save deviation to convert any course.<br>Persist and use offline on any device.</div>
    </div>
    <button class="t acc" id="start" type="button">
      <div class="v start-row"><span>START</span>${TRI_RIGHT}</div>
      <div class="sub">New measurement</div>
    </button>
    ${saved ? `<button class="t alt" id="saved" type="button">
      <div class="headrow"><div class="k">Open saved · ${saved}</div>
        <svg class="ico" viewBox="2 3 24 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="22" height="20" rx="2"/><line x1="3" y1="10" x2="25" y2="10"/><line x1="3" y1="16" x2="25" y2="16"/><line x1="11" y1="10" x2="11" y2="24"/></svg>
      </div><div class="btn">Deviation</div></button>` : ''}
    <button class="t alt" id="settings" type="button">
      <div class="headrow"><div class="k">Settings</div>
        <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
      </div><div class="btn">Preferences</div></button>
    <div id="foot"><span><a href="https://github.com/gaboom/navigart-deviator/blob/main/LICENCE.md" target="_blank" rel="noopener noreferrer">&copy;</a> <a href="https://github.com/gaboom/navigart-deviator" target="_blank" rel="noopener noreferrer">2026</a> <a href="https://navigart.net" target="_blank" rel="noopener noreferrer">NAVIGART</a> by G&aacute;bor Csipek-Czigola</span></div>`;

  root.querySelector('#start').onclick = () => { sess.save(newSession()); go('setup'); };
  const savedBtn = root.querySelector('#saved');
  if (savedBtn) savedBtn.onclick = () => go('saved', { from: 'start' });
  root.querySelector('#settings').onclick = () => go('settings', { from: 'start' });
}
