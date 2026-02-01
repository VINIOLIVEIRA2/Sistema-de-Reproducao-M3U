import { setItem, getItem } from "../core/storage.js";

export function renderSettings(root, { onPlayTest, onContinue } = {}) {
  const saved = getItem("m3u_url", "");
  const savedEpg = getItem("xmltv_url", "");

  root.innerHTML = `
    <div class="ui-page">
      <h1>Config</h1>
      <p class="ui-status">M3U URL:</p>
      <input id="m3u" class="ui-input" value="${saved}" style="width:1200px;" />
      <p class="ui-status" style="margin-top:18px;">XMLTV URL (EPG):</p>
      <input id="xmltv" class="ui-input" value="${savedEpg}" style="width:1200px;" />
      <div style="margin-top:20px;">
        <button id="save" class="ui-btn">Salvar</button>
        <button id="play" class="ui-btn">Tocar URL de teste</button>
        <button id="go" class="ui-btn">Continuar</button>
      </div>
      <p class="ui-status" style="margin-top:20px;">Dica: use uma URL HLS .m3u8 para testar o player.</p>
    </div>
  `;

  root.querySelector("#save").onclick = () => {
    setItem("m3u_url", root.querySelector("#m3u").value.trim());
    setItem("xmltv_url", root.querySelector("#xmltv").value.trim());
    alert("Salvo!");
  };

  root.querySelector("#play").onclick = () => {
    const url = prompt("Cole uma URL HLS (.m3u8) de teste:");
    if (url && onPlayTest) onPlayTest(url.trim());
  };

  root.querySelector("#go").onclick = () => onContinue?.();
}
