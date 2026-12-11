---
"@open-pioneer/map": minor
---

Add the reactive `extent` property to `WMTSLayer`.
It holds the `WGS84BoundingBox` that the service's capabilities declare for the layer, transformed into the projection of the map.
OpenLayers does not read this bounding box, so the extent of the layer's `olLayer` and `olSource` does not reflect it.
Use `extent`, for example, to zoom to a WMTS layer.

```ts
const extent = wmtsLayer.extent; // undefined until the capabilities have been loaded
if (extent) {
    map.olMap.getView().fit(extent);
}
```
