import { BOOKMARKS, CUTAWAY_STAGES, NAV_MODES, ORBIT_TOOLS } from '../config/presets.js';
import {
  DEFAULT_ATMOSPHERE,
  LEGACY_MOOD_MAP,
  SEASONS,
  TIMES_OF_DAY,
  WEATHERS,
  composeAtmosphere,
} from '../config/atmosphereConfig.js';
import { DEFAULT_ESTATE_STYLE, ESTATE_STYLES } from '../config/colorPalettes.js';
import { PLAN_LEVELS } from '../config/floorPlan.js';

/**
 * Derive current architectural cutaway stage ('full' | '2f' | '1f') from layer visibility.
 */
export function getCutawayStage(visibility) {
  if (!visibility.secondFloor) return '1f';
  if (!visibility.roof) return '2f';
  return 'full';
}

/**
 * Centralized Single-Source-of-Truth store for all viewer UI & mode state.
 * Pure JS (zero DOM / Three.js imports) so invariants and transitions are unit-testable.
 */
export function createViewerStore(initialOverrides = {}) {
  const state = {
    navMode: 'orbit',
    orbitTool: 'rotate',
    season: DEFAULT_ATMOSPHERE.season,
    weather: DEFAULT_ATMOSPHERE.weather,
    timeOfDay: DEFAULT_ATMOSPHERE.timeOfDay,
    estateStyle: DEFAULT_ESTATE_STYLE,
    bookmark: 'aerial',
    planLevel: '1F',
    selectedRoomId: null,
    visibility: {
      roof: true,
      secondFloor: true,
      forest: true,
    },
    clayMode: false,
    audioEnabled: false,
    autoOrbit: false,
    statusMessage: '左键旋转 · 双击聚焦 · WASD/QE 飞巡 · R 复位',
    loading: {
      visible: true,
      progress: 0,
      label: '0%',
    },
    ...initialOverrides,
  };

  const listeners = new Set();

  function notify() {
    const snapshot = getState();
    listeners.forEach((listener) => listener(snapshot));
  }

  function getState() {
    return {
      ...state,
      cutawayStage: getCutawayStage(state.visibility),
      visibility: { ...state.visibility },
      loading: { ...state.loading },
    };
  }

  function subscribe(listener) {
    listeners.add(listener);
    listener(getState());
    return () => listeners.delete(listener);
  }

  function setNavMode(mode) {
    if (!NAV_MODES.includes(mode)) return;
    state.navMode = mode;
    state.autoOrbit = false;
    if (mode === 'walk') {
      state.selectedRoomId = null;
      state.visibility.roof = true;
      state.visibility.secondFloor = true;
      state.statusMessage = '已进入第一人称漫步：可上二楼、过空中吊桥进树屋，按 Esc 退出';
    } else {
      state.statusMessage =
        state.orbitTool === 'pan'
          ? '拖动平移模式：左键拖动画布自由巡视细节 · 滚轮指向缩放'
          : '轨道俯瞰模式：左键旋转 · 双击聚焦 · WASD/QE 飞巡 · R 复位';
    }
    notify();
  }

  function setOrbitTool(tool) {
    if (!ORBIT_TOOLS.includes(tool)) return;
    state.orbitTool = tool;
    if (state.navMode !== 'walk') {
      state.statusMessage =
        tool === 'pan'
          ? '拖动平移模式：左键拖动画布自由巡视细节 · 滚轮指向缩放'
          : '旋转视角模式：左键围绕庭院旋转 · 右键可随时平移';
    }
    notify();
  }

  function setSeason(seasonKey) {
    if (!SEASONS[seasonKey]) return;
    state.season = seasonKey;
    if (seasonKey !== 'winter' && state.weather === 'snow') {
      state.weather = 'clear';
    }
    const atmo = composeAtmosphere(state);
    state.statusMessage = `已切换节气：${atmo.label}`;
    notify();
  }

  function setWeather(weatherKey) {
    if (!WEATHERS[weatherKey]) return;
    state.weather = weatherKey;
    if (weatherKey === 'snow' && state.season !== 'winter') {
      state.season = 'winter';
    }
    const atmo = composeAtmosphere(state);
    state.statusMessage = `已切换天气：${atmo.label}`;
    notify();
  }

  function setTimeOfDay(timeKey) {
    if (!TIMES_OF_DAY[timeKey]) return;
    state.timeOfDay = timeKey;
    const atmo = composeAtmosphere(state);
    state.statusMessage = `已切换时段：${atmo.label}`;
    notify();
  }

  function setAtmosphere(partial = {}) {
    if (partial.season && SEASONS[partial.season]) state.season = partial.season;
    if (partial.weather && WEATHERS[partial.weather]) state.weather = partial.weather;
    if (partial.timeOfDay && TIMES_OF_DAY[partial.timeOfDay]) state.timeOfDay = partial.timeOfDay;
    if (state.weather === 'snow') state.season = 'winter';
    const atmo = composeAtmosphere(state);
    state.statusMessage = `已切换环境：${atmo.label}`;
    notify();
  }

  function setMood(moodKey) {
    const mapped = LEGACY_MOOD_MAP[moodKey];
    if (!mapped) return;
    setAtmosphere(mapped);
  }

  function selectBookmark(key) {
    const bm = BOOKMARKS[key];
    if (!bm) return;
    state.bookmark = key;
    state.selectedRoomId = null;
    state.autoOrbit = false;
    if (state.navMode === 'walk') {
      state.navMode = 'orbit';
    }
    state.visibility.roof = bm.roof;
    state.visibility.secondFloor = bm.sec;
    state.statusMessage = bm.cruise
      ? '正在泛舟巡湖：缓缓绕湖饱览山水幽居全貌（拖拽即可接管）'
      : `已切换视角：${bm.label}`;
    notify();
  }

  function setPlanLevel(level) {
    if (!(level in PLAN_LEVELS) || state.planLevel === level) return;
    state.planLevel = level;
    notify();
  }

  function selectRoom(room) {
    if (!room?.id || !(room.level in PLAN_LEVELS)) return;
    state.navMode = 'orbit';
    state.autoOrbit = false;
    state.planLevel = room.level;
    state.selectedRoomId = room.id;
    state.visibility.roof = false;
    state.visibility.secondFloor = room.level === '2F';
    state.statusMessage = `已飞至：${room.name}`;
    notify();
  }

  function cycleCutaway() {
    const cur = getCutawayStage(state.visibility);
    const next = cur === 'full' ? '2f' : cur === '2f' ? '1f' : 'full';
    const cfg = CUTAWAY_STAGES[next];
    if (state.navMode === 'walk') {
      state.navMode = 'orbit';
    }
    state.selectedRoomId = null;
    state.visibility.roof = cfg.roof;
    state.visibility.secondFloor = cfg.secondFloor;
    state.statusMessage =
      next === '2f'
        ? '剖切：已隐藏屋顶，查看二层 L 型双套房'
        : next === '1f'
          ? '剖切：已隐藏二层，查看一层无柱客厅与全屋户型'
          : '剖切：已恢复完整建筑外观';
    notify();
  }

  function setEstateStyle(styleKey) {
    const cfg = ESTATE_STYLES[styleKey];
    if (!cfg) return;
    state.estateStyle = styleKey;
    state.visibility.roof = true;
    state.visibility.secondFloor = true;
    state.statusMessage = `已切换整宅风格：${cfg.label}`;
    notify();
  }

  function setLayerVisibility(layer, visible) {
    if (!(layer in state.visibility)) return;
    state.visibility[layer] = Boolean(visible);
    notify();
  }

  function setClayMode(enabled) {
    state.clayMode = Boolean(enabled);
    state.statusMessage = state.clayMode
      ? '已开启白模素模模式（保留玻璃与湖面反射）'
      : '已恢复实景 PBR 贴图材质';
    notify();
  }

  function setAudioEnabled(enabled) {
    state.audioEnabled = Boolean(enabled);
    state.statusMessage = state.audioEnabled
      ? '已开启空间环境音效（瀑布、炉火、惊鹿、细雨与鸟鸣）'
      : '已静音空间环境音效';
    notify();
  }

  /**
   * Slow 360° auto-orbit is an orbit-mode-only affordance: it is refused in walk mode and
   * automatically cleared by setNavMode / selectBookmark (any explicit camera intent wins).
   */
  function setAutoOrbit(enabled) {
    const next = Boolean(enabled);
    if (next && state.navMode === 'walk') return;
    if (state.autoOrbit === next) return;
    state.autoOrbit = next;
    state.statusMessage = next
      ? '已开启 360° 慢速环拍：拖拽画布或按 WASD 即可接管'
      : '已停止环拍 · 左键旋转 · 双击聚焦 · WASD/QE 飞巡 · R 复位';
    notify();
  }

  function toggleAutoOrbit() {
    setAutoOrbit(!state.autoOrbit);
  }

  function setStatus(message) {
    state.statusMessage = String(message);
    notify();
  }

  function setLoading(partial) {
    state.loading = { ...state.loading, ...partial };
    notify();
  }

  return {
    getState,
    subscribe,
    setNavMode,
    setOrbitTool,
    setSeason,
    setWeather,
    setTimeOfDay,
    setAtmosphere,
    setMood,
    cycleCutaway,
    setEstateStyle,
    selectBookmark,
    setPlanLevel,
    selectRoom,
    setLayerVisibility,
    setClayMode,
    setAudioEnabled,
    setAutoOrbit,
    toggleAutoOrbit,
    setStatus,
    setLoading,
  };
}
