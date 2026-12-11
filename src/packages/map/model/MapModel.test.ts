// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { constant, watchValue } from "@conterra/reactivity-core";
import { HttpService } from "@open-pioneer/http";
import {
    mockMapRender,
    waitForInitialExtent,
    waitForMapRender
} from "@open-pioneer/map-test-utils";
import { createIntl } from "@open-pioneer/test-utils/vanilla";
import { LineString, Point } from "ol/geom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMapModel } from "./createMapModel";
import { MapConfig } from "./MapConfig";
import { MapModel } from "./MapModel";

const MOCKED_HTTP_SERVICE = {
    fetch: vi.fn()
};

let model: MapModel | undefined;

afterEach(() => {
    model?.destroy();
    model = undefined;

    document.body.innerHTML = ""; // clear
    vi.restoreAllMocks();
});

describe("initial extent", () => {
    it("sets the initial extent if configured", async () => {
        const extent = {
            xMin: 577252,
            yMin: 6026906,
            xMax: 1790460,
            yMax: 7318386
        };
        model = await create("foo", {
            initialView: {
                kind: "extent",
                extent
            },
            projection: "EPSG:3857"
        });
        expect(model.initialExtent).toEqual(extent);

        const olMap = model.olMap;
        const oldCenter = olMap.getView().getCenter();
        const oldZoom = olMap.getView().getZoom();

        // Initially the map has no size, zoom and center.
        expect(olMap.getSize()).toBeFalsy();
        expect(oldZoom).toEqual(undefined);
        expect(oldCenter).toEqual(undefined);

        mockMapRender(model);
        await waitForMapRender(model);

        const finalCenter = olMap.getView().getCenter();
        const finalZoom = olMap.getView().getZoom();
        expect(finalZoom).toBeCloseTo(3.6);
        expect(finalCenter).toEqual([1183856, 6672646]);
    });

    it("sets the initial extent if only center and zoom are configured", async () => {
        model = await create("foo", {
            initialView: {
                kind: "position",
                center: {
                    x: 1183856,
                    y: 6672646
                },
                zoom: 4
            },
            projection: "EPSG:3857"
        });
        expect(model.initialExtent).toBe(undefined);

        const olMap = model.olMap;
        const oldCenter = olMap.getView().getCenter();
        const oldZoom = olMap.getView().getZoom();

        // Initially the map has no size, zoom and center.
        expect(olMap.getSize()).toBeFalsy();
        expect(oldZoom).toBe(undefined);
        expect(oldCenter).toBe(undefined);

        mockMapRender(model);
        await waitForMapRender(model);

        const initialExtent = model.initialExtent;
        if (!initialExtent) {
            throw new Error("initial extent not present");
        }

        const { xMin, xMax } = initialExtent;
        expect(xMin).toBeCloseTo(694659, -1);
        expect(xMax).toBeCloseTo(1673052, -1);
    });
});

it("tracks the OpenLayers target", async () => {
    model = await create("foo", {});
    expect(model.container).toBeUndefined();

    const div = document.createElement("div");
    model.olMap.setTarget(div);
    expect(model.container).toBe(div);

    model.olMap.setTarget(undefined);
    expect(model.container).toBeUndefined();
});

it("exposes the OpenLayers load status as a reactive property", async () => {
    model = await create("foo", {});

    const events: boolean[] = [];
    watchValue(
        () => model!.loading,
        (loading) => {
            events.push(loading);
        },
        { dispatch: "sync" }
    );

    expect(model.loading).toBe(false);
    expect(events.length).toBe(0);

    model.olMap.dispatchEvent("loadstart");
    expect(model.loading).toBe(true);
    expect(events).toEqual([true]);

    model.olMap.dispatchEvent("loadend");
    expect(model.loading).toBe(false);
    expect(events).toEqual([true, false]);
});

it("has a defined map viewport", async () => {
    model = await create("foo", {});
    const viewport = model.viewport;

    expect(viewport).toBeDefined();
    expect(viewport).toBe(model.olMap.getViewport());
});

it("destroys the overlays when the map is destroyed", async () => {
    model = await create("foo", {});
    const overlay = model.overlays.add({ content: "overlay" });
    expect(overlay.isDestroyed).toBe(false);

    model.destroy();
    expect(overlay.isDestroyed).toBe(true);
    expect(model.overlays.getAll()).toHaveLength(0);
});

