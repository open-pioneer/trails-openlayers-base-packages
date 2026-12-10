// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { Text } from "@chakra-ui/react";
import { AnyLayer, GroupLayer, Layer, SimpleLayer } from "@open-pioneer/map";
import { createTestLayer, createTestOlLayer } from "@open-pioneer/map-test-utils";
import { PackageContextProvider } from "@open-pioneer/test-utils/react";
import { act, render, screen } from "@testing-library/react";
import { ReactNode } from "react";
import { disableReactActWarnings } from "test-utils";
import { beforeEach, expect, it } from "vitest";
import { hasLayerLegend, LayerLegend } from "./LayerLegend";
import { LegendItemAttributes, LegendItemComponentProps } from "./Legend";

const IMAGE_URL = "https://fake.image.url/legend.png";

beforeEach(() => {
    disableReactActWarnings();
});

it("shows the legend image of the layer without its title", async () => {
    const layer = createLayer("roads", { legend: { imageUrl: IMAGE_URL } });

    renderLegend(layer);

    const image = await screen.findByRole("img");
    expect(image.getAttribute("src")).toBe(IMAGE_URL);
    expect(image.getAttribute("alt")).toBe("altLabel");
    expect(screen.queryByText("roads")).toBeNull();
    expect(hasLayerLegend(layer)).toBe(true);
});

it("renders a custom legend component", async () => {
    const layer = createLayer("roads", { legend: { Component: CustomLegend } });

    renderLegend(layer);

    expect(await screen.findByText("custom legend of roads")).toBeTruthy();
});

it("shows the legends of children under their titles when the layer has no legend", async () => {
    const group = createGroup("group", [
        createLayer("lakes", { legend: { imageUrl: IMAGE_URL } }),
        createLayer("rivers", { legend: { imageUrl: IMAGE_URL } }),
        createLayer("hidden", { legend: { imageUrl: IMAGE_URL } }, false),
        createLayer("unlisted", { legend: { imageUrl: IMAGE_URL, listMode: "hide" } }),
        createLayer("helper", { legend: { imageUrl: IMAGE_URL } }, true, true)
    ]);

    renderLegend(group);

    await screen.findAllByRole("img");
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["hidden", "rivers", "lakes"]);
});

it("hides the legends of children when the layer has a legend of its own", async () => {
    const group = createGroup(
        "group",
        [createLayer("lakes", { legend: { imageUrl: IMAGE_URL } })],
        { legend: { imageUrl: IMAGE_URL } }
    );

    renderLegend(group);

    expect(await screen.findAllByRole("img")).toHaveLength(1);
    expect(screen.queryByText("lakes")).toBeNull();
});

it("shows the legends of children despite a legend of its own if the list mode is `show`", async () => {
    const group = createGroup(
        "group",
        [createLayer("lakes", { legend: { imageUrl: IMAGE_URL } })],
        { legend: { imageUrl: IMAGE_URL, listMode: "show" } }
    );

    renderLegend(group);

    expect(await screen.findByText("lakes")).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(2);
});

it("shows the legend of a base layer", async () => {
    const layer = createTestLayer({
        type: SimpleLayer,
        id: "topo",
        title: "topo",
        isBaseLayer: true,
        olLayer: createTestOlLayer(),
        attributes: { legend: { imageUrl: IMAGE_URL } }
    });

    renderLegend(layer);

    expect(await screen.findByRole("img")).toBeTruthy();
    expect(screen.getByText("basemapLabel")).toBeTruthy();
});

it("shows the legend of a layer that is not visible", async () => {
    const layer = createLayer("roads", { legend: { imageUrl: IMAGE_URL } }, false);

    renderLegend(layer);

    expect(await screen.findByRole("img")).toBeTruthy();
    expect(hasLayerLegend(layer)).toBe(true);
});

it("shows the legends of all children of a hidden group", async () => {
    const group = createGroup("group", [
        createLayer("lakes", { legend: { imageUrl: IMAGE_URL } }),
        createLayer("rivers", { legend: { imageUrl: IMAGE_URL } }, false)
    ]);
    group.setVisible(false);

    renderLegend(group);

    await screen.findAllByRole("img");
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["rivers", "lakes"]);
});

it("renders nothing for a layer without a legend", () => {
    const layer = createLayer("roads");

    const { container } = renderLegend(layer);

    expect(container.querySelector(".layer-legend")).toBeNull();
    expect(hasLayerLegend(layer)).toBe(false);
});

it("reacts to changes in layer legend attributes", async () => {
    const layer = createLayer("roads", { legend: { imageUrl: IMAGE_URL } });
    renderLegend(layer);
    await screen.findByRole("img");

    act(() => {
        layer.updateAttributes({ legend: { imageUrl: "https://fake.image.url/new.png" } });
    });

    await expect
        .poll(() => screen.getByRole("img").getAttribute("src"))
        .toBe("https://fake.image.url/new.png");
});

function CustomLegend({ layer }: LegendItemComponentProps) {
    return <Text>custom legend of {layer.title}</Text>;
}

function renderLegend(layer: AnyLayer) {
    return render(<LayerLegend layer={layer} />, {
        wrapper: ({ children }: { children: ReactNode }) => (
            <PackageContextProvider>{children}</PackageContextProvider>
        )
    });
}

function createLayer(
    id: string,
    attributes: { legend?: LegendItemAttributes } = {},
    visible = true,
    internal = false
): SimpleLayer {
    return createTestLayer({
        type: SimpleLayer,
        id,
        title: id,
        visible,
        internal,
        attributes,
        olLayer: createTestOlLayer()
    });
}

function createGroup(
    id: string,
    layers: Layer[],
    attributes: { legend?: LegendItemAttributes } = {}
): GroupLayer {
    return createTestLayer({ type: GroupLayer, id, title: id, layers, attributes });
}
