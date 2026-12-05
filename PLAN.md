# Plan

## Decisions
- **Scoring library:** own module, not `hk-mahjong` (v3.2.0, MIT). Checked 2026-11-29: it has no seven-pairs option, no minimum/cap settings, works on emoji tile strings with its own hand model, and is unmaintained since 2023. We need our own win detector for the game anyway, so scoring sits on top of it.
- Stack: Vite + TypeScript, plain DOM (no framework), Vitest for engine tests.
- Layout: human at the bottom; computer players right (下家), top (對家), left (上家). Play goes counter-clockwise: human → right → top → left.

## Milestones (each ends with a local commit after its check passes)
1. **Rules engine + tests.** Scaffold (Vite, TS, Vitest, README, Pages workflow). Tiles and wall, deal, flower replacement, win detection, claim priority, faan counting, min/cap, payment. Check: `npm test` and `npm run build` pass.
2. **Playable table, 容易 players.** Tile SVGs and flower SVGs, CREDITS.md, full hand loop with claims, kongs, robbing the kong, draw game. Check: build passes; owner plays one hand.
3. **Scoring screen and settings.** End-of-hand screen (winning hand, each faan item, total, payment), running score, dealer/wind rotation, settings saved in browser. Check: build passes; owner plays several hands.
4. **普通 and 困難 players.** Check: engine tests for the AI choice helpers named in the brief; owner plays.
5. **Polish for elders.** Sizes, contrast, claim prompt, hint button, sound, tablet layout. Check: owner plays on laptop and tablet.

## Rules
- 144 tiles: 3 suits × 9 × 4, 4 winds × 4, 3 dragons × 4, 8 flowers (梅蘭菊竹, 春夏秋冬). With flowers off: 136 tiles.
- Deal 13 each, dealer draws a 14th. Flowers are set aside and replaced from the back of the wall at once (also during the deal). Kong replacement also from the back. Hand ends as a draw (流局) when the wall is empty.
- Claims on a discard: 食糊 > 碰/槓 > 上 (chow, left player's discard only). Several 食糊 claims: the player nearest after the discarder wins (one winner only).
- Kongs: exposed (from discard), concealed, added (加槓 to an exposed pung). An added kong can be robbed (搶槓) by a player who wins on that tile. A concealed kong cannot be robbed.
- Dealer stays on dealer win or draw game; otherwise the next seat becomes dealer. Round wind moves on after all four seats have dealt. Endless: rounds keep rotating 東→南→西→北→東; 新一局 starts the next hand; 設定 has a reset-scores button. Top right: 新遊戲 (after confirming, saves your total to the records if any score is not 0, resets all scores to 0 and restarts 東圈 with you as dealer) and 紀錄 (your top 10 game totals with dates, stored in localStorage `mj.records`).
- No liability rules (包牌), no false-win penalty, no multiple winners.

### Faan (limit = the faan cap)
| Item | Faan | Condition |
|---|---|---|
| 雞糊 | 0 | Mixed chows and pungs, nothing else (shown when total is 0) |
| 平糊 | 1 | All four sets are chows |
| 對對糊 | 3 | All four sets are pungs/kongs |
| 混一色 | 3 | One suit plus honours |
| 清一色 | 7 | One suit only |
| 字一色 | limit | Honours only |
| 混么九 | 1 | Only 1s, 9s and honours, all pungs (scored with 對對糊) |
| 清么九 | limit | Only 1s and 9s, all pungs |
| 自摸 | 1 | Winning tile drawn from the wall |
| 門前清 | 1 | No exposed sets before winning (concealed kongs allowed); stacks with 自摸 for 2 total (Wikipedia rows; owner may change) |
| 無花 | 1 | Flowers on and winner has no flower |
| 正花 | 1 each | Flower/season of the winner's seat (東=梅/春, 南=蘭/夏, 西=菊/秋, 北=竹/冬) |
| 一台花 | 2 | All four flowers or all four seasons (replaces 正花 from that set) |
| 花糊 | 3 | Holding 7 flowers/seasons: may declare a win at once, scored 3 faan, paid as self-draw (no other items) |
| 八仙過海 | limit | All 8 flowers/seasons: wins at once, paid as self-draw |
| 番子 | 1 each | Pung/kong of 中, 發 or 白 |
| 門風 | 1 | Pung/kong of own seat wind |
| 圈風 | 1 | Pung/kong of round wind (counts with 門風 if same) |
| 小三元 | 5 | Two dragon pungs + dragon pair (plus 番子) |
| 大三元 | 8 | Three dragon pungs (plus 番子) |
| 小四喜 | 6 | Three wind pungs + wind pair |
| 大四喜 | limit | Four wind pungs |
| 十三么 | limit | One of each terminal and honour + one duplicate |
| 九子連環 | limit | Concealed 1112345678999 + any of same suit |
| 坎坎糊 | limit | Four concealed pungs/kongs (by self-draw, or the claimed tile completes the pair) |
| 十八羅漢 | limit | Four kongs |
| 天糊 | limit | Dealer wins on the dealt hand |
| 地糊 | limit | Non-dealer wins on the dealer's first discard |
| 槓上開花 | 1 | Win on a kong replacement tile (plus 自摸) |
| 槓上槓 | 8 | Win on the replacement of a second consecutive kong (plus 自摸; replaces 槓上開花) |
| 海底撈月 | 1 | Self-draw on the last wall tile |
| 搶槓糊 | 1 | Win by robbing an added kong |
| 七對子 | 4 | Seven pairs, only if setting on; stacks with 混一色/清一色/字一色 |

- A limit hand scores the cap and ignores other items. Otherwise total = sum, then capped.
- A hand below the minimum faan cannot be declared (the 食糊/自摸 button does not appear).

### Payment (半辣上)
Points by faan: 0→1, 1→2, 2→4, 3→8, 4→16, 5→24, 6→32, 7→48, 8→64, 9→96, 10→128, 11→192, 12→256, 13→384.
- Win on a discard: the discarder alone pays the table amount.
- Self-draw: each of the other three pays half the table amount.
- Running score starts at 0 for all four.

### Settings (localStorage)
Minimum faan 3 (range 0–cap), faan cap 10 (range 8–13), 七對子 off, flowers on, difficulty 容易/普通/困難 (default 普通), sound on.

### Computer players
- 容易: discard mostly at random among isolated tiles; claim pung/chow rarely; always declare a win.
- 普通: discard the tile that keeps the hand closest to winning (fewest tiles away); claim when it brings the hand closer.
- 困難: as 普通, plus avoid discarding tiles others are likely waiting on (based on their discards and exposed sets), and lean towards higher-faan hands (one suit, pungs, dragons).
