# MJ — rules for AI

Single-player Hong Kong mahjong web app for elderly players. Static site (Vite + TypeScript), hosted on GitHub Pages. No server, no accounts.

## Roles
- Claude leads: plans, briefs, reviews, accepts, commits. Codex implements briefs through the `codex` subagent.
- Codex builds only the brief. Rule questions go back to Claude, who asks the owner. Never guess a rule: `PLAN.md` section "Rules" is the source of truth.

## Product limits
- All UI text in Traditional Chinese, Hong Kong Cantonese wording (碰, 槓, 上, 食糊, 自摸, 過, 打牌, 新一局, 設定).
- Elder-friendly: very large tiles and buttons, high contrast, no small text, no timers on the human's turn.
- Do not add features not in `PLAN.md` (no online play, accounts, ads, analytics, tracking).
- No network calls at runtime; all assets bundled. Settings and running score only in `localStorage`.

## Code
- `src/engine/` is pure TypeScript (no DOM): tiles, wall, hand analysis, claims, scoring, AI. UI in `src/ui/` calls the engine only.
- Tests: Vitest, engine only (`npx vitest run <file>`). No UI tests.
- Tile art: FluffyStuff/riichi-mahjong-tiles (CC0) plus our own flower SVGs. Record sources in `CREDITS.md`.

## Git
- Commit when a milestone passes its check. Remote: public repo `jimthesd-cmd/hk-mahjong`, branch `main`; pushing `main` deploys https://jimthesd-cmd.github.io/hk-mahjong/ via GitHub Actions.
- The repo is public: commits must use the GitHub noreply email already set in this repo's git config, never the owner's real email.
