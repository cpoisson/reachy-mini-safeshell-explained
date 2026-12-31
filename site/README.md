---
title: SafeShell in a nutshell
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

# SafeShell in a nutshell

Four Reachy Mini moves that hit the robot's own shell, with and without
[SafeShell](https://github.com/cpoisson/reachy-mini-safeshell). Then how it works: the balance between safe and expressive, five
principles, the collision model, ahead of time or live, and where to filter. No robot needed.

With a robot, try [SafeShell Live](https://huggingface.co/spaces/cpoisson/reachy-mini-safeshell-live).

The four moves are recordings of one real Reachy Mini; the hits are the ones its owner reported, and the distances come
from its measured poses and Pollen's meshes. Their filtered runs used development versions of SafeShell: the current
version sends the same Sway, and slightly different paths for the others (up to 7.5 mm on Headbang). Screens marked
"simulated" show the current filter's output, moved by its own model of the robot.

Source: [cpoisson/reachy-mini-safeshell-explained](https://github.com/cpoisson/reachy-mini-safeshell-explained). Code: Apache-2.0.
Robot model © Pollen Robotics, CC BY-NC-SA, see `data/LICENSE.md`. Community project, not affiliated with or endorsed by
Pollen Robotics.
