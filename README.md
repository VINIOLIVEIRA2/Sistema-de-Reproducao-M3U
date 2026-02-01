# IPTV Player (Samsung Tizen) — Smart TV App

Smart TV player focado em **performance, UX de controle remoto e estabilidade de streaming**.
Projeto construído como **case de portfólio**, com arquitetura modular e recursos típicos de produto.

## Features
- Live TV / Filmes / Séries / Favoritos (tabs)
- Lista grande fluida com **virtualização** (5k+ itens)
- **Zapping**: CH+/CH- + fallback PageUp/PageDown
- Player “produto”:
  - timeout de start
  - retry automático
  - reconexão para Live
  - cancelamento agressivo (sem áudio fantasma)
  - overlay de estados (loading/reconnecting/error)
- **EPG leve (XMLTV)**: Agora/Próximo (cache local 6h)
- Favoritos persistentes
- Preserva estado ao voltar do Player (tab/busca/foco/scroll)
- Instrumentação local (TTFF, Zap latency, retries) + overlay DEBUG
- A/B test: toggle de preload (tecla amarela)

## Tech Stack
- **Samsung Tizen Web App** (HTML/CSS/JS)
- `<video>` nativo para reprodução (HLS)
- Parser M3U + XMLTV (leve)
- Storage local (`localStorage`) para settings/cache/favoritos

## Como rodar (Tizen Studio)
1. Abra no Tizen Studio como **Tizen Web Application**
2. Rode no Emulator (TV 1080p) ou conecte uma TV em Developer Mode
3. Em **Settings**, configure:
   - `m3u_url`
   - `xmltv_url` (opcional)

## Controles (TV)
- ↑↓ navegar
- OK: Play/Pause
- OK longo: Favorito (fallback)
- Return: Voltar
- CH+/CH-: Zapping
- PageUp/PageDown: Zapping (fallback no player) / Navegação (browse)
- Azul ou Info: DEBUG on/off
- Amarelo: Preload on/off (A/B test)

## Estrutura do projeto
- `screens/` — Settings, Browse, Player
- `core/` — storage, parser M3U, EPG store, XMLTV utils, favorites
- `assets/` — ícones SVG inline

## Próximos passos
- Port para LG webOS
- Port para Roku (SceneGraph)
- Backend plugável (login real / device limit)
- Polimento final de UI e testes em diferentes modelos de TV

## Disclaimer
Este app é um **player**. O usuário fornece sua própria playlist/servidor e deve possuir direitos de acesso ao conteúdo.
