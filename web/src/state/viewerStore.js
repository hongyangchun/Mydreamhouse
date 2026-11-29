import { BOOKMARKS, MOOD_PRESETS, NAV_MODES } from '../config/presets.js';

/**
 * Centralized Single-Source-of-Truth store for all viewer UI & mode state.
 * Pure JS (zero DOM / Three.js imports) so invariants and transitions are unit-testable.
 */
export function createViewerStore(initialOverrides = {}) {
  const state = {
    navMode: 'orbit',
    mood: 'afternoon',
    bookmark: 'aerial',
    drawerOpen: false,
    visibility: {
      roof: true,
      secondFloor: true,
      forest: true,
    },
    clayMode: false,
    audioEnabled: false,
    statusMessage: '拖拽旋转 · 滚轮缩放 · 点底部快捷条或右上设置面板自由探索',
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
      state.statusMessage = '进入第一人称漫游：可上二楼、过空中吊桥进树屋，靠近秋千按 E 荡起来';
    } else {
      state.statusMessage = '轨道俯瞰模式：拖拽旋转 · 滚轮缩放 · 右键平移';
    }
    notify();
  }

  function setMood(moodKey) {
    const preset = MOOD_PRESETS[moodKey];
    if (!preset) return;
    state.mood = moodKey;
    state.statusMessage = `已切换至：${preset.label}`;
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
      ? '正在泛舟巡湖：缓缓绕湖饱览山水幽居全貌（拖拽鼠标即可随时接管）'
      : `已切换机位：${bm.label}`;
    notify();
  }

  function setDrawerOpen(open) {
    state.drawerOpen = Boolean(open);
    notify();
  }

  function toggleDrawer() {
    setDrawerOpen(!state.drawerOpen);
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
      ? '已开启空间环境音效（随位置渐变瀑布、炉火、惊鹿与鸟鸣）'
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
    setMood,
    selectBookmark,
    setDrawerOpen,
    toggleDrawer,
    setLayerVisibility,
    setClayMode,
    setAudioEnabled,
    setStatus,
    setLoading,
  };
}
