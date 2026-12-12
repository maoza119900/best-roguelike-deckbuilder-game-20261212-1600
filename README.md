# Inkbound Atlas

An original roguelike deckbuilder built for make.fun's
“Make the best roguelike deckbuilder game” bounty ($100 in USDC).

You are the mapmaker descending nine pages of a living atlas. Draft cards,
read enemy intents, choose your road through battles, elites, rests, caches
and shrines — and unwrite the King on the final page.

## Play

Static files, no build step, no network. Serve `game/` with any static
server and open it in a desktop browser:

```sh
python3 -m http.server -d game 8080
# then open http://localhost:8080
```

- **Mouse:** click a card to play it, click an enemy to target it, click
  glowing map nodes to travel.
- **Keyboard:** `1`–`9` play a card, `E`/`Space` end turn, `D` deck,
  `M` map, `R` new run on the end screen.
- Deterministic runs: `?seed=1234`. Staged scenes: `?shot=1` … `?shot=4`.

## What's inside

- 25-card pool (attack / skill / power, three rarities, upgrades), starter
  deck, draw / discard / exhaust piles, hand, energy, block, strength,
  weak, vulnerable, poison and bramble.
- 8 enemy kinds plus elites and a two-phase boss, all with telegraphed
  intents (attack, defend, buff, debuff).
- Branching 9-page room map ending in the boss; card rewards, relics,
  rest-site healing/upgrading, caches and shrine trades; win/lose
  settlement with score and instant restart.
- All names and art are original; figures are inline SVG drawn by code.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` using `vendor/makefun-game.ts` from the make.fun kit.

Repository: https://github.com/maoza119900/best-roguelike-deckbuilder-game-20261212-1600
make.fun referral: `tg8sjp12`

## License

MIT — see [LICENSE](LICENSE).
