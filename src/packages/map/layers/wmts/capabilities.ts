// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

/**
 * Returns the layer with the given identifier from parsed WMTS capabilities.
 *
 * Returns undefined if the capabilities have no layer list or no layer with that identifier.
 */
export function findLayer(
    capabilities: Record<string, unknown>,
    layerId: string
): Record<string, unknown> | undefined {
    const contents = capabilities.Contents;
    const layers = isRecord(contents) ? contents.Layer : undefined;
    if (!Array.isArray(layers)) {
        return undefined;
    }
    return layers.find(
        (layer: unknown): layer is Record<string, unknown> =>
            isRecord(layer) && layer.Identifier === layerId
    );
}

/**
 * Returns true if `value` is an object whose properties can be read.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}
