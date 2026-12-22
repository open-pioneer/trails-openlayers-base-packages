---
"@open-pioneer/map": patch
---

WMS sublayers with `internal: true` are now attached to the map like all other sublayers.
Before, top-level internal sublayers had no `map`,
and removing and re-adding a layer with nested internal sublayers threw an error.
