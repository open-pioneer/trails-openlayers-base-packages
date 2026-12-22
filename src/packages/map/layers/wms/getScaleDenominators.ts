// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

/**
 * The scale range declared for a layer. A missing value means that there is no limit.
 */
export interface ScaleDenominators {
    min?: number | undefined;
    max?: number | undefined;
}

/**
 * Returns the scale denominators of the named layer in the service capabilities.
 *
 * The OpenLayers parser has already copied the values of parent layers into child layers that declare none.
 */
/* oxlint-disable @typescript-eslint/no-explicit-any */
export function getScaleDenominators(
    capabilities: Record<string, any>,
    layerName: string
): ScaleDenominators {
    const layer = findLayer(capabilities?.Capability?.Layer, layerName);
    return {
        min: toDenominator(layer?.MinScaleDenominator),
        max: toDenominator(layer?.MaxScaleDenominator)
    };
}

function findLayer(
    layer: Record<string, any> | undefined,
    name: string
): Record<string, any> | undefined {
    if (!layer || layer.Name === name) {
        return layer;
    }
    for (const child of layer.Layer ?? []) {
        const found = findLayer(child, name);
        if (found) {
            return found;
        }
    }
    return undefined;
}

function toDenominator(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/* oxlint-enable @typescript-eslint/no-explicit-any */
