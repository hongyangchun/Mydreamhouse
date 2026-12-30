import { BOOKMARKS, CUTAWAY_STAGES, DEFAULT_BOOKMARK, NAV_MODES, ORBIT_TOOLS } from '../config/presets.js';
import { DEFAULT_ATMOSPHERE, SEASONS, TIMES_OF_DAY, WEATHERS, composeAtmosphere } from '../config/atmosphereConfig.js';
import { DEFAULT_ESTATE_STYLE, ESTATE_STYLES } from '../config/colorPalettes.js';
import { PLAN_LEVELS } from '../config/floorPlan.js';

export function getCutawayStage(visibility) {
  return !visibility.secondFloor ? '1f' : !visibility.roof ? '2f' : 'full';
}

/**
 * Centralized Single-Source-of-Truth store for all viewer UI & mode state.
 * Pure JS (zero DOM / Three.js imports) so invariants and transitions are unit-testable.
 */
export function createViewerStore(initialOverrides = {}) {
  const state = {
    navMode: 'orbit',
    orbitTool: 'rotate',
    ...DEFAULT_ATMOSPHERE,
    estateStyle: DEFAULT_ESTATE_STYLE,
    bookmark: DEFAULT_BOOKMARK,
    planLevel: '1F',
    selectedRoomId: null,
    visibility: { roof: true, secondFloor: true, forest: true },
    clayMode: false,
    audioEnabled: false,
    autoOrbit: false,
    statusMessage: '左键旋转 · 双击聚焦 · WASD/QE 飞巡 · R 复位',
    loading: { visible: true, progress: 0, label: '0%' },
    ...initialOverrides,
  };

  const listeners = new Set();

  const getState = () => ({
    ...state,
    cutawayStage: getCutawayStage(state.visibility),
    visibility: { ...state.visibility },
    loading: { ...state.loading },
  });

  const commit = (message) => {
    if (message !== undefined) state.statusMessage = String(message);
    const snapshot = getState();
    listeners.forEach((listener) => listener(snapshot));
  };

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
      commit('已进入第一人称漫步：可上二楼、过空中吊桥进树屋，按 Esc 退出');
    } else {
      commit(
        state.orbitTool === 'pan'
          ? '拖动平移模式：左键拖动画布自由巡视细节 · 滚轮指向缩放'
          : '轨道俯瞰模式：左键旋转 · 双击聚焦 · WASD/QE 飞巡 · R 复位'
      );
    }
  }

  function setOrbitTool(tool) {
    if (!ORBIT_TOOLS.includes(tool)) return;
    state.orbitTool = tool;
    commit(
      state.navMode === 'walk'
        ? undefined
        : tool === 'pan'
          ? '拖动平移模式：左键拖动画布自由巡视细节 · 滚轮指向缩放'
          : '旋转视角模式：左键围绕庭院旋转 · 右键可随时平移'
    );
  }

  function setSeason(seasonKey) {
    if (!SEASONS[seasonKey]) return;
    state.season = seasonKey;
    if (seasonKey !== 'winter' && state.weather === 'snow') state.weather = 'clear';
    commit(`已切换节气：${composeAtmosphere(state).label}`);
  }

  function setWeather(weatherKey) {
    if (!WEATHERS[weatherKey]) return;
    state.weather = weatherKey;
    if (weatherKey === 'snow' && state.season !== 'winter') state.season = 'winter';
    commit(`已切换天气：${composeAtmosphere(state).label}`);
  }

  function setTimeOfDay(timeKey) {
    if (!TIMES_OF_DAY[timeKey]) return;
    state.timeOfDay = timeKey;
    commit(`已切换时段：${composeAtmosphere(state).label}`);
  }

  function setAtmosphere(partial = {}) {
    if (partial.season && SEASONS[partial.season]) state.season = partial.season;
    if (partial.weather && WEATHERS[partial.weather]) state.weather = partial.weather;
    if (partial.timeOfDay && TIMES_OF_DAY[partial.timeOfDay]) state.timeOfDay = partial.timeOfDay;
    if (state.weather === 'snow') state.season = 'winter';
    commit(`已切换环境：${composeAtmosphere(state).label}`);
  }

  function selectBookmark(key) {
    const bm = BOOKMARKS[key];
    if (!bm) return;
    state.bookmark = key;
    state.selectedRoomId = null;
    state.autoOrbit = false;
    if (state.navMode === 'walk') state.navMode = 'orbit';
    state.visibility.roof = bm.roof;
    state.visibility.secondFloor = bm.sec;
    commit(bm.cruise ? '正在泛舟巡湖：缓缓绕湖饱览山水幽居全貌（拖拽即可接管）' : `已切换视角：${bm.label}`);
  }

  function setPlanLevel(level) {
    if (!(level in PLAN_LEVELS) || state.planLevel === level) return;
    state.planLevel = level;
    commit();
  }

  function selectRoom(room) {
    if (!room?.id || !(room.level in PLAN_LEVELS)) return;
    state.navMode = 'orbit';
    state.autoOrbit = false;
    state.planLevel = room.level;
    state.selectedRoomId = room.id;
    state.visibility.roof = false;
    state.visibility.secondFloor = room.level === '2F';
    commit(`已飞至：${room.name}`);
  }

  function cycleCutaway() {
    const cur = getCutawayStage(state.visibility);
    const next = cur === 'full' ? '2f' : cur === '2f' ? '1f' : 'full';
    const cfg = CUTAWAY_STAGES[next];
    if (state.navMode === 'walk') state.navMode = 'orbit';
    state.selectedRoomId = null;
    state.visibility.roof = cfg.roof;
    state.visibility.secondFloor = cfg.secondFloor;
    commit(
      next === '2f'
        ? '剖切：已隐藏屋顶，查看二层 L 型双套房'
        : next === '1f'
          ? '剖切：已隐藏二层，查看一层无柱客厅与全屋户型'
          : '剖切：已恢复完整建筑外观'
    );
  }

  function setEstateStyle(styleKey) {
    const cfg = ESTATE_STYLES[styleKey];
    if (!cfg) return;
    state.estateStyle = styleKey;
    state.visibility.roof = true;
    state.visibility.secondFloor = true;
    commit(`已切换整宅风格：${cfg.label}`);
  }

  function setLayerVisibility(layer, visible) {
    if (!(layer in state.visibility)) return;
    state.visibility[layer] = Boolean(visible);
    commit();
  }

  function setClayMode(enabled) {
    state.clayMode = Boolean(enabled);
    commit(state.clayMode ? '已开启白模素模模式（保留玻璃与湖面反射）' : '已恢复实景 PBR 贴图材质');
  }

  function setAudioEnabled(enabled) {
    state.audioEnabled = Boolean(enabled);
    commit(state.audioEnabled ? '已开启空间环境音效（瀑布、炉火、惊鹿、细雨与鸟鸣）' : '已静音空间环境音效');
  }

  function setAutoOrbit(enabled) {
    const next = Boolean(enabled);
    if ((next && state.navMode === 'walk') || state.autoOrbit === next) return;
    state.autoOrbit = next;
    commit(
      next
        ? '已开启 360° 慢速环拍：拖拽画布或按 WASD 即可接管'
        : '已停止环拍 · 左键旋转 · 双击聚焦 · WASD/QE 飞巡 · R 复位'
    );
  }

  function setLoading(partial) {
    state.loading = { ...state.loading, ...partial };
    commit();
  }

  return {
    getState, subscribe, setNavMode, setOrbitTool, setSeason, setWeather, setTimeOfDay,
    setAtmosphere, cycleCutaway, setEstateStyle, selectBookmark, setPlanLevel, selectRoom,
    setLayerVisibility, setClayMode, setAudioEnabled, setAutoOrbit,
    toggleAutoOrbit: () => setAutoOrbit(!state.autoOrbit),
    setStatus: (message) => commit(message),
    setLoading,
  };
}
