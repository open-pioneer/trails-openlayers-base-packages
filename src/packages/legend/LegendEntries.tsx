// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { Box, Icon, Image, Text } from "@chakra-ui/react";
import { AnyLayer, isLayer } from "@open-pioneer/map";
import { classNames } from "@open-pioneer/react-utils";
import { useReactiveSnapshot } from "@open-pioneer/reactivity";
import { useIntl } from "open-pioneer:react-hooks";
import { ComponentType, ReactNode, useEffect, useMemo, useState } from "react";
import { LuTriangleAlert } from "react-icons/lu";
import type { LegendItemAttributes, LegendItemComponentProps, ListMode } from "./Legend";

/**
 * A layer that gets a legend item, together with the content shown for it.
 */
export interface LegendEntry {
    layer: AnyLayer;
    content: LegendContent;

    /** Whether the layer's title is shown above a legend image. */
    showTitle: boolean;
}

export type LegendContent =
    | { type: "component"; Component: ComponentType<LegendItemComponentProps> }
    | { type: "image"; imageUrl: string };

export interface LegendEntryOptions {
    /** Whether base layers get legend items. */
    showBaseLayers: boolean;

    /** Whether the title of the given layer itself is shown; the titles of its children are always shown. */
    showRootTitle: boolean;

    /** Whether hidden layers get legend items. If `false`, a hidden layer and its children are skipped. */
    includeHiddenLayers: boolean;
}

/**
 * Returns the legend entries of the given layer and its children, topmost layer first.
 *
 * The result is reactive: calling it inside a reactive context tracks every signal it reads.
 */
export function getLegendEntries(layer: AnyLayer, options: LegendEntryOptions): LegendEntry[] {
    const entries: LegendEntry[] = [];
    collectLegendEntries(layer, options.showRootTitle, options, entries);
    return entries;
}

/**
 * Renders the list item of a legend entry.
 */
export function LegendEntryItem(props: { entry: LegendEntry }): ReactNode {
    const intl = useIntl();
    const { layer, content, showTitle } = props.entry;
    return (
        <Box as="li" className={classNames("legend-item", `layer-${slug(layer.id)}`)}>
            {isBaseLayer(layer) ? (
                /* Render additional text, if layer is a configured basemap */
                <Text as="b">{intl.formatMessage({ id: "basemapLabel" })}</Text>
            ) : null}
            {content.type === "component" ? (
                <content.Component layer={layer} />
            ) : (
                <LegendImage layer={layer} imageUrl={content.imageUrl} showTitle={showTitle} />
            )}
        </Box>
    );
}

function collectLegendEntries(
    layer: AnyLayer,
    showTitle: boolean,
    options: LegendEntryOptions,
    entries: LegendEntry[]
): void {
    const attributes = layer.attributes.legend as LegendItemAttributes | undefined;
    const content = getLegendContent(layer, attributes);
    const listMode = getListMode(attributes?.listMode, layer.internal, !!content);
    if (
        (!options.includeHiddenLayers && !layer.visible) ||
        listMode === "hide" ||
        (!options.showBaseLayers && isBaseLayer(layer))
    ) {
        return;
    }

    if (content) {
        entries.push({ layer, content, showTitle });
    }
    if (listMode === "show") {
        const childLayers =
            layer.children?.getItems({
                includeInternalLayers: true // internal status is handled by the list mode
            }) ?? [];
        childLayers.reverse(); // render topmost layer first
        for (const child of childLayers) {
            collectLegendEntries(child, true, options, entries);
        }
    }
}

function getLegendContent(
    layer: AnyLayer,
    attributes: LegendItemAttributes | undefined
): LegendContent | undefined {
    if (attributes?.Component) {
        return { type: "component", Component: attributes.Component };
    }
    const imageUrl = attributes?.imageUrl || layer.legend;
    return imageUrl ? { type: "image", imageUrl } : undefined;
}

function getListMode(
    listModeProp: ListMode | undefined,
    isInternal: boolean,
    hasLegendContent: boolean
): ListMode {
    if (listModeProp) {
        return listModeProp; // Explicit value wins
    }
    if (isInternal) {
        return "hide";
    }
    if (hasLegendContent) {
        return "hide-children";
    }
    return "show";
}

function LegendImage(props: { imageUrl: string; layer: AnyLayer; showTitle: boolean }) {
    const intl = useIntl();
    const { layer, imageUrl, showTitle } = props;
    const title = useReactiveSnapshot(() => layer.title, [layer]);
    const [isError, setIsError] = useState(false);
    useEffect(() => {
        setIsError(false);
    }, [imageUrl]);

    const content = useMemo(() => {
        if (isError) {
            return (
                <Box>
                    <Text>
                        <Icon me={2}>
                            <LuTriangleAlert />
                        </Icon>
                        {intl.formatMessage({ id: "fallbackLabel" })}
                    </Text>
                </Box>
            );
        }

        return (
            <Image
                maxW="none"
                maxH="none"
                src={imageUrl}
                alt={intl.formatMessage({ id: "altLabel" }, { layerName: title })}
                className={"legend-item__image"}
                onError={() => setIsError(true)}
            />
        );
    }, [intl, title, imageUrl, isError]);

    return (
        <Box>
            {showTitle && <Text>{title}</Text>}
            {content}
        </Box>
    );
}

function isBaseLayer(layer: AnyLayer) {
    return isLayer(layer) && layer.isBaseLayer;
}

function slug(id: string) {
    return id
        .toLowerCase()
        .replace(/[^a-z0-9 -]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-");
}
