import { Container, Filter, GlProgram } from "pixi.js";

import fragment from "./index.gl.frag";
import { useSnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";

const vertex = `
attribute vec2 aPosition;
varying vec2 vTextureCoord;

uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition;
}
`;

export class SnapshotFilter extends Filter {
    constructor(targetContainer: Container) {
        console.log(fragment);
        const glProgram = new GlProgram({
            vertex,
            fragment
        });

        super({
            glProgram,
            resources: {
                holeUniforms: {
                    uHolePos: { value: [0, 0], type: "vec2<f32>" },
                    uHoleSize: { value: [0, 0], type: "vec2<f32>" }
                }
            }
        });
    }

    public updateUniforms(targetContainer: Container, viewport: Viewport) {
        const state = useSnapshotStore.getState();

        const size = state.size;
        const position = state.position;

        const screenPosition = viewport.toScreen(
            targetContainer.x - position.x,
            targetContainer.y - position.y
        );

        const screenSize = [
            viewport.scale.x * (targetContainer.width - size.x),
            viewport.scale.y * (targetContainer.height - size.y)
        ];

        const uniforms = this.resources.holeUniforms;
        uniforms.uHolePos = [screenPosition.x, screenPosition.y];
        uniforms.uHoleSize = screenSize;
    }
}
