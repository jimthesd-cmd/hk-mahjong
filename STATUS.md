# Status

## Current
- **State:** Milestone 4 implemented 2026-11-29 (`mj-m4`), awaiting Claude review: standard/十三么/optional 七對子 shanten; 普通 scoring targets and useful-draw choices; 困難 higher-faan targets, public-tile danger and folding; stored difficulty wired into the table. Targeted tests 6/6; `npm test` 74/74 including existing 容易/game simulations; `npm run build` passes (rerun after a type-only declaration fix). At minimum 3, cap 10, flowers on: 普通 won 180/200 hands (90.00%); 困難 dealt into wins 32/300 (10.67%) versus average 普通 112/900 (12.44%). AI simulations took 18.2 s targeted, 18.8 s in the full suite. `game.ts`, `hand.ts`, `scoring.ts` unchanged; no helpers added there. Milestone 3 remains accepted.
- **Next action:** Claude reviews/accepts milestone 4, then owner plays 普通/困難. Claude also updates the MJ line in `/mnt/n150-ai/PROJECTS.md` (milestone 3 accepted, milestone 4 awaiting review); that file is outside Codex's writable scope.
- **Open questions:** 門前清 + 自摸 = 2 faan (Wikipedia); owner may prefer 3. Self-draw pays half points each, so 0-faan self-draw gives 0.5 (only if minimum faan set to 0).
- **Working tree:** Claude for review. Left uncommitted as briefed: `src/engine/ai.ts`, `src/engine/shanten.ts`, `src/engine/shanten.test.ts`, `src/engine/ai.test.ts`, `src/ui/table.ts`, `INDEX.md`, `STATUS.md`.

## Polish notes (milestone 5)
- 白板 tile is blank (consider a frame); discards and flowers are small; drawn tile not set apart; settings use dropdowns (use big buttons) and 關閉 is below the fold at 768px; scoring overlay top is cut off at 768px. 容易 remains unchanged; the earlier nine consecutive draws at min 3 motivated milestone 4.
