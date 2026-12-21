# Changes since version 1.57.0

## Bug Fixes

- **A firmware release ships compiled modules again** — the one-command release script built every
  board through `compile-runtime` without a packaging mode, and the command-line default is
  `source-py`, so released images froze `.py` sources instead of the bytecode the editor's Firmware
  tab produces. The script now requests `compiled-mpy` for every board.
- **Switching packaging mode can no longer leave both forms of a module behind** — the staging
  cleanup list stopped at the older package roots and never removed a managed file's `.mpy` sibling,
  so a tree built once in each mode kept, for example, `otter_time/service.py` beside
  `otter_time/service.mpy`; MicroPython freezes every file in the modules directory, emitted two
  modules with the same name, and the C compile stopped with a redefinition error. Cleanup now
  covers `otter_hass`, `otter_irq`, `otter_time` and `otter_main`, and sweeps each entry module's
  stale `.mpy` sibling while leaving the stock MicroPython modules untouched.
- **A failed build names its compiler error** — the compile command discarded the build's streamed
  output, so a failed build reported only its exit code and the reason stayed hidden; the failure
  now carries the last stderr lines in its error message and in `details.stderrTail`.
