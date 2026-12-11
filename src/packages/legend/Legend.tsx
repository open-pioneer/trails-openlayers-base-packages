// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { Box, List } from "@chakra-ui/react";
import { AnyLayer, MapModel, MapModelProps, useMapModelValue } from "@open-pioneer/map";
import { CommonComponentProps, useCommonComponentProps } from "@open-pioneer/react-utils";
import { useReactiveSnapshot } from "@open-pioneer/reactivity";
import { ComponentType, FC, ReactNode } from "react";
import { getLegendEntries, LegendEntryItem } from "./LegendEntries";

/**
 * Properties of a legend item React component.
 */
export interface LegendItemComponentProps {
    /**
     * Related layer of the legend.
     */
    layer: AnyLayer;
}

/**
 * Legend configuration stored in a layer's `legend` attribute.
 *
 * To show a legend for the layer, provide an imageUrl to an image to show
 * or provide a React component that will be rendered as a legend.
 *
 * LegendItemAttributes should be registered with a layer as the `"legend"` attribute.
 */
export interface LegendItemAttributes {
    /**
     * (Optional) URL to an image that will be shown as a legend for the layer.
     */
    imageUrl?: string;

    /**
     * (Optional) React component that will be shown as customized legend for the layer.
     */
    Component?: ComponentType<LegendItemComponentProps>;

    /**
     * (Optional) Additional property to control the display of the layer in the legend.
     */
    listMode?: ListMode;
}

/**
 * These are special properties for the Legend.
 */
export interface LegendProps extends CommonComponentProps, MapModelProps {
    /**
     * Specifies whether legend for active base layer is shown in the legend UI.
     * Defaults to `false`.
     */
    showBaseLayers?: boolean;
}

/**
 * ListMode determines if a layer item is displayed in the Legend for the layer.
 * The option `"hide-children"` provides a shortcut to hide all child layers (e.g. sublayers of group) of the layer in the Legend.
 * It has the same effect as manually setting the `listMode` to `"hide"` on all child layers.
 *
 * ListMode has precedence over the layer's `internal` attribute but specifically configures the layer's display in the legend.
 *
 * By default, the list mode becomes `"hide-children"` if a layer has an associated legend.
 */
export type ListMode = "show" | "hide" | "hide-children";

/**
 * The `Legend` component can be used to display the legend of layers that are visible in the map.
 */
export const Legend: FC<LegendProps> = (props) => {
    const { showBaseLayers = false } = props;
    const { containerProps } = useCommonComponentProps("legend", props);
    const map = useMapModelValue(props);

    return (
        <Box {...containerProps}>
            <LegendList map={map} showBaseLayers={showBaseLayers} />
        </Box>
    );
};

function LegendList(props: { map: MapModel; showBaseLayers: boolean }): ReactNode {
    const { map, showBaseLayers } = props;
    const entries = useReactiveSnapshot(() => {
        const layers = map.layers.getLayers({
            sortByDisplayOrder: true,
            includeInternalLayers: true // internal status is handled by the list mode
        });
        layers.reverse(); // render topmost layer first
        return layers.flatMap((layer) =>
            getLegendEntries(layer, {
                showBaseLayers,
                showRootTitle: true,
                includeHiddenLayers: false
            })
        );
    }, [map, showBaseLayers]);

    return (
        <List.Root
            // Note: not using UnorderedList because it adds default margins
            as="ul"
            className="legend-layer-list"
            listStyleType="none"
            gap={2}
        >
            {entries.map((entry) => (
                <LegendEntryItem key={entry.layer.id} entry={entry} />
            ))}
        </List.Root>
    );
}
