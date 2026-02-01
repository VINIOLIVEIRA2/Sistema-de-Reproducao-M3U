export function parseM3U(text) {
  if (!text) return [];

  text = text.replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).map((l) => l.trim());

  const items = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!line || !line.startsWith("#EXTINF:")) continue;

    const name = line.split(",").slice(1).join(",").trim();

    const group = (line.match(/group-title="([^"]+)"/i)?.[1]) ?? "Outros";
    const tvgId = (line.match(/tvg-id="([^"]+)"/i)?.[1]) ?? "";
    const tvgName = (line.match(/tvg-name="([^"]+)"/i)?.[1]) ?? "";

    let url = "";
    for (let j = i + 1; j < lines.length; j++) {
      const candidate = lines[j];
      if (!candidate) continue;
      if (candidate.startsWith("#")) continue;
      url = candidate;
      i = j;
      break;
    }

    if (url) {
      items.push({
        name: name || "Sem nome",
        group,
        url,
        tvgId,
        tvgName,
      });
    }
  }

  return items;
}
