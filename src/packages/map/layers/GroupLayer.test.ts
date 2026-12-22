// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { createTestLayer, createTestOlLayer, setupMap } from "@open-pioneer/map-test-utils";
import { Group } from "ol/layer";
import { expect, it, vi } from "vitest";
import { GroupLayer } from "./GroupLayer";
import { SimpleLayer } from "./SimpleLayer";
import { WMSLayer } from "./WMSLayer";

it("should not have any sublayers", () => {
    const olLayer = createTestOlLayer();
    const grouplayer = createTestLayer({
        type: GroupLayer,
        id: "group",
        title: "group test",
        layers: [
            createTestLayer({
                type: SimpleLayer,
                id: "member",
                title: "group member",
                olLayer: olLayer
            })
        ]
    });
    expect(grouplayer.sublayers).toBeUndefined();
});

it("should create OL group that contains all group members", () => {
    const olLayer1 = createTestOlLayer();
    const olLayer2 = createTestOlLayer();
    const grouplayer = createTestLayer({
        type: GroupLayer,
        id: "group",
        title: "group test",
        layers: [
            createTestLayer({
                type: SimpleLayer,
                id: "member",
                title: "group member",
                olLayer: olLayer1
            }),
            createTestLayer({
                type: GroupLayer,
                id: "subgroup",
                title: "subgroup test",
                layers: [
                    createTestLayer({
                        type: SimpleLayer,
                        id: "subgroupmember",
                        title: "subgroup member",
                        olLayer: olLayer2
                    })
                ]
            })
        ]
    });

    expect(grouplayer.olLayer instanceof Group).toBeTruthy();
    expect(grouplayer.olLayer.getLayers().getArray()).toContain(olLayer1);
    expect(grouplayer.layers.getLayers()[1]?.olLayer instanceof Group).toBeTruthy(); //subgroup
});

it("should set parent of group members to this group layer", () => {
    const olLayer = createTestOlLayer();
    const child = createTestLayer({
        type: SimpleLayer,
        id: "member",
        title: "group member",
        olLayer: olLayer
    });
    expect(child.parent).toBeUndefined();

    const grouplayer = createTestLayer({
        type: GroupLayer,
        id: "group",
        title: "group test",
        layers: [child]
    });
    expect(grouplayer.layers.getLayers()[0]).toBe(child);
    expect(grouplayer.layers).toBe(grouplayer.children); // alias
    expect(child.parent).toBe(grouplayer);

    grouplayer.destroy();
    expect(grouplayer.layers.getLayers().length).toBe(0);
    expect(child.parent).toBeUndefined();
});

it("should return all layers of the group layer collection, including child layers", () => {
    const olLayer1 = createTestOlLayer();
    const olLayer2 = createTestOlLayer();

    const wmsLayer = createTestLayer({
        type: WMSLayer,
        title: "test wms",
        id: "wms",
        sublayers: [
            {
                title: "wms sublayer 1",
                id: "wms_sublayer_1"
            },
            {
                title: "sublayer 2",
                id: "wms_sublayer_2",
                sublayers: [
                    {
                        title: "subsublayer 1",
                        id: "wms_subsublayer_1"
                    }
                ]
            }
        ],
        url: "http://example.com/wms"
    });

    const grouplayer = createTestLayer({
        type: GroupLayer,
        id: "group",
        title: "group test",
        layers: [
            createTestLayer({
                type: SimpleLayer,
                id: "member",
                title: "group member",
                olLayer: olLayer1
            }),
            createTestLayer({
                type: GroupLayer,
                id: "subgroup",
                title: "subgroup test",
                layers: [
                    createTestLayer({
                        type: SimpleLayer,
                        id: "subgroupmember",
                        title: "subgroup member",
                        olLayer: olLayer2
                    })
                ]
            }),
            wmsLayer
        ]
    });

    const layers = grouplayer.layers.getRecursiveLayers({
        filter: (layer) => layer.title !== "group member"
    });
    const layerIds = layers.map((layer) => layer.id);

    expect(layerIds).toContain("subgroup");
    expect(layerIds).toContain("subgroupmember");
    expect(layerIds).toContain("wms");
    expect(layerIds).toContain("wms_sublayer_1");
    expect(layerIds).toContain("wms_sublayer_2");
    expect(layerIds.includes("member")).toBeFalsy(); //excluded by filter function
    expect(layerIds.includes("group")).toBeFalsy(); //group itself is not part of the group layer collection
});

