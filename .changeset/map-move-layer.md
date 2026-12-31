---
"@open-pioneer/map": minor
---

Add `moveLayer()` to `LayerCollection` (`map.layers`) to change the display order of a top level operational layer.
The new position is given as `MoveLayerOptions`: `"top"`, `"bottom"`, `"topmost"`, or `"above"` and `"below"` a reference layer.
A layer can move between the normal operational layers and the topmost layers.
Base layers cannot be moved.

```ts
map.layers.moveLayer(layer, { at: "above", reference: "other-layer-id" });
```
