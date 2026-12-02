import { PLAN_LEVELS, planToSvg } from '../config/floorPlan.js';

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const fmt = (n) => Number(n).toFixed(1);

/**
 * Render an interactive SVG floorplan markup string for `level` ('1F' | '2F').
 * Pure string function (zero DOM dependencies) for unit-testing and mount rendering.
 */
export function buildPlanSvgMarkup(level, activeRoomId = null) {
  const plan = planToSvg(level);
  const levelLabel = PLAN_LEVELS[level]?.label || level;
  const parts = [
    `<svg class="plan-svg" viewBox="${plan.viewBox}" role="group" aria-label="${esc(levelLabel)}交互式户型平面图">`,
  ];

  for (const r of plan.rooms) {
    const active = r.id === activeRoomId ? ' is-active' : '';
    const areaStr = `${r.area.toFixed(1)} m²`;
    parts.push(
      `<polygon class="plan-room plan-room--${esc(r.category)}${active}" data-room="${esc(r.id)}" ` +
      `role="button" tabindex="0" aria-label="${esc(r.name)} ${r.area.toFixed(1)} 平方米" points="${r.points}">` +
      `<title>${esc(r.name)} · ${areaStr}</title></polygon>`
    );
  }

  for (const w of plan.walls) {
    parts.push(
      `<line class="plan-wall plan-wall--${esc(w.kind)}" x1="${fmt(w.x1)}" y1="${fmt(w.y1)}" ` +
      `x2="${fmt(w.x2)}" y2="${fmt(w.y2)}" stroke-width="${fmt(w.strokeWidth)}"/>`
    );
  }

  for (const op of plan.openings) {
    parts.push(
      `<line class="plan-window" x1="${fmt(op.x1)}" y1="${fmt(op.y1)}" x2="${fmt(op.x2)}" y2="${fmt(op.y2)}"/>`
    );
  }

  for (const d of plan.doors) {
    if (d.kind === 'swing') {
      parts.push(`<path class="plan-door-arc" d="${d.arcPath}"/>`);
    }
    parts.push(
      `<line class="plan-door-leaf" x1="${fmt(d.x1)}" y1="${fmt(d.y1)}" x2="${fmt(d.x2)}" y2="${fmt(d.y2)}"/>`
    );
  }

  for (const r of plan.rooms) {
    if (r.compact) {
      parts.push(
        `<text class="plan-label" x="${fmt(r.labelX)}" y="${fmt(r.labelY)}">${esc(r.name)}</text>`
      );
    } else {
      parts.push(
        `<text class="plan-label" x="${fmt(r.labelX)}" y="${fmt(r.labelY)}">` +
        `<tspan x="${fmt(r.labelX)}" dy="-4.5">${esc(r.name)}</tspan>` +
        `<tspan class="plan-label-area" x="${fmt(r.labelX)}" dy="11">${r.area.toFixed(1)} m²</tspan>` +
        `</text>`
      );
    }
  }

  parts.push('</svg>');
  return parts.join('');
}

/**
 * Mount and manage the interactive SVG floorplan inside `#plan-view`.
 */
export function createPlanView({ store, mount, onSelectRoom }) {
  if (!mount) {
    return { dispose: () => {} };
  }

  let renderedLevel = null;
  let renderedRoomId = null;

  const unsubscribe = store.subscribe((state) => {
    if (state.planLevel === renderedLevel && state.selectedRoomId === renderedRoomId) return;
    renderedLevel = state.planLevel;
    renderedRoomId = state.selectedRoomId;
    mount.innerHTML = buildPlanSvgMarkup(state.planLevel, state.selectedRoomId);
  });

  function activateRoom(target) {
    const poly = target?.closest?.('[data-room]');
    if (!poly) return;
    onSelectRoom?.(poly.dataset.room);
  }

  function handleClick(e) {
    activateRoom(e.target);
  }

  function handleKeyDown(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const poly = e.target?.closest?.('[data-room]');
    if (!poly) return;
    e.preventDefault();
    onSelectRoom?.(poly.dataset.room);
  }

  mount.addEventListener('click', handleClick);
  mount.addEventListener('keydown', handleKeyDown);

  function dispose() {
    unsubscribe();
    mount.removeEventListener('click', handleClick);
    mount.removeEventListener('keydown', handleKeyDown);
  }

  return { dispose };
}
