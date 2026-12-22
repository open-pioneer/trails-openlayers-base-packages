// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import type { Extent } from "ol/extent";
import { equivalent, get as getProjection, type ProjectionLike } from "ol/proj";
import type Projection from "ol/proj/Projection";
import type WMTS from "ol/source/WMTS";
import { transformBoundingBox } from "../shared/boundingBox";

/**
 * Returns the bounding box of a WMTS layer in the given projection.
 *
 * Prefers the layer's `BoundingBox` in the CRS of the source, then its `WGS84BoundingBox`,
 * then the tile matrix set.
 */
export function getBoundingBox(
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    capabilities: Record<string, any>,
    layerId: string,
    source: WMTS,
    projection: Projection
): Extent | undefined {
    for (const candidate of getCandidates(capabilities, layerId, source)) {
        const boundingBox = transformBoundingBox(
            candidate.extent,
            candidate.projection,
            projection
        );
        if (boundingBox) {
            return boundingBox;
        }
    }
    return undefined;
}

interface BoundingBox {
    extent: Extent;
    projection: ProjectionLike;
}

function getCandidates(
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    capabilities: Record<string, any>,
    layerId: string,
    source: WMTS
): BoundingBox[] {
    const layer = capabilities.Contents?.Layer?.find(
        // oxlint-disable-next-line @typescript-eslint/no-explicit-any
        (layer: any) => layer.Identifier === layerId
    );
    const sourceProjection = source.getProjection();
    // OpenLayers uses the layer's BoundingBox as tile grid extent, else the one of the tile matrix set.
    const tileGridExtent = source.getTileGrid()?.getExtent();
    const tileGridBoundingBox =
        tileGridExtent && sourceProjection
            ? { extent: tileGridExtent, projection: sourceProjection }
            : undefined;
    const wgs84BoundingBox = layer?.WGS84BoundingBox && {
        extent: layer.WGS84BoundingBox,
        projection: "EPSG:4326"
    };
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    const hasLayerBoundingBox = layer?.BoundingBox?.some((boundingBox: any) => {
        const boxProjection = getProjection(boundingBox.crs);
        return boxProjection && sourceProjection && equivalent(boxProjection, sourceProjection);
    });

    const candidates = hasLayerBoundingBox
        ? [tileGridBoundingBox, wgs84BoundingBox]
        : [wgs84BoundingBox, tileGridBoundingBox];
    return candidates.filter((candidate) => candidate != null);
}
