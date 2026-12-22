// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { computed, Reactive, reactive } from "@conterra/reactivity-core";
import type { Extent } from "ol/extent";
import { MapModel } from "../../model/MapModel";
import {
    assertInternalConstructor,
    INTERNAL_CONSTRUCTOR_TAG,
    InternalConstructorTag
} from "../../utils/InternalConstructorTag";
import type { LayerLoadInfo, LayerLoadState } from "../AbstractLayer";
import { AbstractLayerBase } from "../AbstractLayerBase";
import { unionExtents } from "../shared/boundingBox";
import {
    ATTACH_TO_MAP,
    ATTACH_TO_PARENT,
    CHECK_EFFECTIVE_VISIBILITY,
    DETACH_FROM_MAP,
    GET_RAW_SUBLAYERS,
    SET_LEGEND
} from "../shared/internals";
import { LayerBaseConfig } from "../shared/LayerConfig";
import { SublayerBaseType } from "../shared/SublayerBaseType";
import { SublayersCollection } from "../shared/SublayersCollection";
import { WMSLayer } from "../WMSLayer";
import { getBoundingBox } from "./getBoundingBox";
import type { ScaleDenominators } from "./getScaleDenominators";

/**
 * Configuration options to construct the sublayers of a {@link WMSLayer}.
 *
 * @group Layers
 */
export interface WMSSublayerConfig extends LayerBaseConfig {
    /**
     * The name of the WMS sublayer in the service's capabilities.
     * Not mandatory, e.g. for WMS group layer. See [WMS spec](https://www.ogc.org/standard/wms/).
     */
    name?: string;

    /** Configuration for nested sublayers. */
    sublayers?: WMSSublayerConfig[];
}

export const SET_SUBLAYER_LOAD_INFO = Symbol("SET_SUBLAYER_LOAD_INFO");
export const SET_SCALE_DENOMINATORS = Symbol("SET_SCALE_DENOMINATORS");

/** The standardized pixel size of the WMS specification. */
const PIXEL_SIZE_IN_METERS = 0.00028;

/**
 * Represents a sublayer of a {@link WMSLayer}.
 *
 * @group Layers
 */
export class WMSSublayer extends AbstractLayerBase implements SublayerBaseType {
    #parent: WMSSublayer | WMSLayer | undefined;
    #parentLayer: WMSLayer | undefined;
    #name: string | undefined;
    #legend = reactive<string>();
    #sublayers: SublayersCollection<WMSSublayer>;
    #visible: Reactive<boolean>;
    #loadInfo = reactive<LayerLoadInfo>("loaded");
    #boundingBox = computed(() => {
        const projection = this.nullableMap?.projection;
        if (!projection) {
            return undefined;
        }
        const capabilities = this.parentLayer.capabilities;
        const ownBoundingBox =
            this.#name && capabilities
                ? getBoundingBox(capabilities, this.#name, projection)
                : undefined;
        return (
            ownBoundingBox ??
            unionExtents(this.#sublayers[GET_RAW_SUBLAYERS]().map((child) => child.boundingBox))
        );
    });
    #scaleDenominators = reactive<ScaleDenominators>({});
    #visibleInScale = computed(() => {
        const map = this.nullableMap;
        if (!map) {
            return true;
        }

