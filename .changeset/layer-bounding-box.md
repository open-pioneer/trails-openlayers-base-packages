---
"@open-pioneer/map": minor
---

Add the reactive `boundingBox` property to all layers and sublayers.
It holds the bounding box of a layer's content, in the projection of the map.
`WMSLayer`, `WMSSublayer` and `WMTSLayer` read it from the service's capabilities, `GroupLayer` combines its layers,
and `SimpleLayer` has none.
Use `boundingBox`, for example, to zoom to a layer.

```ts
const extent = layer.boundingBox; // undefined while loading or if no bounding box is declared
if (extent) {
    map.olMap.getView().fit(extent);
}
```
