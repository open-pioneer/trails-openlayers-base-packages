// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import WMSCapabilities from "ol/format/WMSCapabilities";
import { get as getProjection, transformExtent } from "ol/proj";
import { expect, it } from "vitest";
import { registerProjections } from "../../utils/projections";
import { getBoundingBox } from "./getBoundingBox";

registerProjections({
    "EPSG:25832":
        "+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs"
});

const GERMANY = [6, 50, 8, 52];
const WORLD = [-180, -90, 180, 90];

it("transforms the geographic box of a 1.3.0 layer into the map projection", () => {
    const capabilities = capabilities130(layer("roads", geographicBox(GERMANY)));
    expect(round(read(capabilities, "roads"))).toEqual(round(toWebMercator(GERMANY)));
});

it("reads the LatLonBoundingBox of a 1.1.1 layer", () => {
    const capabilities = capabilities111(layer("roads", latLonBox(GERMANY)));
    expect(round(read(capabilities, "roads"))).toEqual(round(toWebMercator(GERMANY)));
});

it("prefers a 1.3.0 BoundingBox in the map CRS over the geographic box", () => {
    const capabilities = capabilities130(
        layer("roads", geographicBox(GERMANY) + boundingBox("CRS", "EPSG:3857", [1, 2, 3, 4]))
    );
    expect(read(capabilities, "roads")).toEqual([1, 2, 3, 4]);
});

it("prefers a 1.1.1 BoundingBox in the map CRS over the LatLonBoundingBox", () => {
    const capabilities = capabilities111(
        layer("roads", latLonBox(GERMANY) + boundingBox("SRS", "EPSG:3857", [1, 2, 3, 4]))
    );
    expect(read(capabilities, "roads")).toEqual([1, 2, 3, 4]);
});

it("swaps the axes of a 1.3.0 BoundingBox in a north-first projection", () => {
    const capabilities = capabilities130(
        layer("roads", boundingBox("CRS", "EPSG:4326", [50, 6, 52, 8]))
    );
    expect(read(capabilities, "roads", "EPSG:4326")).toEqual(GERMANY);
});

it("does not swap the axes of a 1.1.1 BoundingBox", () => {
    const capabilities = capabilities111(layer("roads", boundingBox("SRS", "EPSG:4326", GERMANY)));
    expect(read(capabilities, "roads", "EPSG:4326")).toEqual(GERMANY);
});

it.each([
    ["1.3.0", capabilities130, "CRS", geographicBox],
    ["1.1.1", capabilities111, "SRS", latLonBox]
])(
    "prefers the own geographic box over an inherited BoundingBox in %s",
    (_version, capabilities, crsAttribute, geographic) => {
        const xml = capabilities(
            layer("roads", geographic(GERMANY)),
            boundingBox(crsAttribute, "EPSG:3857", [1, 2, 3, 4])
        );
        expect(round(read(xml, "roads"))).toEqual(round(toWebMercator(GERMANY)));
    }
);

it("uses the box of the closest ancestor if the layer declares none", () => {
    const capabilities = capabilities130(
        layer("group", geographicBox(GERMANY) + layer("roads", "")),
        geographicBox([0, 40, 20, 60])
    );
    expect(round(read(capabilities, "roads"))).toEqual(round(toWebMercator(GERMANY)));
});

it("unites the boxes of the children if neither the layer nor its ancestors declare one", () => {
    const capabilities = capabilities130(
        layer(
            "group",
            layer("west", geographicBox([6, 50, 7, 51])) +
                layer("east", geographicBox([7, 51, 8, 52]))
        )
    );
    expect(round(read(capabilities, "group"))).toEqual(round(toWebMercator(GERMANY)));
    expect(round(read(capabilities, undefined))).toEqual(round(toWebMercator(GERMANY)));
});

it("returns undefined without any box", () => {
    const capabilities = capabilities130(layer("roads", ""));
    expect(read(capabilities, "roads")).toBeUndefined();
});

it("returns undefined for a name that is not in the capabilities", () => {
    const capabilities = capabilities130(layer("roads", ""), geographicBox(GERMANY));
    expect(read(capabilities, "unknown")).toBeUndefined();
});

it("falls back to the next candidate if a box cannot be represented in the map projection", () => {
    const native = [200000, 5200000, 900000, 6100000];
    const capabilities = capabilities130(
        layer("roads", geographicBox(WORLD)),
        boundingBox("CRS", "EPSG:25832", native)
    );
    expect(read(capabilities, "roads", "EPSG:25832")).toEqual(native);
});

function read(xml: string, name: string | undefined, projection = "EPSG:3857") {
    const capabilities = new WMSCapabilities().read(xml) as object;
    return getBoundingBox(capabilities, name, getProjection(projection)!);
}

function round(extent: number[] | undefined) {
    return extent?.map((coordinate) => Math.round(coordinate * 100) / 100);
}

function toWebMercator(extent: number[]): number[] {
    return transformExtent(extent, "EPSG:4326", "EPSG:3857", 8);
}

function layer(name: string, content: string): string {
    return `<Layer><Name>${name}</Name><Title>${name}</Title>${content}</Layer>`;
}

function geographicBox([west, south, east, north]: number[]): string {
    return `<EX_GeographicBoundingBox>
        <westBoundLongitude>${west}</westBoundLongitude>
        <eastBoundLongitude>${east}</eastBoundLongitude>
        <southBoundLatitude>${south}</southBoundLatitude>
        <northBoundLatitude>${north}</northBoundLatitude>
    </EX_GeographicBoundingBox>`;
}

function latLonBox([minx, miny, maxx, maxy]: number[]): string {
    return `<LatLonBoundingBox minx="${minx}" miny="${miny}" maxx="${maxx}" maxy="${maxy}"/>`;
}

function boundingBox(crsAttribute: string, crs: string, [minx, miny, maxx, maxy]: number[]) {
    return `<BoundingBox ${crsAttribute}="${crs}" minx="${minx}" miny="${miny}" maxx="${maxx}" maxy="${maxy}"/>`;
}

function capabilities130(layers: string, rootBoxes = ""): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
        <WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms">
            <Service><Name>WMS</Name><Title>wms</Title></Service>
            <Capability><Layer><Title>root</Title>${rootBoxes}${layers}</Layer></Capability>
        </WMS_Capabilities>`;
}

function capabilities111(layers: string, rootBoxes = ""): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
        <WMT_MS_Capabilities version="1.1.1">
            <Service><Name>OGC:WMS</Name><Title>wms</Title></Service>
            <Capability><Layer><Title>root</Title>${rootBoxes}${layers}</Layer></Capability>
        </WMT_MS_Capabilities>`;
}
