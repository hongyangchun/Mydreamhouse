import { BOOKMARKS, CUTAWAY_STAGES, MOOD_PRESETS, NAV_MODES, ORBIT_TOOLS, ROOF_STYLES } from '../config/presets.js';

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
    mood: 'afternoon',
    roofStyle: 'aman',
    bookmark: 'aerial',
    visibility: {
      roof: true,
      secondFloor: true,
      forest: true,
    },
    clayMode: false,
    audioEnabled: false,
    statusMessage: '左键旋转 · 切「拖动」平移看细节 · 滚轮指向缩放',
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
    if (mode === 'walk') {
      state.visibility.roof = true;
      state.visibility.secondFloor = true;
      state.statusMessage = '已进入第一人称漫步：可上二楼、过空中吊桥进树屋，按 Esc 退出';
    } else {
      state.statusMessage =
        state.orbitTool === 'pan'
          ? '拖动平移模式：左键拖动画布自由巡视细节 · 滚轮指向缩放'
          : '轨道俯瞰模式：左键旋转 · 切「拖动」平移看细节 · 滚轮指向缩放';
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

  function setMood(moodKey) {
    const preset = MOOD_PRESETS[moodKey];
    if (!preset) return;
    state.mood = moodKey;
    state.statusMessage = `已切换天时：${preset.label}`;
    notify();
  }

  function selectBookmark(key) {
    const bm = BOOKMARKS[key];
    if (!bm) return;
    state.bookmark = key;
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

  function cycleCutaway() {
    const cur = getCutawayStage(state.visibility);
    const next = cur === 'full' ? '2f' : cur === '2f' ? '1f' : 'full';
    const cfg = CUTAWAY_STAGES[next];
    if (state.navMode === 'walk') {
      state.navMode = 'orbit';
    }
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

  function setRoofStyle(style) {
    const cfg = ROOF_STYLES[style];
    if (!cfg) return;
    state.roofStyle = style;
    state.visibility.roof = true;
    state.visibility.secondFloor = true;
    state.statusMessage = `已切换屋顶造型：${cfg.label}`;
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
    setMood,
    cycleCutaway,
    setRoofStyle,
    selectBookmark,
    setLayerVisibility,
    setClayMode,
    setAudioEnabled,
    setStatus,
    setLoading,
  };
}
