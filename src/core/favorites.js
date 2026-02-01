import { getItem, setItem } from "./storage.js";

const KEY = "favorites_v1";

export function getFavoritesSet() {
  const arr = getItem(KEY, []);
  return new Set(arr);
}

export function isFav(id) {
  return getFavoritesSet().has(id);
}

export function toggleFav(id) {
  const set = getFavoritesSet();
  if (set.has(id)) set.delete(id);
  else set.add(id);
  setItem(KEY, Array.from(set));
  return set.has(id);
}
