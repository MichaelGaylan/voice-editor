/* The colors of the whole window. The same themes, under the same names, as Camera Console.
   Loaded before the page is drawn, so the window never flashes in another color. */
(() => {
  const KEY = 'voiceeditor.theme.v1', PARTS = ['bg', 'panel', 'ink', 'accent', 'bar'];
  const T = (label, bg, panel, ink, accent, bar) => ({ label, bg, panel, ink, accent, bar });
  const THEMES = {
    classic: T('Classic (light grey, like Windows)', '#f0f0f0', '#ffffff', '#000000', '#0078d7', '#e7ecf3'),
    dark: T('Dark', '#1e1f22', '#2b2d31', '#e8e8e8', '#4ea1ff', '#2b2d31'),
    blue: T('Blue', '#e8eef7', '#ffffff', '#0b1a33', '#1f5fbf', '#cfdcf0'),
    contrast: T('High contrast', '#ffffff', '#ffffff', '#000000', '#0000c8', '#ffffff'),
    walnut: T('Walnut', '#18100a', '#2b2119', '#b9b1aa', '#9b8c7e', '#2b2119'),
    leather: T('Leather', '#451e09', '#5e3115', '#efc9a0', '#e5a560', '#5e3115'),
    stone: T('Stone', '#e2e2e1', '#f1f1f1', '#111111', '#6e6056', '#c3bdb8'),
    midnight: T('Midnight blue', '#0b0b0f', '#181c2b', '#a1a7d0', '#6d85bc', '#181c2b'),
    rose: T('Rose', '#cddedd', '#dfefef', '#111111', '#9c3948', '#e2aeaf'),
    coffee: T('Coffee', '#2e241d', '#453a31', '#dfcdb9', '#caab8b', '#453a31'),
    blush: T('Blush', '#e1e0e2', '#f0eff2', '#111111', '#b32d2e', '#f0ced0'),
    linen: T('Linen', '#e2e2e1', '#f0f0ef', '#111111', '#646262', '#f4cfc1'),
    lime: T('Lime and indigo', '#96d317', '#97e200', '#151a80', '#335302', '#8bd003'),
    orchid: T('Orchid', '#d9a9c3', '#e5bed3', '#111111', '#5c3842', '#e2a8a2'),
    nightsky: T('Night sky', '#040205', '#0d0723', '#f1f1f1', '#7a7cb8', '#1f1724')
  };
  const isColor = c => /^#[0-9a-f]{6}$/i.test(c);
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const light = c => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const mix = (a, b, part) => { const y = rgb(b); return '#' + rgb(a).map((v, i) => Math.round(v * part + y[i] * (1 - part)).toString(16).padStart(2, '0')).join(''); };

  let now = { name: 'classic', custom: null };
  const colors = (t = now) => t.name === 'custom' ? { ...THEMES.classic, ...t.custom } : THEMES[t.name];
  /* Quieter text and the warning color are worked out from the theme, and stay readable on all of its surfaces. */
  function shades(t) {
    const on = [t.bg, t.panel, t.bar], least = c => Math.min(...on.map(b => contrast(c, b)));
    let mute = t.ink; for (let p = .66; p < 1; p += .04) { const c = mix(t.ink, t.bg, p); if (least(c) >= 4.6) { mute = c; break; } }
    const warn = ['#b33c00', '#8a2c00', '#5c1a00', '#ffb900', '#ffd27a'].find(c => least(c) >= 4.5) || t.ink;
    return { mute, warn };
  }
  function apply(name, custom) {
    if (custom) custom = Object.fromEntries(PARTS.map(k => [k, isColor(custom[k]) ? custom[k].toLowerCase() : THEMES.classic[k]]));
    now = { name: name === 'custom' && custom || THEMES[name] ? name : 'classic', custom: custom || now.custom };
    const t = colors(), dark = light(t.bg) < .18, root = document.documentElement, s = shades(t);
    for (const [k, v] of Object.entries({ bg: t.bg, panel: t.panel, ink: t.ink, hi: t.accent, bar: t.bar, ...s })) root.style.setProperty('--' + k, v);
    root.dataset.theme = now.name; root.style.colorScheme = dark ? 'dark' : 'light';
    window.desk?.look?.(dark); // Windows' own title bar
  }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(now)); } catch (e) {} };
  let was = null; try { was = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  apply(was?.name, was?.custom);
  window.themes = { THEMES, PARTS, apply, keep, colors, contrast, shades, get now() { return now; } };
})();
