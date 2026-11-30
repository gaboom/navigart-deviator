/* Single-page state router. Screens are modules exporting `mount(ctx) → dispose`; exactly one is mounted at a time.
   Screens outside a measurement session record their resume point in `deviator.nav` (AGENTS.md §2 item 5, §3). */

const NAV_SCREENS = ['deviation', 'saved', 'settings'];

export function createRouter({ root, store, screens, base, intercept }) {
  let dispose = null, current = null;

  /**
   * Show a screen. `params` are plain data (id, from, origin); only those three are persisted in `nav`.
   * `intercept(name, params)` may redirect (e.g. start → a still-active measurement session).
   */
  function go(name, params = {}) {
    if (intercept) [name, params] = intercept(name, params);
    if (!screens[name]) throw new Error(`unknown screen: ${name}`);
    if (dispose) { try { dispose(); } catch (e) { console.error(e); } dispose = null; }
    current = name;
    if (NAV_SCREENS.includes(name)) {
      const nav = { screen: name };
      for (const k of ['id', 'from', 'origin']) if (params[k] != null) nav[k] = params[k];
      store.setNav(nav);
    } else {
      store.setNav(null);
    }
    root.className = `app ${name}`;
    root.replaceChildren();
    dispose = screens[name].mount({ ...base, root, go, params }) || null;
  }

  return { go, get current() { return current; } };
}
