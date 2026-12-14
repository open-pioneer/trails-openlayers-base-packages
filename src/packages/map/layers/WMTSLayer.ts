// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { batch, computed, reactive } from "@conterra/reactivity-core";
import { createLogger, deprecated, isAbortError } from "@open-pioneer/core";
import { ImageTile } from "ol";
import type { Extent } from "ol/extent";
import WMTSCapabilities from "ol/format/WMTSCapabilities";
import TileLayer from "ol/layer/Tile";
import { transformExtent } from "ol/proj";
import type TileSourceType from "ol/source/Tile";
import WMTS, { optionsFromCapabilities, Options as WMTSSourceOptions } from "ol/source/WMTS";
import Tile from "ol/Tile";
import TileState from "ol/TileState";
import { sourceId } from "open-pioneer:source-info";
// oxlint-disable-next-line @typescript-eslint/no-unused-vars
import type { LayerFactory } from "../LayerFactory";
import { MapModel } from "../model/MapModel";
import { fetchText } from "../utils/fetch";
import { InternalConstructorTag } from "../utils/InternalConstructorTag";
import { AbstractLayer } from "./AbstractLayer";
import {
    ATTACH_TO_MAP,
    GET_DEPS,
    LayerConstructor,
    LayerDependencies,
    SET_METADATA_LOAD_INFO
} from "./shared/internals";
import { LayerConfig } from "./shared/LayerConfig";
import { getAttributions } from "./wmts/getAttributions";
import { DataExtent, getDataExtent } from "./wmts/getDataExtent";
import { getLegendUrl } from "./wmts/getLegendUrl";

/**
 * Configuration options supported by {@link WMTSLayer}.
 *
 * @group Layers
 */
export interface WMTSLayerConfig extends LayerConfig {
    /** URL of the WMTS service. */
    url: string;

    /** The name of the WMTS layer in the service's capabilities. */
    name: string;

    /** The name of the tile matrix set in the service's capabilities. */
    matrixSet: string;

    /**
     * Additional source options for the layer's WMTS source.
     *
     * NOTE: These options are intended for advanced configuration:
     * the WMTS Layer manages some of the OpenLayers source options itself.
     */
    sourceOptions?: Partial<WMTSSourceOptions>;
}

const LOG = createLogger(sourceId);

const deprecatedConstructor = deprecated({
    name: "WMTSLayer constructor",
    packageName: "@open-pioneer/map",
    since: "v1.0.0",
    alternative: "use LayerFactory.create() instead"
});

/**
 * Displays an OGC Web Map Tile Service (WMTS).
 *
 * @group Layers
 */
