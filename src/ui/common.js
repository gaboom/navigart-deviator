/* Small helpers shared by several screens. Titles come from the user and from share links: always escape before innerHTML. */

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const TYPE_EXAMPLES = [
  'Main navigation compass',
  'Hand bearing compass',
  'Chart table compass',
  'Gyrocompass heading',
  'iPad',
  'Smart watch'
];

/** Apply a compass-type example to the title: replaces an empty/example-only title, else appends after the boat name. */
export function applyTypeExample(current, example) {
  const trimmed = (current || '').trim();
  if (!trimmed || TYPE_EXAMPLES.includes(trimmed)) return example;
  const base = trimmed.split(' · ')[0].trim();
  return base ? `${base} · ${example}` : example;
}

export const TRI_RIGHT = '<svg viewBox="0 0 86 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><polygon points="0,0 86,50 0,100" fill="currentColor"/></svg>';
export const TRI_LEFT = '<svg viewBox="0 0 86 100" aria-hidden="true"><polygon points="86,0 0,50 86,100" fill="currentColor"/></svg>';

/** The Deviator curve-and-dot glyph (also the source of every app icon). */
export const GLYPH = `<svg viewBox="0 13 120 54" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true">
  <line x1="4" y1="40" x2="116" y2="40" stroke-width="1.5" opacity=".5"/>
  <path d="M4 40 C 24 6, 44 6, 60 40 S 96 74, 116 40"/>
  <circle cx="60" cy="40" r="5" fill="currentColor"/>
</svg>`;

/** Markup of the shared rename editor (title input, type examples, CANCEL / SAVE TITLE). */
export const renameHtml = title => `
  <div class="k">Rename · boat name &amp; compass type</div>
  <input class="ren-in" id="renIn" value="${esc(title)}" maxlength="120" placeholder="e.g. Kittiwake · Main navigation compass" autocomplete="off" spellcheck="false">
  <div class="k">Examples · tap type to apply</div>
  <div class="ex-chips" id="renChips">${TYPE_EXAMPLES.map(ex => `<button type="button" class="ex-chip${(title || '').includes(ex) ? ' on' : ''}" data-ex="${esc(ex)}">${esc(ex)}</button>`).join('')}</div>
  <div class="edit-acts">
    <button type="button" class="t alt" id="renCancel">CANCEL</button>
    <button type="button" class="t acc" id="renSave">SAVE TITLE</button>
  </div>`;

/** Wire the rename editor rendered by renameHtml inside `scope`. */
export function bindRename(scope, { onSave, onCancel }) {
  const input = scope.querySelector('#renIn');
  const sync = () => scope.querySelectorAll('[data-ex]').forEach(x => x.classList.toggle('on', input.value.includes(x.dataset.ex)));
  const save = () => onSave(input.value.trim());
  scope.querySelector('#renCancel').onclick = onCancel;
  scope.querySelector('#renSave').onclick = save;
  input.oninput = sync;
  input.onkeydown = e => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') onCancel(); };
  scope.querySelectorAll('[data-ex]').forEach(ch => {
    ch.onclick = () => { input.value = applyTypeExample(input.value, ch.dataset.ex); sync(); input.focus(); };
  });
  return input;
}

/** Brief visual flash used on tapped tiles and ± buttons. */
export function flash(el, ms = 120) {
  el.classList.add('flash');
  clearTimeout(el._ft);
  el._ft = setTimeout(() => el.classList.remove('flash'), ms);
}
