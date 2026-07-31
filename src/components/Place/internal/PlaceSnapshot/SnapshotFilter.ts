import { Filter, GlProgram, Point, type Size } from "pixi.js";

import fragment from "./shaders/fragment.glsl";
import vertex from "./shaders/vertex.glsl";
import { useSnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";

export class SnapshotFilter extends Filter {
    constructor(_viewport: Viewport) {
        const glProgram = new GlProgram({
            fragment,
            vertex
        });
        super({
            glProgram,
            resources: {
                uniforms: {
                    uHole: { value: [0, 0], type: "vec4<f32>" }
                }
            }
        });
        this.antialias = "on";
        /* Deliberately not set here: `SnapshotShadow` pins it to 1, and this
         * assignment only ever looked like it governed the coordinate space
         * the shader works in. It does not - it sizes the input texture, which
         * the shader never samples. */
    }

    /**
     * @param resolution - The renderer's resolution, i.e. its device pixel
     * ratio. The shader punches its hole by comparing `gl_FragCoord` against
     * `uHole`, and this filter is the only one on the sprite, so Pixi draws it
     * straight onto the screen render target rather than into an intermediate
     * texture of its own - which makes `gl_FragCoord` a *device* pixel while
     * everything the viewport hands out below is a CSS pixel. Leaving the two
     * mixed is invisible on a desktop monitor (the ratio is 1) and pulls the
     * hole down towards the bottom-left corner at a third of its size on a
     * phone. Taken from the renderer rather than `window.devicePixelRatio`
     * because `PlaceApp` fixes the resolution when it initialises and does not
     * revisit it on resize, so the two part company on a window dragged
     * between monitors.
     */
    updateUniforms = (viewport: Viewport, resolution: number) => {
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

        uniforms.uHole = [
            glPoint.x * resolution,
            (viewport.screenHeight - glPoint.y - glSize[1]) * resolution,
            glSize[0] * resolution,
            glSize[1] * resolution
        ];
    };
}
