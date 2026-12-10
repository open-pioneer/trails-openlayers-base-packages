---
"@open-pioneer/legend": minor
---

Add the `LayerLegend` component, which shows the legend of a single layer, for example next to its entry in a table of contents.
`hasLayerLegend(layer)` returns whether `LayerLegend` renders anything for a layer.
Both read the same `legend` attribute as `Legend` and follow its rules, except that they ignore the visibility of the layer and its children.
