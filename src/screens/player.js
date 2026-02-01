import { getNowNext, resolveChannelId } from "../core/xmltv.js";

export function renderPlayer(root, {
  url,
  title,
  isLive = true,
  epg,
  channelId,
  tvgName,
  channelName,
  getNext,
  getPrev,
  onBack,
} = {}) {
  const START_TIMEOUT_MS = 10000;
  const MAX_RETRIES = 2;
  const RETRY_DELAY_MS = 1200;
  const LIVE_STALL_MS = 3500;
  const USER_HINT_MS = 1600;
  const STABLE_WINDOW_MS = 10000;
  const ZAP_HINT_MS = 300;

  const DEBUG_KEY = "debug_player_metrics_v1";
  const PRELOAD_KEY = "player_preload_enabled_v1";

  let state = "LOADING";
  let retries = 0;
  let startTimer = null;
  let stallTimer = null;
  let hintTimer = null;
  let retryTimer = null;
  let zapOverlayTimer = null;
  let disposed = false;
  let currentUrl = url;
  let currentTitle = title || "";
  let currentChannelId = channelId || "";
  let currentTvgName = tvgName || "";
  let currentChannelName = channelName || "";
  let startAt = 0;
  let zapStartedAt = 0;
  let lastStallAt = 0;
  let debugEnabled = false;
  let preloadVideo = null;
  let preloadUrl = "";
  let preloadEnabled = true;

  try {
    const saved = localStorage.getItem(PRELOAD_KEY);
    if (saved === "0") preloadEnabled = false;
  } catch {}

  root.innerHTML = `
    <div style="position:relative;width:1920px;height:1080px;background:#000;">
      <video id="v" autoplay playsinline
             style="width:1920px;height:1080px;background:#000;"></video>

      <div id="topbar"
           style="position:absolute;top:16px;left:24px;right:24px;z-index:5;
                  display:flex;justify-content:space-between;align-items:center;">
        <div id="title" style="font-size:26px;opacity:.9;max-width:1500px;
                               white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${escapeHtml(currentTitle)}
        </div>
        <div id="clock" style="font-size:22px;opacity:.7;"></div>
      </div>

      <div id="epgline"
           style="position:absolute;top:44px;left:24px;z-index:6;
                  font-size:22px;opacity:.75;max-width:1600px;
                  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
      </div>

      <div id="overlay" class="ui-overlay" style="z-index:10;">
        <div class="ui-overlayCard">
          <div id="overlayTitle" class="ui-overlayTitle">Carregando...</div>
          <div id="overlayMsg" class="ui-overlayMsg"></div>
          <div id="overlayActions" class="ui-overlayMsg" style="margin-top:18px;"></div>
        </div>
      </div>

      <div id="hint" class="ui-hint" style="z-index:6;">
        OK: Play/Pause • Return: Voltar
      </div>

      <div id="debug"
           style="position:absolute;top:72px;right:24px;z-index:8;
                  padding:10px 12px;border-radius:10px;
                  background:rgba(0,0,0,0.65);font-size:20px;opacity:.85;
                  display:none;min-width:260px;">
      </div>
    </div>
  `;

  const video = root.querySelector("#v");
  const overlay = root.querySelector("#overlay");
  const overlayTitle = root.querySelector("#overlayTitle");
  const overlayMsg = root.querySelector("#overlayMsg");
  const overlayActions = root.querySelector("#overlayActions");
  const hint = root.querySelector("#hint");
  const clock = root.querySelector("#clock");
  const titleEl = root.querySelector("#title");
  const debugEl = root.querySelector("#debug");
  const epgLine = root.querySelector("#epgline");

  function updateEpgLine() {
    updateEpgLineText(epgLine, epg, currentChannelId, currentTvgName, currentChannelName);
  }

  function setOverlay(mode, msg = "", actions = "") {
    if (disposed) return;
    state = mode;
    overlay.style.display = "flex";

    if (mode === "LOADING") overlayTitle.textContent = "Carregando...";
    else if (mode === "RECONNECTING") overlayTitle.textContent = "Reconectando...";
    else if (mode === "ERROR") overlayTitle.textContent = "Não foi possível reproduzir";
    else overlayTitle.textContent = mode;

    overlayMsg.textContent = msg || "";
    overlayActions.textContent = actions || "";
  }

  function hideOverlay() {
    if (disposed) return;
    overlay.style.display = "none";
  }

  function showHintTemporarily(text) {
    if (disposed) return;
    hint.textContent = text;
    hint.style.opacity = ".85";
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      hint.style.opacity = ".75";
      hint.textContent = "OK: Play/Pause • Return: Voltar";
    }, USER_HINT_MS);
  }

  function clearTimers() {
    clearTimeout(startTimer);
    clearTimeout(stallTimer);
    clearTimeout(hintTimer);
    clearTimeout(retryTimer);
    clearTimeout(zapOverlayTimer);
    startTimer = null;
    stallTimer = null;
    hintTimer = null;
    retryTimer = null;
    zapOverlayTimer = null;
  }

  function armStartTimeout() {
    clearTimeout(startTimer);
    startTimer = setTimeout(() => {
      if (disposed) return;
      safeRetry("Timeout ao iniciar reprodução");
    }, START_TIMEOUT_MS);
  }

  function armLiveStallWatch() {
    if (!isLive) return;
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      if (disposed) return;
      safeRetry("Sinal instável — tentando reconectar");
    }, LIVE_STALL_MS);
  }

  function hardStopVideo() {
    try { video.pause(); } catch {}
    try { video.removeAttribute("src"); } catch {}
    try { video.src = ""; } catch {}
    try { video.load(); } catch {}
  }

  function startPlayback({ mode = "LOADING", msg = "" } = {}) {
    if (disposed) return;
    startAt = performance.now();
    hardStopVideo();

    const suffix = retries ? `Tentativa ${retries + 1}/${MAX_RETRIES + 1}` : "";
    const overlayMsgText = msg || suffix;
    setOverlay(mode, overlayMsgText, "");
    armStartTimeout();

    video.src = currentUrl;

    const p = video.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {});
    }
  }

  function safeRetry(reason) {
    if (disposed) return;

    if (retries < MAX_RETRIES) {
      retries += 1;
      setOverlay("RECONNECTING", reason, "");
      clearTimeout(startTimer);
      clearTimeout(stallTimer);
      clearTimeout(retryTimer);

      retryTimer = setTimeout(() => {
        if (disposed) return;
        startPlayback({ mode: "RECONNECTING", msg: reason });
      }, RETRY_DELAY_MS);
    } else {
      fail(reason);
    }
  }

  function fail(reason) {
    if (disposed) return;
    clearTimers();
    setOverlay(
      "ERROR",
      reason || "Erro de reprodução",
      "OK: tentar novamente • Return: voltar"
    );
  }

  function onPlaying() {
    if (disposed) return;
    const playingAt = performance.now();
    const ttff = Math.round(playingAt - startAt);
    const zapMs = zapStartedAt ? Math.round(playingAt - zapStartedAt) : null;
    const metrics = {
      ttff,
      zap: zapMs,
      retries,
      time: Date.now(),
    };
    localStorage.setItem(DEBUG_KEY, JSON.stringify(metrics));
    updateDebug(metrics);
    clearTimeout(startTimer);
    clearTimeout(stallTimer);
    hideOverlay();
    state = "PLAYING";
    retries = 0;
    showHintTemporarily("Reproduzindo");

    const peek = getNext?.({ peek: true });
    if (peek && peek.url) startPreload(peek.url);
    updateEpgLine();
  }

  function onWaiting() {
    if (disposed) return;
    lastStallAt = performance.now();
    if (state === "PLAYING") {
      setOverlay("RECONNECTING", "Buffering…", "");
    }
    armLiveStallWatch();
  }

  function onStalled() {
    if (disposed) return;
    lastStallAt = performance.now();
    if (state === "PLAYING") {
      setOverlay("RECONNECTING", "Sinal instável…", "");
    }
    armLiveStallWatch();
  }

  function onError() {
    if (disposed) return;
    const err = video.error;
    const msg = err
      ? `Erro de mídia (code ${err.code})`
      : "Erro desconhecido no player";
    safeRetry(msg);
  }

  function onEnded() {
    if (disposed) return;
    if (isLive) safeRetry("Stream finalizado — reconectando");
    else showHintTemporarily("Finalizado");
  }

  function shouldPreload() {
    if (state !== "PLAYING") return false;
    if (lastStallAt && (performance.now() - lastStallAt) <= STABLE_WINDOW_MS) return false;
    try {
      const saved = localStorage.getItem(DEBUG_KEY);
      if (!saved) return true;
      const m = JSON.parse(saved);
      return !m?.zap || m.zap >= 1200;
    } catch {
      return true;
    }
  }

  function isHls(u) {
    return typeof u === "string" && u.toLowerCase().includes(".m3u8");
  }

  function ensurePreloadVideo() {
    if (preloadVideo) return preloadVideo;
    preloadVideo = document.createElement("video");
    preloadVideo.muted = true;
    preloadVideo.autoplay = false;
    preloadVideo.preload = "auto";
    preloadVideo.style.display = "none";
    return preloadVideo;
  }

  function startPreload(nextUrl) {
    if (!preloadEnabled) return;
    if (!isHls(nextUrl)) return;
    if (!shouldPreload()) return;
    if (preloadUrl === nextUrl) return;

    try {
      const pv = ensurePreloadVideo();
      preloadUrl = nextUrl;

      pv.pause();
      pv.removeAttribute("src");
      pv.load();

      pv.src = nextUrl;
      pv.load();
    } catch {}
  }

  function stopPreload() {
    if (!preloadVideo) return;
    try { preloadVideo.pause(); } catch {}
    try { preloadVideo.removeAttribute("src"); } catch {}
    try { preloadVideo.load(); } catch {}
    preloadUrl = "";
  }

  function zap(delta) {
    if (disposed) return;
    const nextItem = delta > 0 ? getNext?.() : getPrev?.();
    if (!nextItem || !nextItem.url) return;

    stopPreload();
    zapStartedAt = performance.now();
    currentUrl = nextItem.url;
    currentTitle = nextItem.name || "";
    currentChannelId = nextItem.tvgId || "";
    currentTvgName = nextItem.tvgName || "";
    currentChannelName = nextItem.name || "";
    titleEl.textContent = currentTitle;

    retries = 0;
    clearTimers();
    setOverlay("RECONNECTING", "Trocando canal...", "");
    zapOverlayTimer = setTimeout(() => {
      if (disposed) return;
      if (state !== "PLAYING") setOverlay("LOADING", "Carregando...", "");
    }, ZAP_HINT_MS);
    startPlayback({ mode: "RECONNECTING", msg: "Trocando canal..." });
    updateEpgLine();
  }

  video.addEventListener("playing", onPlaying);
  video.addEventListener("waiting", onWaiting);
  video.addEventListener("stalled", onStalled);
  video.addEventListener("error", onError);
  video.addEventListener("ended", onEnded);

  const clockInterval = setInterval(() => {
    if (disposed) return;
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    clock.textContent = `${hh}:${mm}`;
  }, 1000);

  const epgInterval = setInterval(() => {
    if (disposed) return;
    updateEpgLine();
  }, 30000);

  function cleanupAndBack() {
    if (disposed) return;
    disposed = true;
    clearTimers();
    clearInterval(clockInterval);
    clearInterval(epgInterval);
    stopPreload();
    preloadVideo = null;

    try {
      hardStopVideo();
    } catch {}

    document.onkeydown = null;
    document.onkeyup = null;

    if (typeof onBack === "function") onBack();
    else window.history.back?.();
  }

  document.onkeydown = (e) => {
    const k = e.keyCode;

    if (k === 10009) {
      cleanupAndBack();
      return;
    }

    if (k === 13) {
      if (state === "ERROR") {
        retries = 0;
        startPlayback();
        return;
      }

      if (video.paused) {
        const p = video.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
        showHintTemporarily("Play");
      } else {
        video.pause();
        showHintTemporarily("Pause");
      }
      return;
    }

    if (k === 415) {
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
      showHintTemporarily("Play");
    }
    if (k === 19) {
      video.pause();
      showHintTemporarily("Pause");
    }

    if (k === 427 || k === 33) {
      zap(1);
    }
    if (k === 428 || k === 34) {
      zap(-1);
    }

    if (k === 406 || k === 457) {
      toggleDebug();
    }
    if (k === 405) {
      preloadEnabled = !preloadEnabled;
      try { localStorage.setItem(PRELOAD_KEY, preloadEnabled ? "1" : "0"); } catch {}
      stopPreload();
      showHintTemporarily(`Preload: ${preloadEnabled ? "ON" : "OFF"}`);
      updateDebugFromStorage();
      return;
    }
  };

  function toggleDebug() {
    debugEnabled = !debugEnabled;
    debugEl.style.display = debugEnabled ? "block" : "none";
    if (debugEnabled) updateDebugFromStorage();
  }

  function updateDebugFromStorage() {
    const saved = localStorage.getItem(DEBUG_KEY);
    if (saved) {
      try { updateDebug(JSON.parse(saved)); } catch {}
    } else {
      updateDebug({ ttff: null, zap: null, retries: 0, time: null });
    }
  }

  function updateDebug(metrics) {
    if (!debugEnabled || !metrics) return;
    const items = [
      `TTFF: ${metrics.ttff ?? "-"}ms`,
      `Zap: ${metrics.zap ?? "-"}ms`,
      `Retries: ${metrics.retries ?? 0}`,
      `Stall: ${lastStallAt ? new Date(Date.now() - (performance.now() - lastStallAt)).toLocaleTimeString() : "-"}`,
      `Preload: ${preloadEnabled ? "ON" : "OFF"}`,
    ];
    debugEl.innerHTML = items.join("<br>");
  }

  startPlayback();
}

function updateEpgLineText(epgLine, epg, channelId, tvgName, channelName) {
  if (!epgLine) return;
  if (!epg || (!channelId && !tvgName && !channelName)) {
    epgLine.textContent = "";
    return;
  }
  const resolvedId = resolveChannelId(epg, { tvgId: channelId, tvgName, channelName });
  if (!resolvedId) {
    epgLine.textContent = "";
    return;
  }
  const { now, next } = getNowNext(epg, resolvedId);
  if (!now && !next) {
    epgLine.textContent = "";
    return;
  }
  const nowTitle = now?.title ? `Agora: ${now.title}` : "Agora: -";
  const nextTitle = next?.title ? `Próximo: ${next.title}` : "Próximo: -";
  epgLine.textContent = `${nowTitle} • ${nextTitle}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
