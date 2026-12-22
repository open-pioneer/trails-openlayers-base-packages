---
"@open-pioneer/map": minor
"@open-pioneer/toc": minor
---

Support the scale ranges that WMS capabilities declare for sublayers.

- `WMSSublayer` has the new read-only properties `minResolution`, `maxResolution` and `visibleInScale`.
- `effectivelyVisible` of a WMS sublayer is now `false` outside its scale range.
- The TOC now shows "not visible in scale" for such a sublayer.