describe("zoom", () => {
    it("should successfully zoom for geometries", async () => {
        model = await create("foo", {});
        const olMap = model.olMap;

        const point = new Point([852011.307424, 6788511.322702]);
        const line = new LineString([
            [851890.680238, 6788133.616293],
            [859419.420804, 6790407.617885]
        ]);

        model.zoom([point], {});
        const zoomLevel = olMap.getView().getZoom();
        expect(zoomLevel).toBeTruthy();

        model.zoom([line], {});
        const zoomLevel2 = olMap.getView().getZoom();
        expect(zoomLevel2).toBeTruthy();

        expect(zoomLevel).not.toEqual(zoomLevel2);

        model.zoom([point], {});
        const newZoomLevel = olMap.getView().getZoom();
        expect(newZoomLevel).toBeTruthy();
        expect(newZoomLevel).toEqual(zoomLevel);
    });

    it("should successfully zoom with buffered geometries", async () => {
        model = await create("foo", {});
        const olMap = model.olMap;

        const line = new LineString([
            [851890.680238, 6788133.616293],
            [859419.420804, 6790407.617885]
        ]);

        model.zoom([line], {});
        const zoomLevel2 = olMap.getView().getZoom();
        expect(zoomLevel2).toBeTruthy();

        model.zoom([line], { buffer: 1.2 });
        const zoomLevel2WithBuffer = olMap.getView().getZoom();
        expect(zoomLevel2WithBuffer).toBeTruthy();
        expect(zoomLevel2WithBuffer).not.toEqual(zoomLevel2);
        if (typeof zoomLevel2WithBuffer != "number") {
            throw Error("Expected zoom level to be a number");
        }
        expect(zoomLevel2).toBeGreaterThan(zoomLevel2WithBuffer);
    });

    it("should fit horizontal and vertical lines instead of using the point zoom level", async () => {
        model = await create("foo", {});
        const olMap = model.olMap;

        const horizontalLine = new LineString([
            [851890.680238, 6788133.616293],
            [859419.420804, 6788133.616293]
        ]);
        model.zoom([horizontalLine], { pointZoom: 2 });
        const horizontalZoom = olMap.getView().getZoom();
        expect(horizontalZoom).toBeGreaterThan(2);

        const verticalLine = new LineString([
            [851890.680238, 6788133.616293],
            [851890.680238, 6790407.617885]
        ]);
        model.zoom([verticalLine], { pointZoom: 2 });
        const verticalZoom = olMap.getView().getZoom();
        expect(verticalZoom).toBeGreaterThan(2);
    });
});

describe("whenDisplayed", () => {
    it("notifies the user when the map is already being displayed", async () => {
        model = await create("foo", {});
        model.olMap.setSize([500, 500]); // simulate map mount

        await waitForInitialExtent(model);

        let ready = false;
        const promise = model.whenDisplayed().then(() => {
            ready = true;
        });
        await waitTick();
        expect(ready).toBe(true); // Resolves immediately

        await promise; // just to catch error (if any)
    });

    it("throws an error if map display already failed", async () => {
        model = await create("foo", {});
        model.destroy();

        let error: unknown;
        const promise = model.whenDisplayed().catch((e) => {
            error = e;
        });

        // promise rejects immediately
        await waitTick();
        expect(error).toMatchInlineSnapshot("[Error: Map model was destroyed.]");
        await promise;
    });

    it("notifies the user when the map is being displayed later", async () => {
        model = await create("foo", {});

        let ready = false;
        const promise = model.whenDisplayed().then(() => {
            ready = true;
        });

        // Wait a tick: the promise above does not resolve immediately because the map is not yet being displayed
        await waitTick();
        expect(ready).toBe(false);

        model.olMap.setSize([500, 500]); // simulate map mount
        await promise;

        expect(ready).toBe(true);
    });

    it("throws an error if the model is destroyed before being displayed", async () => {
        model = await create("foo", {});

        const promise = model.whenDisplayed();
        model.destroy();

        await expect(promise).rejects.toMatchInlineSnapshot("[Error: Map model was destroyed.]");
    });
});

function create(mapId: string, mapConfig: MapConfig) {
    return createMapModel(
        mapId,
        mapConfig,
        constant(createIntl()),
        MOCKED_HTTP_SERVICE as HttpService
    );
}

function waitTick() {
    return new Promise<void>((resolve) => resolve());
}
