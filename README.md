# reachy-mini-safeshell-demo

Browser demo of [SafeShell](https://github.com/cpoisson/reachy-mini-safeshell): guess what hits Reachy Mini's shell, look
inside in slow motion, then see the same move protected and how SafeShell does it. It is a static page; `site/` is the Hugging Face Space.

```sh
python3 -m http.server 8123 -d site    # run it
node tools/check_page.cjs http://localhost:8123/ /tmp/shots    # headless check, needs playwright-core and Chrome
tools/deploy.sh                        # upload the committed site/ to the Space
```

The data is already in `site/data/`. `tools/export_robot.py` rebuilds the model from the installed `reachy_mini`;
`tools/export_motion.py` and `tools/export_explain.py` rebuild the motion and the tour from the robot logs of the collision study, which are not published.

Code: Apache-2.0. Robot model: © Pollen Robotics, CC BY-NC-SA ([details](site/data/LICENSE.md)). Community project, not
affiliated with or endorsed by Pollen Robotics.
