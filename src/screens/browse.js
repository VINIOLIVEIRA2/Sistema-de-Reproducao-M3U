import { getItem } from "../core/storage.js";
import { parseM3U } from "../core/m3u.js";
import { getFavoritesSet, toggleFav } from "../core/favorites.js";
import { Icons } from "../assets/icons.js";

export async function renderBrowse(root, { onPlay, onBack, initialState, onStateChange } = {}) {
  root.innerHTML = `
    <div class="ui-page">
      <h1>IPTV (M3U)</h1>

      <div class="ui-topbar">
        <div id="tabs" style="display:flex; gap:10px;"></div>
        <div class="ui-spacer"></div>
        <input id="q" class="ui-input" placeholder="Buscar..." />
        <button id="reload" class="ui-btn">Recarregar</button>
      </div>

      <div id="status" class="ui-status">Carregando...</div>

      <div id="viewport" class="ui-viewport">
        <div id="spacer"></div>
        <div id="items" style="position:absolute; top:0; left:0; right:0;"></div>
      </div>

      <div class="ui-hint">↑↓ navegar • OK reproduzir • Amarelo preload • Return voltar</div>
    </div>
  `;

  const statusEl = root.querySelector("#status");
  const qEl = root.querySelector("#q");
  const reloadBtn = root.querySelector("#reload");
  const tabsEl = root.querySelector("#tabs");

  const viewportEl = root.querySelector("#viewport");
  const spacerEl = root.querySelector("#spacer");
  const itemsEl = root.querySelector("#items");

  let all = [];
  let list = [];
  let tab = initialState?.tab || "Todos";
  let idx = initialState?.idx ?? 0;
  let query = initialState?.query || "";
  let scrollTopInit = initialState?.scrollTop ?? 0;
  let scrollTopValue = scrollTopInit;

  const ROW_H = 74;
  const OVERSCAN = 6;
  const VIEW_H = 820;

  const TABS = ["Live", "Filmes", "Séries", "Todos", "Favoritos"];
  const TAB_ICON = {
    Live: Icons.live,
    Filmes: Icons.movie,
    "Séries": Icons.series,
    Todos: "",
    Favoritos: Icons.star,
  };

  function renderTabs() {
    tabsEl.innerHTML = TABS.map((t) => `
      <div class="tab ui-pill" data-tab="${t}">${TAB_ICON[t] || ""}${t}</div>
    `).join("");

    updateTabsUI();
  }

  function updateTabsUI() {
    Array.from(root.querySelectorAll(".tab")).forEach((el) => {
      const t = el.dataset.tab;
      const active = t === tab;
      el.classList.toggle("is-active", active);
    });
  }

  function classify(item) {
    const g = (item.group || "").toLowerCase();
    const n = (item.name || "").toLowerCase();

    const isSeries = g.includes("series")
      || g.includes("séries")
      || /s\d{1,2}e\d{1,2}/.test(n);
    const isMovie = g.includes("filme")
      || g.includes("movie")
      || g.includes("vod")
      || n.includes("1080p")
      || n.includes("720p");

    if (isSeries) return "Séries";
    if (isMovie) return "Filmes";
    return "Live";
  }

  function itemId(item) {
    return `${item.group || ""}::${item.name || ""}::${item.url || ""}`;
  }

  function apply() {
    const q = (qEl.value || "").trim().toLowerCase();
    let base = all;
    let fallbackToAll = false;

    if (tab === "Favoritos") {
      const favSet = getFavoritesSet();
      base = all.filter((it) => favSet.has(itemId(it)));
    } else {
      base = all;
    }

    if (q) {
      base = base.filter((it) =>
        (it.name || "").toLowerCase().includes(q)
        || (it.group || "").toLowerCase().includes(q));
    }

    list = base;

    if (tab === "Live" && list.length === 0 && all.length > 0 && !q) {
      tab = "Todos";
      updateTabsUI();
      list = all;
      fallbackToAll = true;
    }

    idx = Math.min(idx, Math.max(0, list.length - 1));

    statusEl.textContent = fallbackToAll
      ? `Nenhum canal classificado como Live — mostrando Todos • ${list.length} itens`
      : `Tab: ${tab} • ${list.length} itens`;
    renderVirtual(true);
    persistState();
  }

  function renderVirtual(force = false) {
    const total = list.length;
    spacerEl.style.height = `${total * ROW_H}px`;

    if (total === 0) {
      itemsEl.innerHTML = `<div style="padding:18px;opacity:.8;font-size:26px;">Nada para mostrar.</div>`;
      return;
    }

    const firstVisible = Math.floor(getScrollTop() / ROW_H);
    const visibleCount = Math.ceil(VIEW_H / ROW_H);

    const start = Math.max(0, firstVisible - OVERSCAN);
    const end = Math.min(total, firstVisible + visibleCount + OVERSCAN);

    const top = start * ROW_H;
    itemsEl.style.transform = `translateY(${top}px)`;

    const favSet = getFavoritesSet();
    const slice = list.slice(start, end);

    itemsEl.innerHTML = slice.map((it, i) => {
      const realIndex = start + i;
      const focused = realIndex === idx;
      const fav = favSet.has(itemId(it));
      return rowHtml(it, realIndex, focused, fav);
    }).join("");

    if (force) ensureFocusedInView();
  }

  function rowHtml(it, realIndex, focused, fav) {
    const safeName = escapeHtml(it.name || "Sem nome");
    const safeGroup = escapeHtml(it.group || "Outros");
    return `
      <div class="row ui-row ${focused ? "is-focused" : ""}" data-i="${realIndex}">
        <div class="ui-title">
          <div class="ui-star ${fav ? "is-fav" : ""}">★</div>
          <div class="ui-name">${safeName}</div>
        </div>
        <div class="ui-group">${safeGroup}</div>
      </div>
    `;
  }

  function ensureFocusedInView() {
    const minY = getScrollTop();
    const maxY = minY + VIEW_H - ROW_H;

    const y = idx * ROW_H;

    if (y < minY) setScrollTop(y);
    else if (y > maxY) setScrollTop(y - (VIEW_H - ROW_H));
  }

  function getScrollTop() {
    return scrollTopValue;
  }

  function setScrollTop(v) {
    const max = Math.max(0, (list.length * ROW_H) - VIEW_H);
    const clamped = Math.max(0, Math.min(max, v));
    scrollTopValue = clamped;
    viewportEl.dataset.scrollTop = String(clamped);
    renderVirtual(false);
    persistState();
  }

  function move(delta) {
    if (!list.length) return;
    idx = Math.max(0, Math.min(list.length - 1, idx + delta));
    ensureFocusedInView();
    renderVirtual(false);
    persistState();
  }

  function playFocused() {
    if (!list.length) return;
    const it = list[idx];
    if (it && it.url) onPlay?.(it.url, it.name, {
      getNext,
      getPrev,
      channelId: it.tvgId,
      tvgName: it.tvgName,
      channelName: it.name,
      item: it,
    });
  }

  function getByDelta(delta, { peek = false } = {}) {
    if (!list.length) return null;
    const nextIdx = Math.max(0, Math.min(list.length - 1, idx + delta));
    if (!peek) {
      idx = nextIdx;
      persistState();
    }
    return list[nextIdx];
  }

  function getNext(opts) {
    return getByDelta(1, opts);
  }

  function getPrev(opts) {
    return getByDelta(-1, opts);
  }

  function toggleFavoriteFocused() {
    if (!list.length) return;
    const it = list[idx];
    const id = itemId(it);
    const nowFav = toggleFav(id);
    statusEl.textContent = nowFav ? "Adicionado aos favoritos" : "Removido dos favoritos";
    apply();
  }

  let okDownAt = 0;
  let okLongTimer = null;
  let okLongFired = false;

  function onOkDown() {
    okDownAt = Date.now();
    okLongFired = false;

    clearTimeout(okLongTimer);
    okLongTimer = setTimeout(() => {
      okLongFired = true;
      toggleFavoriteFocused();
    }, 700);
  }

  function onOkUp() {
    clearTimeout(okLongTimer);
    const held = Date.now() - okDownAt;

    if (!okLongFired && held < 700) {
      playFocused();
    }
  }

  function persistState() {
    onStateChange?.({
      tab,
      idx,
      query: qEl.value || "",
      scrollTop: getScrollTop(),
    });
  }

  function renderSkeleton() {
    itemsEl.innerHTML = Array.from({ length: 8 }).map(() =>
      `<div class="ui-row ui-skeleton" style="height:72px;"></div>`
    ).join("");
  }

  async function load() {
    const m3uUrl = getItem("m3u_url", "").trim();
    if (!m3uUrl) {
      statusEl.textContent = "Sem M3U. Volte em Config e salve uma URL.";
      all = [];
      apply();
      return;
    }

    statusEl.textContent = "Baixando playlist...";
    renderSkeleton();
    try {
      const res = await fetch(m3uUrl, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();

      all = parseM3U(text);
      statusEl.textContent =
        `HTTP ${res.status} • chars=${text.length} • itens=${all.length} • primeira=${all[0]?.name || "-"}`;
      statusEl.textContent = `Playlist OK: ${all.length} itens`;
      apply();
    } catch (e) {
      statusEl.textContent = `Erro ao carregar M3U: ${String(e.message || e)}`;
      all = [];
      apply();
    }
  }

  renderTabs();

  qEl.value = query;
  qEl.addEventListener("input", () => { apply(); persistState(); });
  reloadBtn.onclick = () => load();

  tabsEl.onclick = (ev) => {
    const el = ev.target.closest(".tab");
    if (!el) return;
    tab = el.dataset.tab;
    idx = 0;
    viewportEl.dataset.scrollTop = "0";
    updateTabsUI();
    apply();
    persistState();
  };

  document.onkeydown = (e) => {
    const k = e.keyCode;

    if (k === 10009) { onBack?.(); return; }
    if (k === 38) move(-1);
    if (k === 40) move(1);
    if (k === 33) move(-10);
    if (k === 34) move(10);

    if (k === 403) toggleFavoriteFocused();
    if (k === 404) { tab = "Live"; updateTabsUI(); apply(); persistState(); }
    if (k === 405) { tab = "Filmes"; updateTabsUI(); apply(); persistState(); }
    if (k === 406) { tab = "Séries"; updateTabsUI(); apply(); persistState(); }

    if (k === 13) onOkDown();
    if (k === 415) playFocused();
  };

  document.onkeyup = (e) => {
    if (e.keyCode === 13) onOkUp();
  };

  await load();
  setScrollTop(scrollTopInit);
  ensureFocusedInView();
  renderVirtual(false);
  persistState();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
