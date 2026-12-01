// SPDX-FileCopyrightText: 2023-2025 Open Pioneer project (https://github.com/open-pioneer)
// SPDX-License-Identifier: Apache-2.0

import { defineBuildConfig } from "@open-pioneer/build-support";

export default defineBuildConfig({
    entryPoints: ["index"],
    i18n: ["en", "de"],
    services: {
        EditingServiceImpl: {
            provides: "editing.EditingService",
            references: {
                mapRegistry: "map.MapRegistry",
                layerFactory: "map.LayerFactory",
                httpService: "http.HttpService"
            }
        }
    },
    properties: {
        /**
         * See "Providing helpers for package properties" in the Open Pioneer Trails documentation:
         * https://open-pioneer.dev/trails-docs/reference/Services/#providing-helpers-for-package-properties
         */
        polygonStyle: {
            "fill-color": "rgba(255,255,255,0.4)",
            "stroke-color": "red",
            "stroke-width": 1.25,
            // circle props used for mouse position circle while editing
            "circle-radius": 3,
            "circle-fill-color": "red",
            "circle-stroke-width": 1.25,
            "circle-stroke-color": "red"
        },
        vertexStyle: {
            // circle props used for vertices
            "circle-radius": 3,
            "circle-fill-color": "red",
            "circle-stroke-width": 1.25,
            "circle-stroke-color": "red"
        }
    },
    publishConfig: {
        strict: true
    }
});
