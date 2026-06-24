import { Filter, GlProgram } from "pixi.js";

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
                    uHoleSize: { value: [0, 0], type: "vec2<f32>" },
                    uResolution: {
                        value: [viewport.screenWidth, viewport.screenHeight],
                        type: "vec2<f32>"
                    }
                }
            }
        });
        this.antialias = "on";
        this.resolution = window.devicePixelRatio;
    }

    updateUniforms = (viewport: Viewport) => {
        const state = useSnapshotStore.getState();

        const size = state.size;
        const position = state.position;

        const uniforms = this.resources.uniforms.uniforms;

        if (state.empty) return;

        let glSize = [size.x * viewport.scale.x, size.y * viewport.scale.y];

        const glPoint = viewport.toGlobal(position);

        uniforms.uHolePos = [glPoint.x, glPoint.y];
        uniforms.uHoleSize = glSize;

        uniforms.uResolution[0] = viewport.screenWidth;
        uniforms.uResolution[1] = viewport.screenHeight;
    };
}
