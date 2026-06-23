import { Container, Filter, GlProgram, GpuProgram, Point } from "pixi.js";

import fragment from "./shaders/fragment.glsl";
import vertex from "./shaders/vertex.glsl";
import { useSnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";

export class SnapshotFilter extends Filter {
    constructor() {
        const glProgram = new GlProgram({
            fragment,
            vertex
        });

        super({
            glProgram,
            resources: {
                uniforms: {
                    uHolePos: { value: [0, 0], type: "vec2<f32>" },
                    uHoleSize: { value: [0.5, 0.5], type: "vec2<f32>" },
                    uResolution: {
                        value: [window.innerHeight, window.innerHeight],
                        type: "vec2<f32>"
                    }
                }
            }
        });
    }

    toGl = (position: number, size: number) => (position / size) * 2 - 1;

    updateUniforms = (viewport: Viewport) => {
        const state = useSnapshotStore.getState();

        const size = state.size;
        const position = state.position;

        if (
            position.x === 0 &&
            position.y === 0 &&
            size.x === 0 &&
            size.y === 0
        )
            return;

        const glPoint = viewport.toGlobal(position);

        const uniforms = this.resources.uniforms.uniforms;
        uniforms.uHolePos = [glPoint.x, glPoint.y];
        uniforms.uHoleSize = [
            size.x * viewport.scale.x,
            size.y * viewport.scale.y
        ];

        this.resources.uniforms.uniforms.uResolution[0] = viewport.screenWidth;
        this.resources.uniforms.uniforms.uResolution[1] = viewport.screenHeight;

        console.log(this.resources.uniforms);
    };
}
