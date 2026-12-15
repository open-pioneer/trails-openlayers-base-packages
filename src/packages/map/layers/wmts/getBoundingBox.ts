// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import type { Extent } from "ol/extent";
import { equivalent, get as getProjection, type ProjectionLike } from "ol/proj";
import type Projection from "ol/proj/Projection";
import type WMTS from "ol/source/WMTS";
import { findLayer, isRecord } from "./capabilities";
import { getWgs84BoundingBox } from "./getWgs84BoundingBox";

/**
 * An extent together with the projection of its coordinates.
 */
export interface BoundingBox {
    extent: Extent;
    projection: ProjectionLike;
}

/**
 * Returns the area for which the service provides content for a WMTS layer.
 *
 * The candidates, in order:
 *
 * 1. The layer's `BoundingBox` in the CRS of the source.
 *    OpenLayers uses it as the extent of the source's tile grid.
 * 2. The layer's `WGS84BoundingBox`.
 * 3. The extent of the source's tile grid.
 *    Without a layer `BoundingBox`, it is the `BoundingBox` of the tile matrix set, which is often much larger than the
 *    layer's content.
 */
export function getBoundingBox(
    capabilities: Record<string, unknown>,
    layerId: string,
    source: WMTS
): BoundingBox | undefined {
    const projection = source.getProjection();
    const tileGridExtent = source.getTileGrid()?.getExtent() ?? undefined;
    const tileGridBoundingBox =
        tileGridExtent && projection ? { extent: tileGridExtent, projection } : undefined;

    if (
        tileGridBoundingBox &&
        hasLayerBoundingBox(capabilities, layerId, tileGridBoundingBox.projection)
    ) {
        return tileGridBoundingBox;
    }

    const wgs84BoundingBox = getWgs84BoundingBox(capabilities, layerId);
    if (wgs84BoundingBox) {
        return { extent: wgs84BoundingBox, projection: "EPSG:4326" };
    }
    return tileGridBoundingBox;
}

function hasLayerBoundingBox(
    capabilities: Record<string, unknown>,
    layerId: string,
    projection: Projection
): boolean {
    const boundingBoxes = findLayer(capabilities, layerId)?.BoundingBox;
    if (!Array.isArray(boundingBoxes)) {
        return false;
    }
    return boundingBoxes.some((bbox: unknown) => {
        const crs = isRecord(bbox) ? bbox.crs : undefined;
        const bboxProjection = typeof crs === "string" ? getProjection(crs) : null;
        return !!bboxProjection && equivalent(bboxProjection, projection);
    });
}
