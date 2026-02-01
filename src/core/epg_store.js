import { getItem, setItem } from "./storage.js";
import { parseXmltv } from "./xmltv.js";

const KEY_DATA = "epg_data_v1";
const KEY_META = "epg_meta_v1";
const TTL_MS = 6 * 60 * 60 * 1000;

export async function loadEpg(xmltvUrl) {
  if (!xmltvUrl) return null;

  const meta = getItem(KEY_META, null);
  const now = Date.now();

  if (meta?.url === xmltvUrl && meta?.ts && (now - meta.ts < TTL_MS)) {
    const cached = getItem(KEY_DATA, null);
    if (cached) return reviveEpg(cached);
  }

  const res = await fetch(xmltvUrl, { cache: "no-store" });
  if (!res.ok) throw new Error(`EPG HTTP ${res.status}`);
  const text = await res.text();

  const epg = parseXmltv(text);
  setItem(KEY_DATA, serializeEpg(epg));
  setItem(KEY_META, { url: xmltvUrl, ts: now });

  return epg;
}

function serializeEpg(epg) {
  const programmes = {};
  const channels = {};
  for (const [ch, arr] of epg.programmesByChannel.entries()) {
    programmes[ch] = arr.map((x) => ({
      start: x.start.getTime(),
      stop: x.stop.getTime(),
      title: x.title,
    }));
  }
  if (epg.channels) {
    for (const [id, name] of epg.channels.entries()) {
      channels[id] = name;
    }
  }
  return { programmes, channels };
}

function reviveEpg(raw) {
  const programmesByChannel = new Map();
  const channels = new Map();
  const nameIndex = new Map();

  for (const id of Object.keys(raw.channels || {})) {
    const name = raw.channels[id];
    channels.set(id, name);
    const norm = normalizeName(name);
    if (norm && !nameIndex.has(norm)) nameIndex.set(norm, id);
  }

  for (const ch of Object.keys(raw.programmes || {})) {
    const arr = raw.programmes[ch].map((x) => ({
      start: new Date(x.start),
      stop: new Date(x.stop),
      title: x.title,
    }));
    programmesByChannel.set(ch, arr);
  }
  return { programmesByChannel, channels, nameIndex };
}

function normalizeName(value) {
  if (!value) return "";
  const stripped = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  return stripped
    .toLowerCase()
    .replace(/\b(fhd|uhd|4k|hd|sd)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
