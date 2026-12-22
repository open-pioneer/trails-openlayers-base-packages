// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { WMSLayer } from "@open-pioneer/map";
import { setupMap } from "@open-pioneer/map-test-utils";
import { expect, it, onTestFinished, vi } from "vitest";
import { getLayerIssues } from "./LayerIssue";

const CAPABILITIES = `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms">
    <Capability>
        <Layer>
            <Name>detail</Name>
            <Title>Detail</Title>
            <MaxScaleDenominator>50000</MaxScaleDenominator>
        </Layer>
    </Capability>
</WMS_Capabilities>`;

it("reports a sublayer outside its own scale range", async () => {
    const { map, layerFactory } = await setupMap({
        fetch: async () => new Response(CAPABILITIES),
        layers: []
    });
    onTestFinished(() => map.destroy());
    const layer = layerFactory.create({
        type: WMSLayer,
        title: "WMS",
        url: "https://example.com/wms",
        sublayers: [{ name: "detail", title: "Detail" }]
    });
    map.layers.addLayer(layer);
    await vi.waitFor(() => expect(layer.loadState).toBe("loaded"));
    const sublayer = layer.sublayers.getSublayers()[0]!;

    map.olMap.getView().setResolution(1);
    expect(getLayerIssues(sublayer)).toEqual([]);

    map.olMap.getView().setResolution(100);
    expect(getLayerIssues(sublayer)).toEqual([{ severity: "info", kind: "not-visible-in-scale" }]);
    expect(getLayerIssues(layer)).toEqual([]);
});
