// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { nextTick, watchValue } from "@conterra/reactivity-core";
import { setupMap, SimpleMapOptions } from "@open-pioneer/map-test-utils";
import View from "ol/View";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { WMSLayer, WMSLayerConfig } from "../WMSLayer";
import { WMSSublayer, WMSSublayerConfig } from "./WMSSublayer";

const CAPABILITIES = readFileSync(
    resolve(import.meta.dirname, "./test-data/wms_scale_ranges.xml"),
    "utf-8"
);

// Resolution in m/px of a scale denominator, for a pixel size of 0.28 mm.
const RES_1000 = 0.28;
const RES_25000 = 7;
const RES_50000 = 14;

afterEach(() => {
    vi.restoreAllMocks();
});

it("has no scale limits if the capabilities declare none", async () => {
    const { sublayers } = await setup({
        sublayers: [sublayer("unlimited"), sublayer("zero")]
    });

    for (const layer of sublayers) {
        expect(layer.minResolution).toBe(0);
        expect(layer.maxResolution).toBe(Infinity);
        expect(layer.visibleInScale).toBe(true);
    }
});

it("converts the scale denominators into resolutions", async () => {
    const { sublayers } = await setup({
        sublayers: [sublayer("min-only"), sublayer("max-only"), sublayer("both")]
    });
    const [minOnly, maxOnly, both] = sublayers;

    expect(minOnly!.minResolution).toBeCloseTo(RES_1000, 10);
    expect(minOnly!.maxResolution).toBe(Infinity);
    expect(maxOnly!.minResolution).toBe(0);
    expect(maxOnly!.maxResolution).toBeCloseTo(RES_50000, 10);
    expect(both!.minResolution).toBeCloseTo(RES_1000, 10);
    expect(both!.maxResolution).toBeCloseTo(RES_50000, 10);
});

it("includes the minimum resolution and excludes the maximum resolution", async () => {
    const { map, sublayers } = await setup({ sublayers: [sublayer("both")] });
    const both = sublayers[0]!;
    const view = map.olMap.getView();

    view.setResolution(RES_1000);
    expect(both.visibleInScale).toBe(true);

    view.setResolution(RES_1000 * 0.99);
    expect(both.visibleInScale).toBe(false);

    view.setResolution(RES_50000);
    expect(both.visibleInScale).toBe(false);

    view.setResolution(RES_50000 * 0.99);
    expect(both.visibleInScale).toBe(true);
});

it("notifies about changes of the resolution and updates effectivelyVisible", async () => {
    const { map, sublayers } = await setup({ sublayers: [sublayer("both")] });
    const both = sublayers[0]!;
    const changes: boolean[] = [];
    const handle = watchValue(
        () => both.effectivelyVisible,
        (value) => {
            changes.push(value);
        }
    );

    map.olMap.getView().setResolution(2 * RES_50000);
    await vi.waitFor(() => expect(changes).toEqual([false]));
    expect(both.visibleInScale).toBe(false);
    expect(both.visible).toBe(true);
    handle.destroy();
});

it("applies the scale range once the capabilities have been loaded", async () => {
    const response = Promise.withResolvers<Response>();
    const { layer, sublayers } = await setup({
        sublayers: [sublayer("both")],
        fetch: () => response.promise
    });
    const both = sublayers[0]!;
    expect(both.maxResolution).toBe(Infinity);

    const changes: number[] = [];
    const handle = watchValue(
        () => both.maxResolution,
        (value) => {
            changes.push(value);
        }
    );
    response.resolve(new Response(CAPABILITIES));
    await vi.waitFor(() => expect(layer.loadState).toBe("loaded"));
    await vi.waitFor(() => expect(changes).toHaveLength(1));
    expect(changes[0]).toBeCloseTo(RES_50000, 10);
    handle.destroy();
});

it("uses the scale range inherited in the capabilities", async () => {
    const { sublayers } = await setup({ sublayers: [sublayer("inherits")] });
    expect(sublayers[0]!.maxResolution).toBeCloseTo(RES_25000, 10);
});

