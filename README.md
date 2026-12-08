# PITCH CLASH

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/forzagege17-glitch/pitch-clash-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/forzagege17-glitch/pitch-clash-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

An original 6v6 canvas soccer game built for the make.fun bounty
[Make the best soccer game](https://make.fun/bounty/best-soccer-game-20261207-1600).

Play it offline: serve `game/` with any static server (`node serve.ts`, then open
http://localhost:8080) — keyboard and mouse, no network requests, all art drawn in
canvas and all sound synthesized with WebAudio.

- 6v6 with goalkeepers, formation AI, pressing and marking
- Ball physics with spin, post bounces, throw-ins, corners and goal kicks
- Two halves, scoreboard, stamina, shot power, goal celebrations
- Difficulty levels, kit colours, half length, full-time match stats
- Title screen with an AI-vs-AI demo match

Entry program: `main.ts` copies `game/` and `screenshots/` to `/output` and writes
`dossier.json` with the kit's `vendor/makefun-game.ts`.
