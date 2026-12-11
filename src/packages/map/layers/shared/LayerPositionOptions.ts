// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { Layer } from "../unions";

/**
 * These options can be used to insert a new layer at a specific location in the top level hierarchy.
 *
 * @group Layer Utilities
 **/
export type AddLayerOptions = AddLayerOptionsTopBottom | AddLayerOptionsAboveBelow;

/**
 * These options specify the new position of a top level operational layer moved with `LayerCollection.moveLayer()`.
 *
 * @group Layer Utilities
 **/
export type MoveLayerOptions = MoveLayerOptionsTopBottom | MoveLayerOptionsAboveBelow;

/**
 * @group Layer Utilities
 */
export interface MoveLayerOptionsTopBottom {
    /**
     * Where to move the layer.
     *
     * - "top": Move the layer _above_ all other *normal* operational layers (note: still below `"topmost"` layers).
     * - "bottom": Move the layer _below_ all other operational layers.
     * - "topmost": Move the layer _above_ all other topmost layers.
     */
    at: "top" | "bottom" | "topmost";
}

/**
 * @group Layer Utilities
 */
export interface MoveLayerOptionsAboveBelow {
    /**
     * Where to move the layer.
     *
     * - "above": Move the layer _above_ the specified `reference` layer.
     * - "below": Move the layer _below_ the specified `reference` layer.
     *
     * The layer becomes a topmost layer if the reference is a topmost layer, and a normal operational layer otherwise.
     */
    at: "above" | "below";

    /**
     * The layer that serves as a reference point for the move.
     *
     * Can be specified either as a layer object or an `id`.
     *
     * The reference must be a top level operational layer in the layer collection.
     * Otherwise an error will be thrown.
     */
    reference: Layer | string;
}

/**
 * @group Layer Utilities
 */
export interface AddLayerOptionsBase {
    /**
     * Where to insert the new layer.
     *
     * Default: "top"
     *
     * - "top": Insert the new layer _above_ all other *normal* operational layers (note: still below `"topmost"` layers).
     * - "bottom": Insert the new layer _below_ all other operational layers.
     * - "above": Insert the new layer _above_ the specified `reference` layer.
     * - "below": Insert the new layer _below_ the specified `reference` layer.
     * - "topmost": Insert a new layer that is always displayed on top of all layers that were added at `top` (e.g. a highlight layer).
     * - "base": Insert a new layer as a base layer.
     */
    at: "top" | "bottom" | "above" | "below" | "topmost" | "base";
}

/**
 * @group Layer Utilities
 */
export interface AddLayerOptionsTopBottom extends AddLayerOptionsBase {
    at: "top" | "bottom" | "topmost" | "base";
}

/**
 * @group Layer Utilities
 */
export interface AddLayerOptionsAboveBelow extends AddLayerOptionsBase {
    at: "above" | "below";

    /**
     * The layer that serves as a reference point for insertion.
     *
     * Can be specified either as a layer object or an `id`.
     *
     * The reference must be a top level operational layer in the layer collection.
     * Otherwise an error will be thrown.
     */
    reference: Layer | string;
}
