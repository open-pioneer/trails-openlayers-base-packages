// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import type { Extent } from "ol/extent";
import { equivalent, get as getProjection } from "ol/proj";
import type Projection from "ol/proj/Projection";
import { transformBoundingBox, unionExtents } from "../shared/boundingBox";

interface Capabilities {
    Capability?: { Layer?: CapabilitiesLayer };
}

interface CapabilitiesLayer {
    Name?: string;
    BoundingBox?: { crs?: string; srs?: string; extent: Extent }[];
    EX_GeographicBoundingBox?: Extent;
    LatLonBoundingBox?: { extent: Extent };
    Layer?: CapabilitiesLayer[];
}

/**
 * Returns the bounding box of a WMS layer in the given projection.
 *
 * The closest declared bounding box wins, from the layer up through its ancestors, then those of its children.
 *
 * @param name The layer name, or undefined for the root layer.
 */
export function getBoundingBox(
    capabilities: Capabilities,
    name: string | undefined,
    projection: Projection
): Extent | undefined {
    const root = capabilities.Capability?.Layer;
    const path = root && findPath(root, name);
    if (!path) {
        return undefined;
    }

    for (const [index, layer] of path.entries()) {
        const boundingBox = getDeclaredBoundingBox(layer, path[index + 1], projection);
        if (boundingBox) {
            return boundingBox;
        }
    }
    return getChildrenBoundingBox(path[0], projection);
}

function getChildrenBoundingBox(
    layer: CapabilitiesLayer,
    projection: Projection
): Extent | undefined {
    return unionExtents(
        (layer.Layer ?? []).map(
            (child) =>
                getDeclaredBoundingBox(child, layer, projection) ??
                getChildrenBoundingBox(child, projection)
        )
    );
}

// OpenLayers copies inherited boxes into children by reference: the same reference as the parent means "not declared here".
function getDeclaredBoundingBox(
    layer: CapabilitiesLayer,
    parent: CapabilitiesLayer | undefined,
    projection: Projection
): Extent | undefined {
    const boxes = layer.BoundingBox !== parent?.BoundingBox ? layer.BoundingBox : undefined;
    for (const box of boxes ?? []) {
        const boxProjection = getProjection(box.crs ?? box.srs ?? "");
        if (boxProjection && equivalent(boxProjection, projection)) {
            // WMS 1.3.0 (crs) uses the axis order of the CRS, and OpenLayers keeps it.
            const [minX, minY, maxX, maxY] = box.extent as [number, number, number, number];
            const northFirst =
                box.crs != null && boxProjection.getAxisOrientation().startsWith("n");
            const extent = northFirst ? [minY, minX, maxY, maxX] : box.extent;
            const boundingBox = transformBoundingBox(extent, boxProjection, projection);
            if (boundingBox) {
                return boundingBox;
            }
        }
    }

    const geographic =
        layer.EX_GeographicBoundingBox !== parent?.EX_GeographicBoundingBox
            ? layer.EX_GeographicBoundingBox
            : undefined;
    const latLon =
        layer.LatLonBoundingBox !== parent?.LatLonBoundingBox
            ? layer.LatLonBoundingBox?.extent
            : undefined;
    const lonLatExtent = geographic ?? latLon;
    return lonLatExtent && transformBoundingBox(lonLatExtent, "EPSG:4326", projection);
}

function findPath(
    layer: CapabilitiesLayer,
    name: string | undefined
): [CapabilitiesLayer, ...CapabilitiesLayer[]] | undefined {
    if (name === undefined || layer.Name === name) {
        return [layer];
    }
    for (const child of layer.Layer ?? []) {
        const path = findPath(child, name);
        if (path) {
            return [...path, layer];
        }
    }
    return undefined;
}
