// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import type { Extent } from "ol/extent";
import { findLayer } from "./capabilities";

/**
 * Returns the `WGS84BoundingBox` of a layer in parsed WMTS capabilities.
 *
 * The result is `[minLon, minLat, maxLon, maxLat]`, or undefined if the layer or its bounding box is missing.
 */
export function getWgs84BoundingBox(
    capabilities: Record<string, unknown>,
    layerId: string
): Extent | undefined {
    const bbox = findLayer(capabilities, layerId)?.WGS84BoundingBox;
    return isExtent(bbox) ? bbox : undefined;
}

function isExtent(value: unknown): value is Extent {
    return (
        Array.isArray(value) &&
        value.length === 4 &&
        value.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate))
    );
}
