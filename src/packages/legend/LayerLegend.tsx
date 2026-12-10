// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { List } from "@chakra-ui/react";
import { AnyLayer } from "@open-pioneer/map";
import { CommonComponentProps, useCommonComponentProps } from "@open-pioneer/react-utils";
import { useReactiveSnapshot } from "@open-pioneer/reactivity";
import { FC } from "react";
import { getLegendEntries, LegendEntry, LegendEntryItem } from "./LegendEntries";

/**
 * Properties of the {@link LayerLegend} component.
 */
export interface LayerLegendProps extends CommonComponentProps {
    /**
     * The layer whose legend is shown.
     * The layer can be any layer of the map, including a sublayer or a base layer.
     */
    layer: AnyLayer;
}

/**
 * The `LayerLegend` component displays the legend of a single layer, for example next to the layer's entry in a
 * table of contents.
 *
 * It follows the same rules as the {@link Legend} and reads the same `legend` attribute.
 * The layer's own legend is shown without the layer's title.
 * A layer without a legend of its own shows the legends of its child layers instead, each under its title.
 * Unlike the {@link Legend}, it ignores the visibility of the layer and its children.
 *
 * Nothing is rendered when there is no legend to show.
 * This is the case when neither the layer nor any of its child layers has a legend, or when the `listMode` hides
 * them.
 * Use {@link hasLayerLegend} to find out whether there is something to show.
 */
export const LayerLegend: FC<LayerLegendProps> = (props) => {
    const { layer } = props;
    const { containerProps } = useCommonComponentProps("layer-legend", props);
    const entries = useReactiveSnapshot(() => getLayerLegendEntries(layer), [layer]);

    if (entries.length === 0) {
        return null;
    }
    return (
        <List.Root
            // Note: not using UnorderedList because it adds default margins
            as="ul"
            listStyleType="none"
            gap={2}
            {...containerProps}
        >
            {entries.map((entry) => (
                <LegendEntryItem key={entry.layer.id} entry={entry} />
            ))}
        </List.Root>
    );
};

/**
 * Returns `true` if the {@link LayerLegend} of the given layer renders a legend.
 *
 * The result is reactive: called inside a reactive context, such as `useReactiveSnapshot()` or `computed()`,
 * it is re-evaluated when the layer's legend or its children change.
 */
export function hasLayerLegend(layer: AnyLayer): boolean {
    return getLayerLegendEntries(layer).length > 0;
}

function getLayerLegendEntries(layer: AnyLayer): LegendEntry[] {
    return getLegendEntries(layer, {
        showBaseLayers: true,
        showRootTitle: false,
        includeHiddenLayers: true
    });
}
