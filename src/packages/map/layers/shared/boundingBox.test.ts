// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { get as getProjection } from "ol/proj";
import { expect, it } from "vitest";
import { registerProjections } from "../../utils/projections";
import { transformBoundingBox } from "./boundingBox";

registerProjections({
    "EPSG:25832":
        "+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs",
    "EPSG:31467":
        "+proj=tmerc +lat_0=0 +lon_0=9 +k=1 +x_0=3500000 +y_0=0 +ellps=bessel " +
        "+towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs +type=crs"
});

const NRW = [5.72, 50.15, 9.53, 52.6];

it.each([
    ["EPSG:25832", [265687, 5555310, 537865, 5832828]],
    ["EPSG:31467", [3265667, 5557093, 3537955, 5834721]]
])("transforms a regional geographic box into %s", (target, expected) => {
    expect(transform(NRW, "EPSG:4326", target)?.map(Math.round)).toEqual(expected);
});

it.each(["EPSG:3857", "EPSG:25832", "EPSG:31467"])("accepts a point box in %s", (target) => {
    expect(transform([7.6, 51.96, 7.6, 51.96], "EPSG:4326", target)).toBeDefined();
});

it.each(["EPSG:3857", "EPSG:25832", "EPSG:31467"])(
    "accepts a box of a few meters in %s",
    (target) => {
        expect(transform([7.6, 51.96, 7.60001, 51.96001], "EPSG:4326", target)).toBeDefined();
    }
);

it.each([1, 3, 10])("accepts a projected box of %s m in another projection", (size) => {
    const [x, y] = [400000, 5700000];
    expect(transform([x, y, x + size, y + size], "EPSG:25832", "EPSG:31467")).toBeDefined();
});

it.each(["EPSG:25832", "EPSG:31467"])("rejects a world-wide box in %s", (target) => {
    expect(transform([-180, -90, 180, 90], "EPSG:4326", target)).toBeUndefined();
});

it("returns a copy of the box for an equivalent projection", () => {
    const extent = [1, 2, 3, 4];
    const result = transform(extent, "EPSG:3857", "EPSG:3857");
    expect(result).toEqual(extent);
    expect(result).not.toBe(extent);
});

function transform(extent: number[], source: string, target: string) {
    return transformBoundingBox(extent, source, getProjection(target)!);
}
