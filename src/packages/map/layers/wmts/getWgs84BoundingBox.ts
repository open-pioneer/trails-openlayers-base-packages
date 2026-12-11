// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import type { Extent } from "ol/extent";

/**
 * Returns the `WGS84BoundingBox` of a layer in parsed WMTS capabilities.
 *
 * The result is `[minLon, minLat, maxLon, maxLat]`, or undefined if the layer or its bounding box is missing.
 */
/* oxlint-disable @typescript-eslint/no-explicit-any */
export function getWgs84BoundingBox(
    capabilities: Record<string, any>,
    layerId: string
): Extent | undefined {
    const layers = capabilities?.Contents?.Layer;
    if (!Array.isArray(layers)) {
        return undefined;
    }

    const layer = layers.find((candidate: any) => candidate?.Identifier === layerId);
    const bbox: unknown = layer?.WGS84BoundingBox;
    return isExtent(bbox) ? bbox : undefined;
}
/* oxlint-enable @typescript-eslint/no-explicit-any */

function isExtent(value: unknown): value is Extent {
    return (
        Array.isArray(value) &&
        value.length === 4 &&
        value.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate))
    );
}