it("is not visible in scale if the parent sublayer is not", async () => {
    const { map, sublayers } = await setup({
        sublayers: [{ ...sublayer("group"), sublayers: [sublayer("wider")] }]
    });
    const child = sublayers[0]!.sublayers.getSublayers()[0]!;

    map.olMap.getView().setResolution(RES_50000);
    expect(child.maxResolution).toBeGreaterThan(RES_50000);
    expect(child.visibleInScale).toBe(false);
    expect(child.effectivelyVisible).toBe(false);
});

it("is not visible in scale if the parent layer is not", async () => {
    const { map, sublayers } = await setup({
        maxResolution: 1,
        sublayers: [sublayer("unlimited")]
    });

    map.olMap.getView().setResolution(2);
    expect(sublayers[0]!.visibleInScale).toBe(false);
    expect(sublayers[0]!.effectivelyVisible).toBe(false);
});

it("has no scale limits for unnamed sublayers and unknown names", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { sublayers } = await setup({
        sublayers: [{ title: "Unnamed", sublayers: [sublayer("both")] }, sublayer("does-not-exist")]
    });

    for (const layer of sublayers) {
        expect(layer.minResolution).toBe(0);
        expect(layer.maxResolution).toBe(Infinity);
    }
});

it("has no scale limits if capabilities are not fetched", async () => {
    const { sublayers } = await setup({
        fetchCapabilities: false,
        sublayers: [sublayer("both")]
    });
    expect(sublayers[0]!.minResolution).toBe(0);
    expect(sublayers[0]!.maxResolution).toBe(Infinity);
});

it("uses the meters per unit of the map projection and follows projection changes", async () => {
    const { map, sublayers } = await setup({ sublayers: [sublayer("both")] });
    const both = sublayers[0]!;
    expect(both.maxResolution).toBeCloseTo(RES_50000, 10);

    map.olMap.setView(new View({ projection: "EPSG:4326", center: [7, 52], zoom: 10 }));
    const metersPerDegree = (Math.PI * 6378137) / 180;
    await vi.waitFor(() => {
        expect(both.maxResolution).toBeCloseTo(RES_50000 / metersPerDegree, 12);
    });
});

it("is not visible in scale while the map has no resolution", async () => {
    const { sublayers } = await setup({
        sublayers: [sublayer("unlimited")],
        noResolution: true
    });
    expect(sublayers[0]!.visibleInScale).toBe(false);
});

it("is visible in scale and has no limits while not part of a map", async () => {
    const { map, layerFactory } = await setupMap();
    onTestFinished(() => map.destroy());
    const layer = layerFactory.create({
        type: WMSLayer,
        title: "WMS",
        url: "https://example.com/wms",
        sublayers: [sublayer("both")]
    });
    const both = layer.sublayers.getSublayers()[0]!;

    expect(both.minResolution).toBe(0);
    expect(both.maxResolution).toBe(Infinity);
    expect(both.visibleInScale).toBe(true);
    layer.destroy();
});

it("does not change the LAYERS parameter of sublayers outside their range", async () => {
    const { map, layer, sublayers } = await setup({
        sublayers: [sublayer("both"), sublayer("unlimited")]
    });

    map.olMap.getView().setResolution(2 * RES_50000);
    await nextTick();
    expect(sublayers[0]!.visibleInScale).toBe(false);
    expect(layer.olSource!.getParams().LAYERS).toEqual(["both", "unlimited"]);
});

function sublayer(name: string): WMSSublayerConfig {
    return { name, title: name };
}

async function setup(
    options: Partial<WMSLayerConfig> & Pick<SimpleMapOptions, "fetch"> & { noResolution?: boolean }
) {
    const {
        fetch = async () => new Response(CAPABILITIES),
        noResolution = false,
        ...layerOptions
    } = options;
    const { map, layerFactory } = await setupMap({
        fetch,
        layers: []
    });
    onTestFinished(() => map.destroy());
    if (!noResolution) {
        map.olMap.getView().setResolution(1);
    }
    const layer = layerFactory.create({
        type: WMSLayer,
        title: "WMS",
        url: "https://example.com/wms",
        ...layerOptions
    });
    map.layers.addLayer(layer);
    if (layerOptions.fetchCapabilities !== false && !options.fetch) {
        await vi.waitUntil(() => layer.loadState === "loaded");
    }
    const sublayers: WMSSublayer[] = layer.sublayers.getSublayers();
    return { map, layer, sublayers };
}