export class WMTSLayer extends AbstractLayer {
    #url: string;
    #name: string;
    #matrixSet: string;
    #layer: TileLayer<TileSourceType>;
    #sourceOptions: Partial<WMTSSourceOptions>;
    #olSource = reactive<WMTS>();
    #legend = reactive<string | undefined>();
    #capabilitiesDataExtent = reactive<DataExtent | undefined>();
    #dataExtent = computed(() => {
        const dataExtent = this.#capabilitiesDataExtent.value;
        const projection = this.nullableMap?.projection;
        if (!dataExtent || !projection) {
            return undefined;
        }
        // Densified, so the extent still covers edges that curve in the map projection.
        return transformExtent(dataExtent.extent, dataExtent.projection, projection, 8);
    });

    #loadStarted = false;

    readonly #abortController = new AbortController();

    /**
     * @deprecated Prefer using {@link LayerFactory.create} instead of calling the constructor directly
     */
    constructor(config: WMTSLayerConfig);

    /**
     * NOTE: Do not use this overload. Use {@link LayerFactory.create} instead.
     *
     * @internal
     */
    constructor(
        config: WMTSLayerConfig,
        deps: LayerDependencies,
        internalTag: InternalConstructorTag
    );

    constructor(
        config: WMTSLayerConfig,
        deps?: LayerDependencies,
        internalTag?: InternalConstructorTag
    ) {
        if (!internalTag) {
            deprecatedConstructor();
        }

        const layer = new TileLayer();
        super(
            {
                ...config,
                olLayer: layer
            },
            deps,
            internalTag
        );
        this.#url = config.url;
        this.#name = config.name;
        this.#layer = layer;
        this.#matrixSet = config.matrixSet;
        this.#sourceOptions = config.sourceOptions ?? {};
    }

    destroy(): void {
        this.#abortController.abort();
        super.destroy();
    }

    get type() {
        return "wmts" as const;
    }

    /**
     * Returns the current source associated with this layer as a reactive property.
     *
     * Note that the return type may be expanded in the future with additional source types.
     */
    get olSource(): WMTS | undefined {
        return this.#olSource.value;
    }

    /** Legend URL from the service capabilities, if available. */
    override get legend(): string | undefined {
        return this.#legend.value;
    }

    /**
     * The area for which the service provides content for this layer, in the projection of the map.
     *
     * The extent is read from the service's capabilities: the layer's `BoundingBox` in the tile matrix set's CRS,
     * then its `WGS84BoundingBox`, then the `BoundingBox` of the tile matrix set.
     * It is approximate and may be larger than the area that actually contains data.
     * It is undefined while the capabilities are loading, when they declare none of these boxes,
     * or when the layer is not part of a map.
     */
    get dataExtent(): Extent | undefined {
        return this.#dataExtent.value;
    }

    override get sublayers(): undefined {
        return undefined;
    }

    override get layers(): undefined {
        return undefined;
    }

    /** URL of the WMTS service. */
    get url() {
        return this.#url;
    }

    /** The name of the WMTS layer in the service's capabilities. */
    get name() {
        return this.#name;
    }

    /** The name of the tile matrix set in the service's capabilities. */
    get matrixSet() {
        return this.#matrixSet;
    }

    override [ATTACH_TO_MAP](map: MapModel): void {
        super[ATTACH_TO_MAP](map);
        this.#load();
    }

    #load() {
        if (this.#loadStarted) {
            return;
        }
        this.#loadStarted = true;
        this[SET_METADATA_LOAD_INFO]("loading");
        this.#fetchWMTSCapabilities()
            .then((result: string) => {
                batch(() => {
                    this.#initializeWithMetadata(result);
                    this[SET_METADATA_LOAD_INFO]("loaded");
                });
            })
            .catch((error: unknown) => {
                if (isAbortError(error)) {
                    LOG.debug(`Layer '${this.id}' has been destroyed before fetching the data`);
                    return;
                }
                LOG.error(`Failed to initialize WMTS layer '${this.name}'`, error);
                const wrappedError =
                    error instanceof Error
                        ? error
                        : new Error(`Failed to initialize WMTS layer '${this.name}'`);
                this[SET_METADATA_LOAD_INFO]({
                    kind: "error",
                    error: wrappedError
                });
            });
    }

    async #fetchWMTSCapabilities(): Promise<string> {
        const httpService = this[GET_DEPS]().httpService;
        return fetchText(this.#url, httpService, this.#abortController.signal);
    }

    #initializeWithMetadata(metadata: string) {
        const parser = new WMTSCapabilities();
        const capabilities = parser.read(metadata);
        const options = optionsFromCapabilities(capabilities, {
            layer: this.#name,
            matrixSet: this.#matrixSet
        });
        if (!options) {
            throw new Error(`Layer '${this.#name}' was not found in capabilities`);
        }
        if (options.matrixSet !== this.#matrixSet) {
            throw new Error(`Tile matrix set '${this.#matrixSet}' was not found in capabilities`);
        }

        const { attributions: explicitAttributions, ...sourceOptions } = this.#sourceOptions;
        if (sourceOptions.style && sourceOptions.style !== options.style) {
            const styleToUse = this.#existsStyleInCapabilities(capabilities, sourceOptions.style);
            if (!styleToUse) {
                throw new Error(`Style '${sourceOptions.style}' was not found in capabilities`);
            }
        }

        const attributions = explicitAttributions ?? getAttributions(capabilities);
        const source = (this.#olSource.value = new WMTS({
            ...options,
            attributions,
            ...sourceOptions,
            tileLoadFunction: (tile, tileUrl) => {
                this.#loadTile(tile, tileUrl);
            }
        }));
        this.#layer.setSource(source);

        const activeStyleId = source.getStyle();
        const legendUrl = getLegendUrl(capabilities, this.name, activeStyleId);
        this.#legend.value = legendUrl;
        this.#capabilitiesDataExtent.value = getDataExtent(capabilities, this.#name, source);
    }

    async #loadTile(tile: Tile, tileUrl: string): Promise<void> {
        const httpService = this[GET_DEPS]().httpService;
        try {
            if (!(tile instanceof ImageTile)) {
                throw new Error("Only 'ImageTile' is supported for now.");
            }

            const image = tile.getImage();
            if (!image || !isHtmlImage(image)) {
                // Could also be canvas or video
                throw new Error("Only <img> tags are supported as tiles for now.");
            }

            const response = await httpService.fetch(tileUrl);
            if (!response.ok) {
                throw new Error(`Tile request failed with status ${response.status}.`);
            }

            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);
            const finish = () => {
                // Cleanup object URL after load to prevent memory leaks.
                // https://stackoverflow.com/questions/62473876/openlayers-6-settileloadfunction-documented-example-uses-url-createobjecturld
                URL.revokeObjectURL(objectUrl);
                image.removeEventListener("load", finish);
                image.removeEventListener("error", finish);
            };
            image.addEventListener("load", finish);
            image.addEventListener("error", finish);
            image.src = objectUrl;
        } catch (e) {
            tile.setState(TileState.ERROR);
            if (!isAbortError(e)) {
                LOG.error("Failed to load tile", e);
            }
        }
    }

    /* oxlint-disable @typescript-eslint/no-explicit-any */
    #existsStyleInCapabilities(capabilities: any, styleToUse: string): boolean {
        // NOTE: we have a style override, check if the style exists in the capabilities
        // the helper optionsFromCapabilities, supports style, too, but uses the Title instead of the Identifier, to find a match in the capabilities
        const layerDesc = capabilities.Contents?.Layer?.find(
            (layer: any) => layer.Identifier === this.#name
        );
        return layerDesc?.Style?.some((style: any) => style.Identifier === styleToUse) ?? false;
    }
    /* oxlint-enable @typescript-eslint/no-explicit-any */
}

// Ensure layer class is assignable to the constructor interface (there is no "implements" for the class itself).
// oxlint-disable-next-line no-constant-condition
if (false) {
    const check: LayerConstructor<WMTSLayerConfig, WMTSLayer> = WMTSLayer;
    void check;
}

function isHtmlImage(htmlElement: HTMLElement | OffscreenCanvas): htmlElement is HTMLImageElement {
    return "tagName" in htmlElement && htmlElement.tagName === "IMG";
}
