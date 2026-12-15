// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Extent } from "ol/extent";
import WMTSCapabilities from "ol/format/WMTSCapabilities";
import { get as getProjection } from "ol/proj";
import WMTS, { optionsFromCapabilities } from "ol/source/WMTS";
import { expect, it } from "vitest";
import { getBoundingBox } from "./getBoundingBox";

const LAYER_ID = "layer-7328";
const MATRIX_SET = "EPSG:3857";
const LAYER_BOUNDING_BOX = [-20037508.342789, -6406581.708337, 20037508.342789, -3653545.667928];
const LAYER_WGS84_BOUNDING_BOX = [-180, -49.454297, 180, -31.16];
const MATRIX_SET_BOUNDING_BOX = [
    -20037508.342789, -20037508.342789, 20037508.342789, 20037508.342789
];

it("prefers the layer's bounding box in the CRS of the source", () => {
    const capabilities = readCapabilities();
    expect(readBoundingBox(capabilities)).toEqual({
        extent: LAYER_BOUNDING_BOX,
        projectionCode: "EPSG:3857"
    });
});

it("falls back to the WGS84 bounding box without a layer bounding box", () => {
    const capabilities = readCapabilities();
    delete getLayer(capabilities).BoundingBox;
    expect(readBoundingBox(capabilities)).toEqual({
        extent: LAYER_WGS84_BOUNDING_BOX,
        projectionCode: "EPSG:4326"
    });
});

it("ignores a layer bounding box in another CRS", () => {
    const capabilities = readCapabilities();
    getLayer(capabilities).BoundingBox[0].crs = "urn:ogc:def:crs:EPSG::4326";
    expect(readBoundingBox(capabilities)).toEqual({
        extent: LAYER_WGS84_BOUNDING_BOX,
        projectionCode: "EPSG:4326"
    });
});

it("falls back to the bounding box of the tile matrix set", () => {
    const capabilities = readCapabilities();
    delete getLayer(capabilities).BoundingBox;
    delete getLayer(capabilities).WGS84BoundingBox;
    expect(readBoundingBox(capabilities)).toEqual({
        extent: MATRIX_SET_BOUNDING_BOX,
        projectionCode: "EPSG:3857"
    });
});

it("returns undefined without any bounding box", () => {
    const capabilities = readCapabilities();
    delete getLayer(capabilities).BoundingBox;
    delete getLayer(capabilities).WGS84BoundingBox;
    delete capabilities.Contents.TileMatrixSet[0].BoundingBox;
    expect(getBoundingBox(capabilities, LAYER_ID, createSource(capabilities))).toBeUndefined();
});

function readBoundingBox(
    capabilities: Record<string, any>
): { extent: Extent; projectionCode: string | undefined } | undefined {
    const boundingBox = getBoundingBox(capabilities, LAYER_ID, createSource(capabilities));
    if (!boundingBox) {
        return undefined;
    }
    return {
        extent: boundingBox.extent,
        projectionCode: getProjection(boundingBox.projection)?.getCode()
    };
}

function readCapabilities(): Record<string, any> {
    return new WMTSCapabilities().read(
        readFileSync(resolve(import.meta.dirname, "./test-data/SimpleWMTSCapas.xml"), "utf-8")
    );
}

function getLayer(capabilities: Record<string, any>): Record<string, any> {
    return capabilities.Contents.Layer.find((layer: any) => layer.Identifier === LAYER_ID);
}

function createSource(capabilities: Record<string, any>): WMTS {
    const options = optionsFromCapabilities(capabilities, {
        layer: LAYER_ID,
        matrixSet: MATRIX_SET
    });
    if (!options) {
        throw new Error("Layer not found in capabilities");
    }
    return new WMTS(options);
}
