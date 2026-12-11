// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import WMTSCapabilities from "ol/format/WMTSCapabilities";
import { expect, it } from "vitest";
import { getWgs84BoundingBox } from "./getWgs84BoundingBox";

const CAPABILITIES = new WMTSCapabilities().read(
    readFileSync(resolve(import.meta.dirname, "./test-data/SimpleWMTSCapasWithLegend.xml"), "utf-8")
);

it("returns the WGS84 bounding box of the layer", () => {
    expect(getWgs84BoundingBox(CAPABILITIES, "wmts_nw_landbedeckung")).toEqual([
        5.72499, 50.1506, 9.53154, 52.602
    ]);
});

it("returns undefined for a layer that is not in the capabilities", () => {
    expect(getWgs84BoundingBox(CAPABILITIES, "unknown-layer")).toBeUndefined();
});

it("returns undefined for a layer without a bounding box", () => {
    const capabilities = { Contents: { Layer: [{ Identifier: "layer" }] } };
    expect(getWgs84BoundingBox(capabilities, "layer")).toBeUndefined();
});

it("returns undefined when the parsed capabilities have no layer list", () => {
    expect(getWgs84BoundingBox({ Contents: { Layer: {} } }, "layer")).toBeUndefined();
});

it.each([
    ["too few coordinates", [1, 2, 3]],
    ["non-numeric coordinate", [1, 2, "3", 4]],
    ["non-finite coordinate", [1, 2, Number.NaN, 4]]
])("returns undefined for a bounding box with %s", (_description, bbox) => {
    const capabilities = {
        Contents: {
            Layer: [{ Identifier: "layer", WGS84BoundingBox: bbox }]
        }
    };

    expect(getWgs84BoundingBox(capabilities, "layer")).toBeUndefined();
});
