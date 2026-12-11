// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { Box, Text } from "@chakra-ui/react";
import { computed } from "@conterra/reactivity-core";
import { LayerLegend, Legend } from "@open-pioneer/legend";
import { Layer, useMapModelValue } from "@open-pioneer/map";
import { FormattedRichMessage, SectionHeading, TitledSection } from "@open-pioneer/react-utils";
import { useReactiveSnapshot } from "@open-pioneer/reactivity";
import { Toc } from "@open-pioneer/toc";
import { useIntl } from "open-pioneer:react-hooks";
import { useId } from "react";
import { Demo, SharedDemoOptions } from "./Demo";

export function createTocAndLegendDemo({ currentIntl, mapModel }: SharedDemoOptions): Demo {
    return {
        id: "tocLegend",
        title: computed(() => currentIntl.value.formatMessage({ id: "demos.tocLegend.title" })),
        createModel() {
            function setDemoLayerVisible(visible: boolean = true): void {
                const layer1 = mapModel.layers.getLayerById("verwaltungsgebiete") as Layer;
                layer1.setVisible(visible);

                const layer2 = mapModel.layers.getLayerById("krankenhaus") as Layer;
                layer2.setVisible(visible);

                const layer3 = mapModel.layers.getLayerById("ogc_kitas") as Layer;
                layer3.setVisible(visible);
            }
            function resetDemoLayers(): void {
                setDemoLayerVisible(false);
                mapModel?.layers.activateBaseLayer("osm");
            }
            return {
                description: (
                    <FormattedRichMessage intl={currentIntl} id="demos.tocLegend.description" />
                ),
                mainWidget: <TocLegendView />,
                destroy: resetDemoLayers
            };
        }
    };
}

function TocLegendView() {
    const tocTitleId = useId();
    const legendTitleId = useId();
    const layerLegendTitleId = useId();
    const intl = useIntl();
    const map = useMapModelValue();
    const adminAreas = useReactiveSnapshot(
        () => map.layers.getLayerById("verwaltungsgebiete"),
        [map]
    );

    return (
        <>
            <Box role="dialog" aria-labelledby={tocTitleId}>
                <TitledSection
                    title={
                        <SectionHeading id={tocTitleId} size="md" mb={2}>
                            <Text>
                                {intl.formatMessage({
                                    id: "demos.tocLegend.tocTitle"
                                })}
                            </Text>
                        </SectionHeading>
                    }
                >
                    <Toc
                        showTools={true}
                        basemapSwitcherProps={{
                            allowSelectingEmptyBasemap: true
                        }}
                    />
                </TitledSection>
            </Box>
            <Box pt={2} role="dialog" aria-labelledby={legendTitleId}>
                <TitledSection
                    title={
                        <SectionHeading id={legendTitleId} size="md" mb={2}>
                            {intl.formatMessage({
                                id: "demos.tocLegend.legendTitle"
                            })}
                        </SectionHeading>
                    }
                >
                    <Legend showBaseLayers={true} />
                </TitledSection>
            </Box>
            {adminAreas && (
                <Box pt={2} role="dialog" aria-labelledby={layerLegendTitleId}>
                    <TitledSection
                        title={
                            <SectionHeading id={layerLegendTitleId} size="md" mb={2}>
                                {intl.formatMessage(
                                    { id: "demos.tocLegend.layerLegendTitle" },
                                    { layerName: adminAreas.title }
                                )}
                            </SectionHeading>
                        }
                    >
                        <LayerLegend layer={adminAreas} />
                    </TitledSection>
                </Box>
            )}
        </>
    );
}
