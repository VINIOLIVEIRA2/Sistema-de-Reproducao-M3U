export function parseXmltv(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");

  const channels = new Map();
  const nameIndex = new Map();
  doc.querySelectorAll("channel").forEach((ch) => {
    const id = ch.getAttribute("id") || "";
    const name = ch.querySelector("display-name")?.textContent?.trim() || id;
    if (id) {
      channels.set(id, name);
      const norm = normalizeName(name);
      if (norm && !nameIndex.has(norm)) nameIndex.set(norm, id);
    }
  });

  const programmesByChannel = new Map();

  doc.querySelectorAll("programme").forEach((p) => {
    const ch = p.getAttribute("channel") || "";
    if (!ch) return;

    const start = parseXmltvDate(p.getAttribute("start"));
    const stop = parseXmltvDate(p.getAttribute("stop"));
    const title = p.querySelector("title")?.textContent?.trim() || "";

    if (!start || !stop || !title) return;

    if (!programmesByChannel.has(ch)) programmesByChannel.set(ch, []);
    programmesByChannel.get(ch).push({ start, stop, title });
  });

  for (const arr of programmesByChannel.values()) {
    arr.sort((a, b) => a.start - b.start);
  }

  return { channels, programmesByChannel, nameIndex };
}

export function getNowNext(epg, channelId, now = new Date()) {
  if (!epg || !channelId) return { now: null, next: null };

  const arr = epg.programmesByChannel.get(channelId);
  if (!arr || !arr.length) return { now: null, next: null };

  const t = now.getTime();
  let current = null;
  let next = null;

  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    const s = a.start.getTime();
    const e = a.stop.getTime();

    if (t >= s && t < e) {
      current = a;
      next = arr[i + 1] || null;
      break;
    }
    if (t < s) {
      next = a;
      break;
    }
  }

  return { now: current, next };
}

export function resolveChannelId(epg, { tvgId, tvgName, channelName } = {}) {
  if (!epg) return "";
  if (tvgId && epg.programmesByChannel.has(tvgId)) return tvgId;

  const normName = normalizeName(tvgName || channelName || "");
  if (!normName) return "";

  return epg.nameIndex?.get(normName) || "";
}

function parseXmltvDate(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!m) return null;

  const Y = Number(m[1]);
  const Mo = Number(m[2]);
  const D = Number(m[3]);
  const h = Number(m[4]);
  const mi = Number(m[5]);
  const se = Number(m[6]);

  return new Date(Y, Mo - 1, D, h, mi, se);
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
