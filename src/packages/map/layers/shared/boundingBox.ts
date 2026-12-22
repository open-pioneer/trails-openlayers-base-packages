// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import {
    buffer,
    containsExtent,
    createEmpty,
    extend,
    getIntersection,
    getSize,
    isEmpty,
    type Extent
} from "ol/extent";
import { equivalent, get as getProjection, transformExtent, type ProjectionLike } from "ol/proj";
import type Projection from "ol/proj/Projection";

/**
 * Transforms an extent into the `target` projection.
 *
 * Returns undefined if it cannot be represented there.
 */
export function transformBoundingBox(
    extent: Extent,
    source: ProjectionLike,
    target: Projection
): Extent | undefined {
    const sourceProjection = getProjection(source);
    if (!sourceProjection || !isUsable(extent)) {
        return undefined;
    }
    if (equivalent(sourceProjection, target)) {
        return extent.slice();
    }

    const worldExtent = target.getWorldExtent();
    const geographic = getProjection("EPSG:4326");
    const isGeographic = !!geographic && equivalent(sourceProjection, geographic);
    // Clip to the valid latitudes: the poles are infinite in Web Mercator.
    const input = isGeographic && worldExtent ? getIntersection(extent, worldExtent) : extent;
    if (!isUsable(input)) {
        return undefined;
    }

    // Densified, so the extent still covers edges that curve in the target projection.
    const result = transformExtent(input, sourceProjection, target, 8);
    if (!isUsable(result)) {
        return undefined;
    }

    // Far outside its area of use, a projection returns finite but wrong coordinates that do not transform back.
    const roundTrip = transformExtent(result, target, sourceProjection, 8);
    // At least 1 m: for tiny boxes, the round trip error exceeds the relative tolerance.
    const oneMeter = 1 / (sourceProjection.getMetersPerUnit() ?? 1);
    const tolerance = Math.max(oneMeter, ...getSize(input).map((size) => size * 1e-6));
    return containsExtent(roundTrip, buffer(input, -tolerance)) ? result : undefined;
}

export function unionExtents(extents: (Extent | undefined)[]): Extent | undefined {
    const union = createEmpty();
    for (const extent of extents) {
        if (extent) {
            extend(union, extent);
        }
    }
    return isEmpty(union) ? undefined : union;
}

// Capabilities may contain missing or invalid coordinates.
function isUsable(extent: Extent): boolean {
    return extent.every((coordinate) => Number.isFinite(coordinate)) && !isEmpty(extent);
}
