export const getItem = (k, fallback = null) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fallback; }
  catch { return fallback; }
};
export const setItem = (k, v) => localStorage.setItem(k, JSON.stringify(v));
