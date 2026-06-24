import { Filter, GlProgram, Point, type Size } from "pixi.js";

import fragment from "./shaders/fragment.glsl";
import vertex from "./shaders/vertex.glsl";
import { useSnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";

export class SnapshotFilter extends Filter {
    constructor(viewport: Viewport) {
        const glProgram = new GlProgram({
            fragment,
            vertex
        });
        super({
            glProgram,
            resources: {
                uniforms: {
                    uHolePos: { value: [0, 0], type: "vec2<f32>" },
                    uHoleSize: { value: [0, 0], type: "vec2<f32>" }
                }
            }
        });
        this.antialias = "on";
        this.resolution = window.devicePixelRatio;
    }

    updateUniforms = (viewport: Viewport) => {
        const state = useSnapshotStore.getState();

        let size: Size;
        let position: Point;

        if (state.currentStep === "first_capture") {
            size = state.firstCapturing.size;
            position = state.firstCapturing.pos;
        } else {
            size = state.selection.size;
            position = state.selection.pos;
        }

        const uniforms = this.resources.uniforms.uniforms;

        let glSize = [
            size.width * viewport.scale.x,
            size.height * viewport.scale.y
        ];

        const glPoint = viewport.toGlobal(position);

        uniforms.uHolePos = [
            glPoint.x,
            viewport.screenHeight - glPoint.y - glSize[1]
        ];
        uniforms.uHoleSize = glSize;
    };
}
