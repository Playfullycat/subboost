export type TopologyPreference = "on" | "off";

export const TOPOLOGY_STORAGE_KEY = "subboost-topology";
export const TOPOLOGY_ATTRIBUTE = "data-topology";
export const DEFAULT_TOPOLOGY: TopologyPreference = "on";

const json = JSON.stringify;

export const TOPOLOGY_INIT_SCRIPT =
  "(function(){try{var v;try{" +
  `v=window.localStorage.getItem(${json(TOPOLOGY_STORAGE_KEY)});` +
  "}catch(e){}" +
  `var p=v==="on"||v==="off"?v:${json(DEFAULT_TOPOLOGY)};` +
  `document.documentElement.setAttribute(${json(TOPOLOGY_ATTRIBUTE)},p);` +
  "}catch(e){}})();";

export function parseTopology(value: unknown): TopologyPreference | null {
  return value === "on" || value === "off" ? value : null;
}

export function readStoredTopology(): TopologyPreference | null {
  try {
    return parseTopology(window.localStorage.getItem(TOPOLOGY_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function persistTopology(pref: TopologyPreference): void {
  try {
    window.localStorage.setItem(TOPOLOGY_STORAGE_KEY, pref);
  } catch {
    return;
  }
}

export function applyTopology(pref: TopologyPreference): void {
  document.documentElement.setAttribute(TOPOLOGY_ATTRIBUTE, pref);
}

export function getCurrentTopology(): TopologyPreference {
  return parseTopology(document.documentElement.getAttribute(TOPOLOGY_ATTRIBUTE)) ?? DEFAULT_TOPOLOGY;
}
