// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { computed, reactive, ReadonlyReactive, synchronized } from "@conterra/reactivity-core";
import { emit, emitter, EventSource } from "@conterra/reactivity-events";
import {
    createAbortError,
    createLogger,
    createManualPromise,
    deprecated,
    isAbortError,
    ManualPromise
} from "@open-pioneer/core";
import { HttpService } from "@open-pioneer/http";
import { PackageIntl } from "@open-pioneer/runtime";
import { Coordinate } from "ol/coordinate";
import { EventsKey } from "ol/events";
import { createEmpty, extend, getCenter, getHeight, getWidth } from "ol/extent";
import { Geometry } from "ol/geom";
import OlMap from "ol/Map";
import { unByKey } from "ol/Observable";
import { Projection } from "ol/proj";
import OlView from "ol/View";
import { sourceId } from "open-pioneer:source-info";
import { LAYER_DEPS, LayerDependencies } from "../layers/shared/internals";
import { BaseFeature } from "../utils/BaseFeature";
import {
    calculateBufferedExtent,
    getPointResolution,
    getResolutionForScale,
    getScaleForPointResolution
} from "../utils/geometry-utils";
import {
    assertInternalConstructor,
    INTERNAL_CONSTRUCTOR_TAG,
    InternalConstructorTag
} from "../utils/InternalConstructorTag";
import { getGeometries } from "./getGeometries";
import {
    DESTROY_HIGHLIGHTS,
    Highlight,
    HighlightOptions,
    Highlights,
    HighlightZoomOptions
} from "./Highlights";
import { LayerCollection } from "./LayerCollection";
import { MapAttributions } from "./MapAttributions";
import { ExtentConfig, InitialPositionConfig } from "./MapConfig";
import { Overlays } from "./Overlays";

const LOG = createLogger(sourceId);

const DEFAULT_OL_POINT_ZOOM_LEVEL = 17;
const DEFAULT_OL_MAX_ZOOM_LEVEL = 20;
const DEFAULT_VIEW_PADDING = { top: 50, right: 20, bottom: 10, left: 20 };

export const DISPLAY_STATUS = Symbol("DISPLAY_STATUS");

const deprecatedHighlights = deprecated({
    name: "MapModel highlight function called",
    packageName: "@open-pioneer/map",
    since: "v1.3.0",
    alternative: "call methods of myMapModel.highlights instead"
});

/**
 * Options supported when calling {@link MapModel.zoom}.
 *
 * @group Map Model
 **/
export interface ZoomOptions {
    /**
     * The zoom-level used if there is no valid extent (such as for single points).
     */
    pointZoom?: number;

    /**
     * The maximum zoom-level for multiple points, line or polygon results.
     */
    maxZoom?: number;

    /**
     * The view padding to make all features visible.
     */
    viewPadding?: MapPadding;

    /**
     * The buffer factor around the extent of the zoomed features. E.g. a value of 1.1 will add
     * 10% to specify the size increase of the extent's width and height.
     */
    buffer?: number;
}

/**
 * Represents an object in the map.
 *
 * @group Map Model
 */
export type DisplayTarget = BaseFeature | Geometry;

/**
 * Map padding, all values are pixels.
 *
 * See https://openlayers.org/en/latest/apidoc/module-ol_View-View.html#padding
 *
 * @group Map Model
 */
export interface MapPadding {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
}

/**
 * An item that should be displayed as part of the attributions for the map.
 *
 * @group Map Model
 */
export interface AttributionItem {
    /**
     * The attribution's text.
     *
     * Note that this property contains raw HTML tags.
     * The HTML content has been sanitized, so it is safe to display in the user interface.
     */
    text: string;
}

type DisplayStatus = "waiting" | "ready" | "error";

/**
 * Represents a map.
 *
 * @group Map Model
 */
export class MapModel {
    readonly #id: string;
    readonly #olMap: OlMap;
    readonly #olView: ReadonlyReactive<OlView>;
    readonly #attributions: MapAttributions;
    readonly #layers = new LayerCollection(this, INTERNAL_CONSTRUCTOR_TAG);
    readonly #highlights: Highlights;
    readonly #overlays: Overlays;
    readonly #layerDeps: LayerDependencies;
    readonly #destroyed = emitter();

    #loadStartEventHandler: EventsKey | undefined;
    #loadEndEventHandler: EventsKey | undefined;
    readonly #olLoading = reactive(false);

