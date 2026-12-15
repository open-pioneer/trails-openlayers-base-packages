---
"@open-pioneer/map": minor
---

Add the reactive `boundingBox` property to `WMTSLayer`.
It holds the area for which the service provides content for the layer, transformed into the projection of the map.
The value is read from the service's capabilities: the layer's `BoundingBox` in the CRS of the tile matrix set, then its `WGS84BoundingBox`, then the `BoundingBox` of the tile matrix set.
Use `boundingBox`, for example, to zoom to a WMTS layer.

```ts
const extent = wmtsLayer.boundingBox; // undefined until the capabilities have been loaded
if (extent) {
    map.olMap.getView().fit(extent);
}
```
