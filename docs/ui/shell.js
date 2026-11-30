/* App shell behaviour: theme, portrait lock, tilt guard, disabled browser interactions, history back-trap (AGENTS.md §2 items 1 and 5). */

/** Apply the stored appearance preference. `auto` follows the device. */
export function applyTheme(pref) {
  const night = pref === 'night' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('night', night);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = night ? '#000000' : '#1a1a1a';
  return night;
}

/** Re-apply `auto` when the system theme flips while the app is open. Returns a disposer. */
export function followSystemTheme(getPref) {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const on = () => { if (getPref() === 'auto') applyTheme('auto'); };
  mq.addEventListener('change', on);
  return () => mq.removeEventListener('change', on);
}

export function installGuards() {
  /* Right-click / long-press menu, text selection and native dragging are off everywhere except inside inputs. */
  ['contextmenu', 'dragstart', 'selectstart'].forEach(ev =>
    window.addEventListener(ev, e => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault();
    }, { capture: true })
  );

  /* Small landscape screens that ignore the orientation lock get a full-screen rotate prompt (CSS decides when it shows). */
  const tg = document.createElement('div');
  tg.className = 'tilt-guard';
  tg.innerHTML = '<div class="icon">↻</div><div class="title">Portrait orientation only</div><div class="hint">Please rotate your device upright to continue.</div>';
  document.body.appendChild(tg);

  const lock = () => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('portrait-primary').catch(() => {}); } catch (e) { /* unsupported */ } };
  lock();
  window.addEventListener('pointerdown', lock, { once: true });
}

/** Make the system/edge-back gesture a no-op: keep one extra history entry and re-push it on every back. */
export function installBackTrap() {
  try {
    history.replaceState({ deviator: 0 }, '');
    history.pushState({ deviator: 1 }, '');
    window.addEventListener('popstate', () => { history.pushState({ deviator: 1 }, ''); });
  } catch (e) { /* history unavailable (sandboxed frame) */ }
}
