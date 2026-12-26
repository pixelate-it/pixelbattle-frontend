import { Camera, type Renderer } from "@pixelate-it/planar";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppImage } from "@classes";
import { AppOverlay } from "@classes/AppOverlay";
import { Point } from "@classes/Point";
import type { GameInfo, TerritoryMap } from "@interfaces";
import {
    useInfoStore,
    useOverlayStore,
    usePickerStore,
    usePlaceStore,
    useSnapshotStore,
    useTerritoriesStore,
    useTimeTravelStore,
} from "@stores";
import { bus } from "@utils/events";
import { indexTerritories } from "@utils/territories";

import { CameraControls } from "./CameraControls";
import { Guides } from "./Guides";
import { Selection, selectionBetween } from "./Selection";
import { Stencils } from "./Stencils";

const bounds = new Point(100, 80);

function scene() {
    const camera = new Camera();
    camera.resize(800, 600);
    camera.set(50, 40, 4);

    return {
        camera,
        layers: [],
        surface: vi.fn(() => ({ destroy: vi.fn() })),
    } as unknown as Renderer;
}

function origin(minX: number, minY: number) {
    useInfoStore.setState({
        info: { canvas: { width: 100, height: 80, minX, minY } } as GameInfo,
    });
}

afterEach(() => {
    history.replaceState(null, "", "/");
    useTimeTravelStore.setState({ active: false, corner: null });
    useOverlayStore.getState().removeAll();
    useSnapshotStore.getState().setStep("disabled");
    usePickerStore.setState(usePickerStore.getInitialState());
    useInfoStore.setState({ info: null });
    usePlaceStore.setState({ image: null });
    useTerritoriesStore.setState(useTerritoriesStore.getInitialState());
});

describe("Planar camera", () => {
    it("round trips negative coordinates, preserves history and honors lock", () => {
        const { camera } = scene();
        const controls = new CameraControls(camera);
        const image = { size: bounds } as AppImage;
        usePlaceStore.setState({ image });
        origin(-20, -40);

        history.replaceState(null, "", "?x=-8&y=-4&zoom=3.5&ts=123");
        controls.restore(bounds.x, bounds.y);

        expect([camera.x, camera.y, camera.zoom]).toEqual([12.5, 36.5, 3.5]);

        controls.wheel(250, 100, 2);
        usePickerStore.getState().toggle("lock");
        expect(controls.advance(16)).toBe(false);
        expect(camera.zoom).toBe(3.5);

        usePickerStore.getState().toggle("lock");
        const anchor = camera.screenToWorld(250, 100);
        controls.wheel(250, 100, 2);

        for (let i = 0; i < 100; i++) {
            if (!controls.advance(16)) break;
        }

        expect(camera.zoom).toBeCloseTo(7);
        expect(camera.screenToWorld(250, 100).x).toBeCloseTo(anchor.x);
        expect(camera.screenToWorld(250, 100).y).toBeCloseTo(anchor.y);

        camera.set(11.5, 41.5, 4.25);
        bus.emit("place:sync_url");

        expect(location.search).toBe("?x=-9&y=1&zoom=4.25&ts=123");
        controls.destroy();
    });
});

describe("snapshot gestures", () => {
    it("rounds both corners, clips in either direction and grows tiny boxes", () => {
        const a = new Point(40.6, 8.3);
        const b = new Point(-12, 87);
        const rect = selectionBetween(a, b, bounds, true);

        expect(rect).toEqual(selectionBetween(b, a, bounds, true));
        expect(rect).toEqual({
            pos: new Point(0, 8),
            size: { width: 41, height: 72 },
        });

        const tap = new Point(99, 79);

        expect(selectionBetween(tap, tap, bounds, true)).toEqual({
            pos: new Point(90, 70),
            size: { width: 10, height: 10 },
        });
        expect(
            selectionBetween(tap, new Point(15, 79), bounds, true).size.height,
        ).toBe(4);
    });

    it("preserves a drag across expansion and rolls back a cancelled resize", () => {
        const tool = new Selection();
        useSnapshotStore.getState().uiToggle();
        expect(tool.begin(new Point(5, 6), 8, bounds)).toBe(true);
        tool.shift(new Point(9, 3));
        tool.move(new Point(40, 30), bounds, true);
        tool.end(false);

        const box = useSnapshotStore.getState().selection;
        expect(box.pos).toEqual(new Point(14, 9));
        expect(box.size).toEqual({ width: 26, height: 21 });

        expect(tool.begin(box.pos, 8, bounds)).toBe(true);
        tool.move(new Point(60, 65), bounds);
        expect(useSnapshotStore.getState().selection.size).toEqual({
            width: 4,
            height: 4,
        });
        tool.end(true);

        expect(useSnapshotStore.getState().selection).toEqual(box);
        expect(tool.begin(new Point(22, 16), 8, bounds)).toBe(true);
        tool.move(new Point(140, 180), bounds, true);
        tool.end(false);
        expect(useSnapshotStore.getState().selection.pos).toEqual(
            new Point(74, 59),
        );
    });
});

it("keeps stencil positions canonical on drop, cancel, and time travel", () => {
    origin(-40, -20);
    const renderer = scene();
    const stencils = new Stencils(renderer);
    const image = { size: new Point(8, 8) } as AppImage;
    const overlay = new AppOverlay(
        image,
        "test",
        new Point(-30, -10),
        new Blob(),
    );

    useOverlayStore.setState({ overlays: [overlay], current: 0 });
    stencils.draw();

    expect(renderer.layers[0]).toMatchObject({ x: 10, y: 10 });
    expect(stencils.hit(new Point(18, 12))).toBe(-1);

    useOverlayStore.getState().pickUp(0);
    stencils.begin(new Point(11, 12));
    origin(-50, -20);

    stencils.move(new Point(26, 19));
    stencils.end(false);
    expect(overlay.position).toEqual(new Point(-25, -3));

    stencils.begin(new Point(26, 19));
    stencils.move(new Point(78, 4));
    stencils.end(true);
    expect(overlay.position).toEqual(new Point(-25, -3));

    useOverlayStore.getState().toggleDraggingMode();
    useTimeTravelStore.setState({ active: true, corner: new Point(-80, -70) });
    stencils.draw();

    expect(renderer.layers[0]).toMatchObject({ x: 55, y: 67 });
    expect(renderer.surface).toHaveBeenCalledTimes(1);

    useOverlayStore.getState().removeAll();
    expect(renderer.layers[0].surface!.destroy).toHaveBeenCalledOnce();
    stencils.destroy();
});

it("clips held sectors and releases the live watch in time travel", () => {
    const renderer = scene();
    const guides = new Guides(renderer);
    const release = vi.fn();
    const watch = vi.fn(() => release);
    const map = {
        sectorSize: 64,
        sectors: [{ x: -1, y: 0, holder: "tag" }],
        tags: [{ id: "tag", color: "#112233" }],
    } as unknown as TerritoryMap;

    origin(-30, 0);
    useTerritoriesStore.setState({
        map,
        visible: true,
        index: indexTerritories(map),
        watch,
    });
    guides.drawSectors(bounds);

    expect(watch).toHaveBeenCalledExactlyOnceWith({ poll: false });
    expect(renderer.layers[0]).toMatchObject({
        x: 0,
        y: 0,
        width: 30,
        height: 64,
        color: 0x112233,
    });

    renderer.layers.length = 0;
    useTimeTravelStore.setState({ active: true });
    guides.drawSectors(bounds);

    expect(renderer.layers).toHaveLength(0);
    guides.destroy();
    expect(release).toHaveBeenCalledOnce();
});
