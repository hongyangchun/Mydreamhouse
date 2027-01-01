import { BOOKMARKS, CUTAWAY_STAGES, DEFAULT_BOOKMARK, NAV_MODES } from '../config/presets.js';
import { DEFAULT_TIME_OF_DAY, TIMES_OF_DAY } from '../config/atmosphereConfig.js';

export function getCutawayStage(visibility) {
  return !visibility.secondFloor ? '1f' : !visibility.roof ? '2f' : 'full';
}

/**
 * Minimal Single-Source-of-Truth store for the Simple Viewer UI.
 * Pure JS (zero DOM / Three.js imports) so transitions remain unit-testable.
 */
export function createViewerStore(initialOverrides = {}) {
  const state = {
    navMode: 'orbit',
    timeOfDay: DEFAULT_TIME_OF_DAY,
    bookmark: DEFAULT_BOOKMARK,
    visibility: { roof: true, secondFloor: true },
    statusMessage: '',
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
    if (mode === 'walk') {
      state.visibility.roof = true;
      state.visibility.secondFloor = true;
    }
    commit('');
  }

  function setTimeOfDay(timeKey) {
    if (!TIMES_OF_DAY[timeKey]) return;
    state.timeOfDay = timeKey;
    commit('');
  }

  function setAtmosphere(partial = {}) {
    if (partial.timeOfDay && TIMES_OF_DAY[partial.timeOfDay]) state.timeOfDay = partial.timeOfDay;
    commit('');
  }

  function selectBookmark(key) {
    const bm = BOOKMARKS[key];
    if (!bm) return;
    state.bookmark = key;
    if (state.navMode === 'walk') state.navMode = 'orbit';
    state.visibility.roof = bm.roof;
    state.visibility.secondFloor = bm.sec;
    commit('');
  }

  function setCutawayStage(stage) {
    const cfg = CUTAWAY_STAGES[stage];
    if (!cfg) return;
    if (state.navMode === 'walk') state.navMode = 'orbit';
    state.visibility.roof = cfg.roof;
    state.visibility.secondFloor = cfg.secondFloor;
    commit('');
  }

  function setLoading(partial) {
    state.loading = { ...state.loading, ...partial };
    commit();
  }

  return {
    getState,
    subscribe,
    setNavMode,
    setTimeOfDay,
    setAtmosphere,
    selectBookmark,
    setCutawayStage,
    setStatus: (message) => commit(message),
    setLoading,
  };
}
