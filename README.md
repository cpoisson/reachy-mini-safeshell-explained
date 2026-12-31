# reachy-mini-safeshell-explained

**[Open it full screen](https://cpoisson-reachy-mini-safeshell-explained.static.hf.space/)** (best on a phone).

Browser demo of [SafeShell](https://github.com/cpoisson/reachy-mini-safeshell): four Reachy Mini moves with and without
it, then the balance between safe and expressive, the design principles, the ways to use it and where to filter. It is a
static page; `site/` is the Hugging Face Space.

To try SafeShell on a robot, see [SafeShell Live](https://huggingface.co/spaces/cpoisson/reachy-mini-safeshell-live).

```sh
python3 -m http.server 8123 -d site    # run it
node tools/check_page.cjs http://localhost:8123/ /tmp/shots    # headless check, needs playwright-core and Chrome
tools/deploy.sh                        # upload the committed site/ to the Space
```

The data is already in `site/data/`. To rebuild it: `tools/export_robot.py` (the model, from the installed `reachy_mini`),
`tools/export_filter.py` (simulated scenes), `tools/export_motion.py` and `tools/export_explain.py` (recorded scenes, from
the robot logs of the collision study, which are not published).

Code: Apache-2.0. Robot model: © Pollen Robotics, CC BY-NC-SA ([details](site/data/LICENSE.md)). Community project, not
affiliated with or endorsed by Pollen Robotics.
