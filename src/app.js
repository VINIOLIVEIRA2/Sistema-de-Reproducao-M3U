import { renderSettings } from "./screens/settings.js";
import { renderBrowse } from "./screens/browse.js";
import { renderPlayer } from "./screens/player.js";
import { getItem } from "./core/storage.js";
import { loadEpg } from "./core/epg_store.js";

const app = document.getElementById("app");

const nav = {
  screen: "settings",
  lastBrowseState: null,
  epg: null,
  epgUrl: "",
};

async function ensureEpg() {
  const url = getItem("xmltv_url", "").trim();
  if (!url) {
    nav.epg = null;
    nav.epgUrl = "";
    return;
  }
  if (nav.epg && nav.epgUrl === url) return;
  try {
    nav.epg = await loadEpg(url);
    nav.epgUrl = url;
  } catch {
    nav.epg = null;
    nav.epgUrl = url;
  }
}

function goSettings() {
  nav.screen = "settings";
  renderSettings(app, {
    onContinue: () => goBrowse(),
  });
}

async function goBrowse() {
  nav.screen = "browse";
  await ensureEpg();

  renderBrowse(app, {
    initialState: nav.lastBrowseState,
    onStateChange: (s) => { nav.lastBrowseState = s; },
    onPlay: (url, title, navFns) => goPlayer(url, title, navFns),
    onBack: () => goSettings(),
  });
}

function goPlayer(url, title, navFns) {
  nav.screen = "player";

  renderPlayer(app, {
    url,
    title,
    isLive: true,
    epg: nav.epg,
    channelId: navFns?.channelId || "",
    tvgName: navFns?.tvgName || "",
    channelName: navFns?.channelName || "",
    getNext: navFns?.getNext,
    getPrev: navFns?.getPrev,
    onBack: () => goBrowse(),
  });
}

goSettings();
