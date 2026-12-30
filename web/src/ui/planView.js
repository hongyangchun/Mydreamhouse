import { PLAN_LEVELS, planToSvg, projectCameraToPlan } from '../config/floorPlan.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => Number(n).toFixed(1);
const svgLine = (cls, x1, y1, x2, y2, extra = '') =>
  `<line class="${cls}" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}"${extra}/>`;

/**
 * Render the loading overlay's architectural line-drawing SVG by reusing `planToSvg('1F')`.
 * Each wall, window, and door arc gets its true length as `stroke-dasharray` + staggered delay.
 */
export function buildLoadingPlanSvgMarkup(level = '1F') {
  const plan = planToSvg(level);
  const parts = [`<svg class="loading-plan-svg" viewBox="${plan.viewBox}" aria-hidden="true">`];
  let idx = 0;
  const strokeStyle = (len, baseDelay, step) => {
    const l = Math.max(4, Math.ceil(len));
    const delay = (baseDelay + (idx++) * step).toFixed(2);
    return ` stroke-dasharray="${l}" stroke-dashoffset="${l}" style="--dash:${l};--delay:${delay}s"`;
  };

  for (const w of plan.walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const sw = Math.max(1.6, w.strokeWidth * 0.65);
    parts.push(
      svgLine(`load-draw load-wall load-wall--${esc(w.kind)}`, w.x1, w.y1, w.x2, w.y2, ` stroke-width="${fmt(sw)}"${strokeStyle(len, 0.05, 0.035)}`)
    );
  }
  idx = 0;
  for (const op of plan.openings) {
    const len = Math.hypot(op.x2 - op.x1, op.y2 - op.y1);
    parts.push(svgLine('load-draw load-window', op.x1, op.y1, op.x2, op.y2, strokeStyle(len, 0.55, 0.04)));
  }
  idx = 0;
  for (const d of plan.doors) {
    if (d.kind === 'swing') {
      const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1) * 1.6;
      parts.push(`<path class="load-draw load-door" d="${d.arcPath}"${strokeStyle(len, 0.85, 0.045)}/>`);
    }
    const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
    parts.push(svgLine('load-draw load-door-leaf', d.x1, d.y1, d.x2, d.y2, strokeStyle(len, 0.85, 0.045)));
  }
  parts.push('</svg>');
  return parts.join('');
}

/**
 * Render an interactive SVG floorplan markup string for `level` ('1F' | '2F') with a live camera
 * location marker (`<g class="plan-marker">`) and room highlighting.
 */
export function buildPlanSvgMarkup(level, activeRoomId = null, currentRoomId = null) {
  const plan = planToSvg(level);
  const levelLabel = PLAN_LEVELS[level]?.label || level;
  const parts = [`<svg class="plan-svg" viewBox="${plan.viewBox}" role="group" aria-label="${esc(levelLabel)}交互式户型平面图">`];

  for (const r of plan.rooms) {
    const active = r.id === activeRoomId ? ' is-active' : '';
    const current = r.id === currentRoomId ? ' is-current' : '';
    parts.push(
      `<polygon class="plan-room plan-room--${esc(r.category)}${active}${current}" data-room="${esc(r.id)}" ` +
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

  parts.push(
    '<g class="plan-marker" data-plan-marker hidden>' +
    '<path class="plan-marker-cone" d="M 0 0 L 22 -11 A 24 24 0 0 1 22 11 Z"/>' +
    '<circle class="plan-marker-pulse" r="8"/>' +
    '<circle class="plan-marker-dot" r="4.5"/>' +
    '</g>'
  );
  parts.push('</svg>');
  return parts.join('');
}

export function createPlanView({ store, mount, statusEl = null, onSelectRoom, throttleMs = 120 }) {
  if (!mount) return { updateCameraPose: () => {}, refreshPose: () => {}, dispose: () => {} };

  let renderedLevel = null, renderedRoomId = null;
  let lastPoseUpdate = 0;
  let lastPose = null;
  let currentHighlightId = null;

  function applyPoseToDom(pose) {
    if (!pose) return;
    const level = renderedLevel || store.getState().planLevel;
    const proj = projectCameraToPlan(pose.pos, pose.dir, level);
    const marker = mount.querySelector('[data-plan-marker]');
    const onThisFloor = proj.detectedLevel === level && proj.inBounds;
    if (marker) {
      if (onThisFloor) {
        marker.removeAttribute('hidden');
        marker.setAttribute('transform', `translate(${fmt(proj.svgX)} ${fmt(proj.svgY)}) rotate(${fmt(proj.headingDeg)})`);
      } else {
        marker.setAttribute('hidden', '');
      }
    }
    const nextCurrent = onThisFloor ? proj.roomId : null;
    if (nextCurrent !== currentHighlightId) {
      mount.querySelectorAll('.plan-room.is-current').forEach((el) => el.classList.remove('is-current'));
      if (nextCurrent) mount.querySelector(`[data-room="${nextCurrent}"]`)?.classList.add('is-current');
      currentHighlightId = nextCurrent;
    }
    if (statusEl) {
      if (onThisFloor && proj.roomName) statusEl.textContent = `当前位置：${proj.roomName}`;
      else if (proj.inBounds && proj.detectedLevel !== level) statusEl.textContent = `当前在 ${proj.detectedLevel}（可切换楼层查看定位）`;
      else statusEl.textContent = '当前在建筑外围 / 庭院';
    }
  }

  const unsubscribe = store.subscribe((state) => {
    if (state.planLevel === renderedLevel && state.selectedRoomId === renderedRoomId) return;
    renderedLevel = state.planLevel;
    renderedRoomId = state.selectedRoomId;
    currentHighlightId = null;
    mount.innerHTML = buildPlanSvgMarkup(state.planLevel, state.selectedRoomId);
    applyPoseToDom(lastPose);
  });

  function updateCameraPose(posThree, dirThree, { force = false } = {}) {
    const now = performance.now();
    lastPose = { pos: posThree, dir: dirThree };
    if (!force && now - lastPoseUpdate < throttleMs) return;
    lastPoseUpdate = now;
    applyPoseToDom(lastPose);
  }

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
    updateCameraPose,
    refreshPose: () => { if (lastPose) applyPoseToDom(lastPose); },
    dispose() {
      unsubscribe();
      mount.removeEventListener('click', handleClick);
      mount.removeEventListener('keydown', handleKeyDown);
    },
  };
}