    #isDestroyed = false;
    readonly #container: ReadonlyReactive<HTMLElement | undefined>;
    readonly #initialExtent = reactive<ExtentConfig>();
    readonly #viewBindings: ReadonlyReactive<ViewBindings>;
    readonly #scale: ReadonlyReactive<number | undefined>;

    readonly #abortController = new AbortController();
    #displayStatus = reactive<DisplayStatus>("waiting");
    #displayWaiter: ManualPromise<void> | undefined;

    /**
     * @internal
     */
    constructor(
        options: {
            id: string;
            olMap: OlMap;
            initialPosition: InitialPositionConfig | undefined;
            initialExtent: ExtentConfig | undefined;
            showDefaultAttributions: boolean;
            currentIntl: ReadonlyReactive<PackageIntl>;
            httpService: HttpService;
        },
        tag: InternalConstructorTag
    ) {
        assertInternalConstructor(tag);

        this.#id = options.id;
        this.#olMap = options.olMap;
        this.#attributions = new MapAttributions({
            intl: options.currentIntl,
            olMap: this.#olMap,
            showControl: options.showDefaultAttributions
        });

        this.#olView = synchronized(
            () => this.#olMap.getView(),
            (cb) => {
                const key = this.#olMap.on("change:view", cb);
                return () => unByKey(key);
            }
        );

        // NOTE: As early as possible (before any async actions) so we don't miss any events.
        this.#watchLoadingState();

        this.#initialExtent.value = options.initialExtent;
        this.#layerDeps = {
            httpService: options.httpService
        };

        this.#displayStatus.value = "waiting";
        this.#initializeView(options.initialPosition).then(
            () => {
                this.#displayStatus.value = "ready";
                this.#displayWaiter?.resolve();
                this.#displayWaiter = undefined;
            },
            (error) => {
                if (!isAbortError(error)) {
                    LOG.error(`Failed to initialize map`, error);
                }

                this.#displayStatus.value = "error";
                this.#displayWaiter?.reject(new Error(`Failed to initialize map.`));
                this.#displayWaiter = undefined;
            }
        );

        this.#container = synchronized(
            () => this.#olMap.getTargetElement() ?? undefined,
            (cb) => {
                const key = this.#olMap.on("change:target", cb);
                return () => unByKey(key);
            }
        );

        this.#viewBindings = computed(() => createViewBindings(this.#olView.value));
        this.#scale = computed(() => {
            const pointResolution = this.getCenterPointResolution();
            if (pointResolution == null) {
                return undefined;
            }
            return Math.round(getScaleForPointResolution({ pointResolution }));
        });

        // expects fully constructed mapModel
        this.#highlights = new Highlights(this, this.#layerDeps);
        this.#overlays = new Overlays(this);
    }

    /**
     * Destroys this objects, including all layers, highlights and the OL map itself.
     */
    destroy() {
        if (this.#isDestroyed) {
            return;
        }

        this.#isDestroyed = true;
        try {
            emit(this.#destroyed);
        } catch (e) {
            LOG.warn(`Unexpected error from event listener during map model destruction:`, e);
        }

        this.#loadStartEventHandler && unByKey(this.#loadStartEventHandler);
        this.#loadStartEventHandler = undefined;
        this.#loadEndEventHandler && unByKey(this.#loadEndEventHandler);
        this.#loadEndEventHandler = undefined;

        this.#abortController.abort();
        this.#displayWaiter?.reject(new Error("Map model was destroyed."));
        this.#layers.destroy();
        this.#highlights[DESTROY_HIGHLIGHTS]();
        this.#overlays.clear();
        this.#attributions.destroy();
        this.#olMap.dispose();
    }

    /**
     * Emitted when the map model is destroyed.
     */
    get destroyed(): EventSource<void> {
        return this.#destroyed;
    }

    /**
     * Returns the map's current display status.
     * This is `waiting` during initialization and `error` or `ready` when done.
     *
     * @internal
     */
    get [DISPLAY_STATUS](): DisplayStatus {
        return this.#displayStatus.value;
    }

    /**
     * The unique id of the map.
     */
    get id(): string {
        return this.#id;
    }

    /**
     * The initial map extent.
     *
     * May be undefined before the map is shown.
     * This is guaranteed to be initialized if the promise returned by {@link whenDisplayed} has resolved.
     */
    get initialExtent(): ExtentConfig | undefined {
        return this.#initialExtent.value;
    }

    /**
     * Returns the current projection of the map (reactive).
     */
    get projection(): Projection {
        return this.#viewBindings.value.projection;
    }

    /**
     * Returns the current center of the map.
     * Same as `olView.getCenter()`, but reactive.
     */
    get center(): Coordinate | undefined {
        return this.#viewBindings.value.center.value;
    }

    /**
     * Returns the current _view resolution_ of the map, in _projection units per pixel_.
     * Same as `olView.getResolution()`, but reactive.
     *
     * > NOTE: This is only a distance in meters if the map's projection uses meters as its unit.
     * > Use {@link getCenterPointResolution} to obtain meters per pixel for any projection.
     */
    get resolution(): number | undefined {
        return this.#viewBindings.value.resolution.value;
    }

    /**
     * Returns the current zoom level of the map.
     * Same as `olView.getZoom()`, but reactive.
     */
    get zoomLevel(): number | undefined {
        return this.#viewBindings.value.zoom.value;
    }

    /**
     * Returns the current rotation of the map.
     * Same as `olView.getRotation()`, but reactive.
     */
    get rotation(): number | undefined {
        return this.#viewBindings.value.rotation.value;
    }

    /**
     * Returns the current scale of the map.
     *
     * The scale is a value derived from the current `center`, `resolution` and `projection` of the map.
     * The scale will change when the map is zoomed in our out, but depending on the projection, it may also
     * change when the map is _panned_.
     *
     * > NOTE: Technically, this is the _denominator_ of the current scale.
     * > In order to display it, use a format like `1:${scale}`.
     * > The value is rounded to an integer, since it is intended for display.
     */
    get scale(): number | undefined {
        return this.#scale.value;
    }

    /**
     * Returns true if the map is currently loading.
     *
     * This is based on the OpenLayers events `loadstart` and `loadend`,
     * see [Documentation](https://openlayers.org/en/latest/apidoc/module-ol_MapEvent-MapEvent.html#event:loadstart).
     */
    get loading(): boolean {
        return this.#olLoading.value;
    }

    /**
     * Contains all known layers of this map.
     *
     * Note that not all layers in this collection may be active in the OpenLayers map.
     * Also note that not all layers in the OpenLayers map may be contained in this collection.
     */
    get layers(): LayerCollection {
        return this.#layers;
    }

    /**
     * The container in which the map is currently being rendered.
     * This is the same as the target element of the underlying OpenLayers map.
     *
     * May be undefined if the map is not being rendered at the moment.
     * May change at runtime.
     */
    get container(): HTMLElement | undefined {
        return this.#container.value;
    }

    /**
     * Returns attributions for the current content of the map.
     */
    get attributionItems(): AttributionItem[] {
        return this.#attributions.attributionItems;
    }

    /**
     * The raw OpenLayers map.
     */
    get olMap(): OlMap {
        return this.#olMap;
    }

    /**
     * Returns the OpenLayers map's viewport element.
     */
    get viewport(): HTMLElement {
        const viewport = this.#olMap.getViewport();
        if (viewport) {
            return viewport;
        } else {
            // should never happen because we do not support OffscreenCanvas
            throw new Error("olMap's viewport is undefined.");
        }
    }

    /**
     * Returns the current view of the OpenLayers map.
     */
    get olView(): OlView {
        return this.#olView.value;
    }

    /**
     * TODO: Can be removed once the LayerFactory is the only supported way of constructing a layer.
     *
     * @internal
     */
    get [LAYER_DEPS](): LayerDependencies {
        return this.#layerDeps;
    }

    /**
     * Create and receive map overlays
     */
    get overlays(): Overlays {
        return this.#overlays;
    }

    /**
     * Create, receive and zoom to map highlights
     */
    get highlights(): Highlights {
        return this.#highlights;
    }

    /**
     * Changes the current scale of the map to the given value.
     *
     * Internally, this computes the view resolution for the given scale and the current center
     * (see {@link getViewResolutionForScale}) and applies it to the current `olView`.
     *
     * Reading {@link scale} afterwards returns the given value again, rounded to an integer.
     */
    setScale(newScale: number): void {
        const viewResolution = this.getViewResolutionForScale(newScale);
        this.olView.setResolution(viewResolution);
    }

    /**
     * Returns the _point resolution_ at the current map center, in _meters per pixel_.
     *
     * Unlike {@link resolution} (which is in projection units per pixel), this is a real world
     * distance for every projection. It is derived from the current `resolution`, `projection` and
     * `center` of the map, and therefore also changes when the map is _panned_.
     *
     * Returns `undefined` while the map has no resolution or center yet.
     *
     * @see {@link getPointResolution}
     */
    getCenterPointResolution(): number | undefined {
        const resolution = this.resolution;
        if (!resolution) {
            return undefined;
        }

        const center = this.center;
        if (!center) {
            return undefined;
        }

        return getPointResolution({ point: center, projection: this.projection, resolution });
    }

    /**
     * Computes the _view resolution_ (in _projection units per pixel_) needed to display the map at
     * the given `scale` around the current map center.
     *
     * The result can be passed to `olView.setResolution()`; see also {@link setScale}.
     *
     * Returns `undefined` while the map has no center yet.
     *
     * @param scale The target scale (the denominator, i.e. `1:${scale}`).
     * @param targetDpi Optional pixel density, for computing a resolution for an output medium other
     *   than the screen. Defaults to `DEFAULT_DPI` (~90.71), the standardized screen dpi.
     *
     * @see {@link getResolutionForScale}
     */
    getViewResolutionForScale(scale: number, targetDpi?: number): number | undefined {
        const center = this.center;
        if (!center) {
            return undefined;
        }

        return getResolutionForScale({
            scale,
            point: center,
            projection: this.projection,
            dpi: targetDpi
        });
    }

    /**
     * Zooms to the given targets.
     */
    zoom(displayTargets: DisplayTarget[], options?: ZoomOptions | undefined): void {
        const olView = this.olView;
        const geometries = getGeometries(displayTargets);
        if (geometries.length === 0) {
            return;
        }

        let extent = createEmpty();
        for (const geometry of geometries) {
            extent = extend(extent, geometry.getExtent());
        }

        const bufferParameter = options?.buffer;
        if (typeof bufferParameter === "number") {
            extent = calculateBufferedExtent(extent, bufferParameter);
        }

        const center = getCenter(extent);
        const isPoint = getWidth(extent) === 0 && getHeight(extent) === 0;
        const zoomLevel = isPoint
            ? (options?.pointZoom ?? DEFAULT_OL_POINT_ZOOM_LEVEL)
            : (options?.maxZoom ?? DEFAULT_OL_MAX_ZOOM_LEVEL);
        if (center && center.length) {
            olView.setCenter(center);
        }

        const {
            top = 0,
            right = 0,
            bottom = 0,
            left = 0
        } = options?.viewPadding ?? DEFAULT_VIEW_PADDING;
        const padding = [top, right, bottom, left];

        if (extent) {
            olView.fit(extent, { maxZoom: zoomLevel, padding });
        } else if (zoomLevel) {
            olView.setZoom(zoomLevel);
        }
    }

    /**
     * Creates a highlight at the given targets.
     *
     * A highlight is a temporary graphic on the map that calls attention to a point or an area.
     *
     * Call `destroy()` on the returned highlight object to remove the highlight.
     *
     * @deprecated Highlight functions will be removed in a future major release; call {@link Highlights.add} instead.
     */
    highlight(geometries: DisplayTarget[], options?: HighlightOptions | undefined): Highlight {
        deprecatedHighlights();
        return this.#highlights.add(geometries, options);
    }

    /**
     * Creates a highlight and zooms to the given targets.
     *
     * See also {@link highlight} and {@link zoom}.
     *
     * @deprecated Highlight functions will be removed in a future major release; call {@link Highlights.addAndZoom} instead.
     */
    highlightAndZoom(geometries: DisplayTarget[], options?: HighlightZoomOptions): Highlight {
        deprecatedHighlights();
        return this.#highlights.addAndZoom(geometries, options ?? {});
    }

    /**
     * Removes any existing highlights from the map.
     *
     * @deprecated Highlight functions will be removed in a future major release; call {@link Highlights.clear} instead.
     */
    removeHighlights(): void {
        deprecatedHighlights();
        this.#highlights.clear();
    }

    /**
     * Returns a promise that resolves when the map has mounted in the DOM.
     */
    whenDisplayed(): Promise<void> {
        if (this.#isDestroyed) {
            return Promise.reject(new Error("Map model was destroyed."));
        }
        if (this.#displayStatus.value === "error") {
            return Promise.reject(new Error(`Failed to initialize map.`));
        }
        if (this.#displayStatus.value === "ready") {
            return Promise.resolve();
        }
        return (this.#displayWaiter ??= createManualPromise()).promise;
    }

    /**
     * Waits for the map to be displayed and then initializes the view (if necessary).
     *
     * May simply resolve when done, or throw an error when a problem occurs.
     * AbortError is thrown when cancelled via `this.#abortController`, for example
     * when the map model is destroyed before it has ever been displayed.
     */
    async #initializeView(initialPosition: InitialPositionConfig | undefined): Promise<void> {
        try {
            await waitForMapSize(this.olMap, this.#abortController.signal); // may throw on cancel
        } catch (e) {
            if (isAbortError(e)) {
                throw e;
            }
            throw new Error(`Failed to wait for the map to be displayed.`, { cause: e });
        }

        try {
            const olMap = this.#olMap;
            const view = olMap.getView();

            if (this.#initialExtent.value) {
                // Initial extent was set from the outside. We simply ensure that it gets displayed by the map.
                const extent = this.#initialExtent.value;
                const olExtent = [extent.xMin, extent.yMin, extent.xMax, extent.yMax];

                const olCenter = getCenter(olExtent);
                const resolution = view.getResolutionForExtent(olExtent);
                LOG.debug(`Applying initial extent`, extent);
                LOG.debug(`  Computed center:`, olCenter);
                LOG.debug(`  Computed resolution:`, resolution);

                view.setCenter(olCenter);
                view.setResolution(resolution);
            } else {
                if (initialPosition) {
                    view.setZoom(initialPosition.zoom);
                    view.setCenter([initialPosition.center.x, initialPosition.center.y]);
                }

                // Initial extent was NOT set from the outside.
                // We detect whatever the view is displaying and consider it to be the initial extent.
                const olExtent = view.calculateExtent();
                const [xMin = 0, yMin = 0, xMax = 0, yMax = 0] = olExtent;
                const extent: ExtentConfig = { xMin, yMin, xMax, yMax };
                LOG.debug(`Detected initial extent`, extent);

                this.#initialExtent.value = extent;
            }
        } catch (e) {
            throw new Error(`Failed to apply the initial extent.`, { cause: e });
        }
    }

    /**
     * Subscribes to the OpenLayers loading state.
     */
    #watchLoadingState() {
        this.#loadStartEventHandler = this.#olMap.on("loadstart", () => {
            this.#olLoading.value = true;
        });
        this.#loadEndEventHandler = this.#olMap.on("loadend", () => {
            this.#olLoading.value = false;
        });
    }
}

