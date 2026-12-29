# WWIII: Pacific Front

**▶ [Play now](https://father-son-gameshop.github.io/ww3/)**

*A game from [Father & Son Game Shop](https://github.com/father-son-gameshop).*

A single-player, top-down war strategy game in the browser. You command the United States (blue, west) against an AI
China (red, east). Build land, air, sea and missile forces, cross the bridges and destroy the enemy Headquarters
before yours falls.

![The whole battlefield: two bases, three bridges over the sea, and both armies on the move](docs/images/battlefield.png)

## Features

- 69 unit types: land, air, sea and missiles
- A large map with three bridges, forests, hills and a day and night cycle
- Money from your base, oil derricks and towns you capture
- Support powers: air strike, EMP pulse, artillery barrage
- Drive any single unit yourself
- Three difficulty levels, fog of war (optional) and a watch AI vs AI mode

## Controls

| Input | Action |
|---|---|
| Left-drag | Select units |
| Right-click | Go there and fight, or attack that target (Shift: just move) |
| A then click | Attack-move |
| S | Stop |
| E | Select the army |
| F or double-click | Drive one unit (WASD moves, mouse aims, hold left-click to fire; F or Esc releases) |
| R | Set a rally point (Shift+R clears it) |
| 1 to 4 | Build tabs (Shift+click buys 5) |
| Arrows / wheel | Pan / zoom |
| M | Whole map |
| V | Fog of war |
| Z / X / C then click | Air strike / EMP / barrage |
| Space | Pause |
| + / - | Game speed (up to 8x) |

## How to run

Open `index.html` in a browser. No build, server or dependencies. `node test.js` runs the checks.
The full rules are in [SPEC.md](./SPEC.md).
