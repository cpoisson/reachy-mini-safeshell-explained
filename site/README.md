---
title: Don't Bonk the Robot
emoji: 🤖
colorFrom: green
colorTo: gray
sdk: static
pinned: false
license: other
short_description: See how Reachy Mini hits its shell, and how to stop it
tags:
  - reachy_mini
reachy_mini_makers:
  - hf: cpoisson
    discord: "1136235482225848387"
    linkedin: https://www.linkedin.com/in/poissoncharles
---

# Don't Bonk the Robot

Five Reachy Mini moves. What hits the shell: the head, the rods below, or nothing? Guess, look inside in slow motion,
then turn on [SafeShell](https://github.com/cpoisson/reachy-mini-safeshell). No robot needed.

Then see how SafeShell works in four steps: closest points, predicted motion, room for speed, early steering. The shapes,
the prediction and the speed rule are computed by SafeShell itself. Add `#how` to the Space's direct URL to start there.

Every move is a recording of one real Reachy Mini. Distances are computed from its measured poses and Pollen's meshes;
hits are the ones its owner reported. The protected runs used development versions of SafeShell: the current version sends
the same sway, and slightly different paths for the other moves (up to 7 mm on Headbang).

Source: [cpoisson/reachy-mini-safeshell-demo](https://github.com/cpoisson/reachy-mini-safeshell-demo). Code: Apache-2.0.
Robot model © Pollen Robotics, CC BY-NC-SA, see `data/LICENSE.md`. Community project, not affiliated with or endorsed by
Pollen Robotics.