interface ViewBindings {
    resolution: ReadonlyReactive<number | undefined>;
    center: ReadonlyReactive<Coordinate | undefined>;
    zoom: ReadonlyReactive<number | undefined>;
    rotation: ReadonlyReactive<number | undefined>;
    projection: Projection; // not reactive (change view to change projection)
}

function createViewBindings(view: OlView): ViewBindings {
    return {
        resolution: synchronized(
            () => view.getResolution() ?? undefined,
            (cb) => {
                const key = view.on("change:resolution", cb);
                return () => unByKey(key);
            }
        ),
        center: synchronized(
            () => view.getCenter() ?? undefined,
            (cb) => {
                const key = view.on("change:center", cb);
                return () => unByKey(key);
            }
        ),
        zoom: synchronized(
            () => view.getZoom() ?? undefined,
            (cb) => {
                const key = view.on("change:resolution", cb);
                return () => unByKey(key);
            }
        ),
        rotation: synchronized(
            () => view.getRotation(),
            (cb) => {
                const key = view.on("change:rotation", cb);
                return () => unByKey(key);
            }
        ),
        projection: view.getProjection()
    };
}

function waitForMapSize(olMap: OlMap, signal: AbortSignal): Promise<void> {
    const promise = new Promise<void>((resolve, reject) => {
        let eventKey: EventsKey | undefined;

        function checkSize() {
            const currentSize = olMap.getSize() ?? [];
            const [width = 0, height = 0] = currentSize;
            if (currentSize && width > 0 && height > 0) {
                finish();
            }
        }

        function onAbort() {
            finish(createAbortError());
        }

        function finish(error?: Error | undefined) {
            if (eventKey) {
                unByKey(eventKey);
                eventKey = undefined;
            }
            signal.removeEventListener("abort", onAbort);

            if (error) {
                reject(error);
            } else {
                resolve(wait(25)); // Give the map some time to render
            }
        }

        if (signal.aborted) {
            finish(createAbortError());
            return;
        }

        signal.addEventListener("abort", onAbort);
        eventKey = olMap.on("change:size", checkSize);
    });
    return promise;
}

function wait(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