it("should return internal child layers only if explicitly specified", () => {
    const olLayer1 = createTestOlLayer();
    const olLayer2 = createTestOlLayer();

    const groupLayer = createTestLayer({
        type: GroupLayer,
        id: "group",
        title: "group test",
        layers: [
            createTestLayer({
                id: "member",
                title: "group member",
                olLayer: olLayer1
            }),
            createTestLayer({
                id: "internal",
                title: "internal group member",
                olLayer: olLayer2,
                internal: true
            })
        ]
    });

    let childLayers = groupLayer.layers.getLayers();
    expect(childLayers.length).toBe(1);
    childLayers = groupLayer.layers.getLayers({ includeInternalLayers: true });
    expect(childLayers.length).toBe(2);

    childLayers = groupLayer.layers.getItems();
    expect(childLayers.length).toBe(1);
    childLayers = groupLayer.layers.getItems({ includeInternalLayers: true });
    expect(childLayers.length).toBe(2);
});

it("should return internal child layers only if explicitly specified (recursive retrieval)", () => {
    const olLayer1 = createTestOlLayer();
    const olLayer2 = createTestOlLayer();

    const groupLayer = createTestLayer({
        type: GroupLayer,
        id: "group",
        title: "group test",
        layers: [
            createTestLayer({
                id: "member",
                title: "group member",
                olLayer: olLayer1
            }),
            createTestLayer({
                type: GroupLayer,
                id: "internal subgroup",
                title: "subgroup test",
                internal: true,
                layers: [
                    createTestLayer({
                        id: "subgroupmember",
                        title: "subgroup member",
                        olLayer: olLayer2
                    })
                ]
            })
        ]
    });

    let childLayers = groupLayer.layers.getRecursiveLayers();
    expect(childLayers.length).toBe(1);

    childLayers = groupLayer.layers.getRecursiveLayers({ includeInternalLayers: true });
    expect(childLayers.length).toBe(3);
});

it("throws when adding the same child twice", () => {
    const olLayer = createTestOlLayer();
    const child = createTestLayer({
        type: SimpleLayer,
        id: "member",
        title: "group member",
        olLayer: olLayer
    });
    expect(() =>
        createTestLayer({
            type: GroupLayer,
            id: "group",
            title: "group test",
            layers: [child, child]
        })
    ).toThrowErrorMatchingInlineSnapshot(`[Error: Duplicate item added to a unique collection]`);
});

it("unites the bounding boxes of its layers as they finish loading", async () => {
    const first = createWmsLayer([6, 50, 7, 51]);
    const second = createWmsLayer([7, 51, 8, 52]);
    const group = createTestLayer({
        type: GroupLayer,
        title: "group",
        layers: [
            first.layer,
            second.layer,
            createTestLayer({ type: SimpleLayer, title: "simple", olLayer: createTestOlLayer() })
        ]
    });
    await setupMap({ layers: [group], projection: "EPSG:4326" });
    expect(group.boundingBox).toBeUndefined();

    first.respond();
    await vi.waitFor(() => expect(group.boundingBox).toEqual([6, 50, 7, 51]));

    second.respond();
    await vi.waitFor(() => expect(group.boundingBox).toEqual([6, 50, 8, 52]));
});

function createWmsLayer([minx, miny, maxx, maxy]: number[]) {
    const response = Promise.withResolvers<Response>();
    const layer = createTestLayer(
        { type: WMSLayer, title: "wms", url: "https://example.com/wms" },
        { fetch: async () => response.promise }
    );
    const capabilities = `<?xml version="1.0" encoding="UTF-8"?>
        <WMT_MS_Capabilities version="1.1.1">
            <Service><Name>OGC:WMS</Name><Title>wms</Title></Service>
            <Capability>
                <Layer>
                    <Title>root</Title>
                    <LatLonBoundingBox minx="${minx}" miny="${miny}" maxx="${maxx}" maxy="${maxy}"/>
                </Layer>
            </Capability>
        </WMT_MS_Capabilities>`;
    return { layer, respond: () => response.resolve(new Response(capabilities)) };
}