        const resolution = map.resolution;
        if (resolution == null || !this.parent.visibleInScale) {
            return false;
        }
        return resolution >= this.minResolution && resolution < this.maxResolution;
    });

    /**
     * @internal
     */
    constructor(config: WMSSublayerConfig, tag: InternalConstructorTag) {
        assertInternalConstructor(tag);

        super(config);
        this.#name = config.name;
        this.#visible = reactive(config.visible ?? true);
        this.#sublayers = new SublayersCollection(
            constructSublayers(config.sublayers),
            INTERNAL_CONSTRUCTOR_TAG
        );
    }

    override get type() {
        return "wms-sublayer" as const;
    }

    /**
     * The name of the WMS sublayer in the service's capabilities.
     *
     * Is optional as a WMS group layer in a WMS service does not need to have a name.
     */
    get name(): string | undefined {
        return this.#name;
    }

    override get layers(): undefined {
        return undefined;
    }

    override get sublayers(): SublayersCollection<WMSSublayer> {
        return this.#sublayers;
    }

    override get parent(): WMSSublayer | WMSLayer {
        const parent = this.#parent;
        if (!parent) {
            throw new Error(`WMS sublayer ${this.id} has not been attached to its parent yet.`);
        }
        return parent;
    }

    get parentLayer(): WMSLayer {
        const parentLayer = this.#parentLayer;
        if (!parentLayer) {
            throw new Error(`WMS sublayer ${this.id} has not been attached to its parent yet.`);
        }
        return parentLayer;
    }

    override get legend(): string | undefined {
        return this.#legend.value;
    }

    /**
     * The bounding box of the layer with this {@link name} in the service's capabilities,
     * or of its closest ancestor that declares one.
     * Falls back to the bounding boxes of its children in the capabilities, then of the child sublayers.
     */
    override get boundingBox(): Extent | undefined {
        return this.#boundingBox.value;
    }

    get loadState(): LayerLoadState {
        const current = this.#loadInfo.value;
        if (typeof current === "string") {
            return current;
        }
        return current.kind;
    }

    /**
     * The error (if any) that prevented this sublayer from loading.
     */
    get loadError(): Error | undefined {
        const current = this.#loadInfo.value;
        if (typeof current === "object" && "kind" in current && current.kind === "error") {
            return current.error;
        }
        return undefined;
    }

    override get visible(): boolean {
        return this.#visible.value;
    }

    /**
     * The minimum resolution (inclusive) at which this sublayer will be visible.
     *
     * Derived from the `MinScaleDenominator` in the service capabilities and the map's projection.
     * `0` if there is no limit, or while the capabilities or the map are not available.
     */
    get minResolution(): number {
        return this.#toResolution(this.#scaleDenominators.value.min) ?? 0;
    }

    /**
     * The maximum resolution (exclusive) below which this sublayer will be visible.
     *
     * Derived from the `MaxScaleDenominator` in the service capabilities and the map's projection.
     * `Infinity` if there is no limit, or while the capabilities or the map are not available.
     */
    get maxResolution(): number {
        return this.#toResolution(this.#scaleDenominators.value.max) ?? Infinity;
    }

    /**
     * Whether the sublayer and its parents are visible in the current map scale or not.
     */
    get visibleInScale(): boolean {
        return this.#visibleInScale.value;
    }

    /**
     * @internal
     */
    protected override [CHECK_EFFECTIVE_VISIBILITY](): boolean {
        return super[CHECK_EFFECTIVE_VISIBILITY]() && this.visibleInScale;
    }

    /**
     * Called by the parent layer when it is attached to the map to attach all sublayers.
     *
     * @internal
     */
    override [ATTACH_TO_MAP](map: MapModel): void {
        super[ATTACH_TO_MAP](map);

        // Recurse into nested sublayers
        for (const sublayer of this.sublayers[GET_RAW_SUBLAYERS]()) {
            sublayer[ATTACH_TO_MAP](map);
        }
    }

    /** @internal */
    override [DETACH_FROM_MAP](): void {
        super[DETACH_FROM_MAP]();
        for (const sublayer of this.#sublayers[GET_RAW_SUBLAYERS]()) {
            sublayer[DETACH_FROM_MAP]();
        }
    }

    /**
     * Attaches this sublayer to its parent _layer_ and its immediate parent _layer or sublayer_.
     *
     * @internal
     */
    [ATTACH_TO_PARENT](parentLayer: WMSLayer, parent: WMSLayer | WMSSublayer): void {
        if (this.#parent) {
            throw new Error(
                `WMS sublayer '${this.id}' has already been attached to parent '${this.#parent.id}'`
            );
        }
        this.#parent = parent;

        if (this.#parentLayer) {
            throw new Error(
                `WMS sublayer '${this.id}' has already been attached to parent layer '${this.#parentLayer.id}'`
            );
        }
        this.#parentLayer = parentLayer;

        // Recurse into nested sublayers
        for (const sublayer of this.sublayers[GET_RAW_SUBLAYERS]()) {
            sublayer[ATTACH_TO_PARENT](parentLayer, this);
        }
    }

    /**
     * Called by the parent layer to update the legend on load.
     *
     * @internal
     */
    [SET_LEGEND](legendUrl: string | undefined) {
        this.#legend.value = legendUrl;
    }

    /**
     * Called by the parent layer once the capabilities have been validated.
     *
     * @internal
     */
    [SET_SUBLAYER_LOAD_INFO](loadInfo: LayerLoadInfo): void {
        this.#loadInfo.value = loadInfo;
    }

    /**
     * Called by the parent layer once the capabilities have been loaded.
     *
     * @internal
     */
    [SET_SCALE_DENOMINATORS](scaleDenominators: ScaleDenominators): void {
        this.#scaleDenominators.value = scaleDenominators;
    }

    override setVisible(newVisibility: boolean): void {
        this.#visible.value = newVisibility;
    }

    // Uses the nominal meters per unit: a WMS server typically derives the scale from the
    // requested box and image size, not from the point resolution at the map center.
    #toResolution(denominator: number | undefined): number | undefined {
        const projection = this.nullableMap?.projection;
        if (denominator == null || !projection) {
            return undefined;
        }
        const metersPerUnit = projection.getMetersPerUnit() ?? 1;
        return (denominator * PIXEL_SIZE_IN_METERS) / metersPerUnit;
    }
}

/**
 * Constructs a tree of wms sublayers from a nested configuration object.
 */
export function constructSublayers(sublayerConfigs: WMSSublayerConfig[] = []): WMSSublayer[] {
    const sublayers: WMSSublayer[] = [];
    try {
        for (const sublayerConfig of sublayerConfigs) {
            sublayers.push(new WMSSublayer(sublayerConfig, INTERNAL_CONSTRUCTOR_TAG));
        }
        return sublayers;
    } catch (e) {
        // Ensure previous sublayers are destroyed if a single constructor throws
        while (sublayers.length) {
            const layer = sublayers.pop();
            layer?.destroy();
        }
        throw new Error("Failed to construct sublayers.", { cause: e });
    }
}
