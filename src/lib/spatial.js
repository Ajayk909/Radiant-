// Arrow keys move focus to the nearest control in that direction, for TV remotes and keyboards.
// Only when something already has focus; text fields, sliders, menus and lists that handle arrows themselves are left alone.
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const SEL = 'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select, [tabindex="0"]';
const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };

export function startSpatial() {
  addEventListener('keydown', (e) => {
    const d = DIRS[e.key], from = document.activeElement;
    if (!d || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    if (!from || from === document.body || from.matches('input:not([type=checkbox]):not([type=radio]), textarea, select, [role=slider], [role=option], [role=menuitem], video, audio')) return;
    if (from.closest('[role=listbox], [role=menu], [role=tablist], .np-seek')) return;
    // Stay inside an open panel
    const scope = from.closest('[role=dialog]') || document.querySelector('[role=dialog][aria-modal=true]') || document.querySelector('.app') || document.body;
    const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestD = Infinity;
    for (const el of scope.querySelectorAll(SEL)) {
      if (el === from || el.closest('[inert]') || !visible(el)) continue;
      const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay, along = dx * d[0] + dy * d[1];
      if (along <= 4) continue;
      // Edges overlapping in the other direction count as straight ahead
      const overlap = d[0] ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const side = overlap > 0 ? 0 : Math.abs(d[0] ? dy : dx);
      const dist = along + side * 2.5;
      if (dist < bestD) { bestD = dist; best = el; }
    }
    if (!best) return;
    e.preventDefault();
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
