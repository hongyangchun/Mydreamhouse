import { PLAN_LEVELS, planToSvg } from '../config/floorPlan.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => Number(n).toFixed(1);
const svgLine = (cls, x1, y1, x2, y2, extra = '') =>
  `<line class="${cls}" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}"${extra}/>`;

/**
 * Render an interactive SVG floorplan markup string for `level` ('1F' | '2F').
 * Pure string function (zero DOM dependencies) for unit-testing and mount rendering.
 */
export function buildPlanSvgMarkup(level, activeRoomId = null) {
  const plan = planToSvg(level);
  const levelLabel = PLAN_LEVELS[level]?.label || level;
  const parts = [`<svg class="plan-svg" viewBox="${plan.viewBox}" role="group" aria-label="${esc(levelLabel)}交互式户型平面图">`];

  for (const r of plan.rooms) {
    const active = r.id === activeRoomId ? ' is-active' : '';
    parts.push(
      `<polygon class="plan-room plan-room--${esc(r.category)}${active}" data-room="${esc(r.id)}" ` +
      `role="button" tabindex="0" aria-label="${esc(r.name)} ${r.area.toFixed(1)} 平方米" points="${r.points}">` +
      `<title>${esc(r.name)} · ${r.area.toFixed(1)} m²</title></polygon>`
    );
  }
  for (const w of plan.walls) {
    parts.push(svgLine(`plan-wall plan-wall--${esc(w.kind)}`, w.x1, w.y1, w.x2, w.y2, ` stroke-width="${fmt(w.strokeWidth)}"`));
  }
  for (const op of plan.openings) {
    parts.push(svgLine('plan-window', op.x1, op.y1, op.x2, op.y2));
  }
  for (const d of plan.doors) {
    if (d.kind === 'swing') parts.push(`<path class="plan-door-arc" d="${d.arcPath}"/>`);
    parts.push(svgLine('plan-door-leaf', d.x1, d.y1, d.x2, d.y2));
  }
  for (const r of plan.rooms) {
    const lx = fmt(r.labelX), ly = fmt(r.labelY);
    parts.push(
      r.compact
        ? `<text class="plan-label" x="${lx}" y="${ly}">${esc(r.name)}</text>`
        : `<text class="plan-label" x="${lx}" y="${ly}"><tspan x="${lx}" dy="-4.5">${esc(r.name)}</tspan><tspan class="plan-label-area" x="${lx}" dy="11">${r.area.toFixed(1)} m²</tspan></text>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

export function createPlanView({ store, mount, onSelectRoom }) {
  if (!mount) return { dispose: () => {} };

  let renderedLevel = null, renderedRoomId = null;
  const unsubscribe = store.subscribe((state) => {
    if (state.planLevel === renderedLevel && state.selectedRoomId === renderedRoomId) return;
    renderedLevel = state.planLevel;
    renderedRoomId = state.selectedRoomId;
    mount.innerHTML = buildPlanSvgMarkup(state.planLevel, state.selectedRoomId);
  });

  const pickRoom = (target) => target?.closest?.('[data-room]')?.dataset.room || null;
  const handleClick = (e) => {
    const id = pickRoom(e.target);
    if (id) onSelectRoom?.(id);
  };
  const handleKeyDown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const id = pickRoom(e.target);
    if (!id) return;
    e.preventDefault();
    onSelectRoom?.(id);
  };

  mount.addEventListener('click', handleClick);
  mount.addEventListener('keydown', handleKeyDown);

  return {
    dispose() {
      unsubscribe();
      mount.removeEventListener('click', handleClick);
      mount.removeEventListener('keydown', handleKeyDown);
    },
  };
}
