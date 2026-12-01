---
"@open-pioneer/map": patch
---

Fix `MapModel.zoom()` using `pointZoom` for horizontal and vertical lines. A geometry counts as a point only when its extent has zero width and zero height, so these lines now fit the map.
