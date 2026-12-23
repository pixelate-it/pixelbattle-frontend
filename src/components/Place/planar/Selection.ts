import type { Layer, Point as Position } from "@pixelate-it/planar";
import { clamp } from "es-toolkit";

import { Point } from "@classes/Point";
import { config } from "@config";
import { useSnapshotStore, type SnapshotState } from "@stores";

type Box = SnapshotState["selection"];

const TAP_SIZE = 10;
const MIN = config.snapshot.minSize;

function shifted(p: Position, delta: Position) {
    return new Point(p.x + delta.x, p.y + delta.y);
}

function axis(
    start: number,
    length: number,
    delta: number,
    edge: number,
    limit: number,
) {
    if (edge < 0) {
        const end = start + length;
        const left = clamp(start + delta, 0, Math.max(0, end - MIN));

        return [left, end - left];
    }

    if (edge > 0) {
        return [start, Math.min(limit - start, Math.max(MIN, length + delta))];
    }

    return [start, length];
}

export function selectionBetween(
    start: Position,
    end: Position,
    bounds: Position,
    finish: boolean,
): Box {
    const x0 = clamp(Math.round(start.x), 0, bounds.x);
    const y0 = clamp(Math.round(start.y), 0, bounds.y);
    const x1 = clamp(Math.round(end.x), 0, bounds.x);
    const y1 = clamp(Math.round(end.y), 0, bounds.y);

    let width = Math.abs(x0 - x1);
    let height = Math.abs(y0 - y1);
    let x = Math.min(x0, x1);
    let y = Math.min(y0, y1);

    if (finish && width < MIN && height < MIN) {
        width = height = TAP_SIZE;
        x -= TAP_SIZE / 2;
        y -= TAP_SIZE / 2;
    }

    width = Math.min(bounds.x, Math.max(finish ? MIN : 1, width));
    height = Math.min(bounds.y, Math.max(finish ? MIN : 1, height));

    const pos = new Point(
        clamp(x, 0, bounds.x - width),
        clamp(y, 0, bounds.y - height),
    );

    return { pos, size: { width, height } };
}

function grip(p: Position, zoom: number, box: Box) {
    const { width, height } = box.size;
    const x = p.x - box.pos.x;
    const y = p.y - box.pos.y;

    if (x < 0 || y < 0 || x > width || y > height) return;

    const margin = Math.min(
        config.snapshot.grabSize / zoom,
        width / 3,
        height / 3,
    );
    const horizontal = x < margin ? -1 : x > width - margin ? 1 : 0;
    const vertical = y < margin ? -1 : y > height - margin ? 1 : 0;

    return { x: horizontal, y: vertical };
}

interface Gesture {
    first: boolean;
    start: Point;
    original: Box;
    edge: Position;
}

export class Selection {
    private gesture?: Gesture;
    private rectangles: Layer[] = Array.from({ length: 12 }, () => ({}));

    cursor(p: Position, zoom: number) {
        const state = useSnapshotStore.getState();
        if (state.currentStep !== "capturing") return "";

        const edge = this.gesture?.edge ?? grip(p, zoom, state.selection);

        if (!edge) return "";
        if (!edge.x) return edge.y ? "n-resize" : "move";
        if (!edge.y) return "e-resize";

        return edge.x === edge.y ? "nwse-resize" : "nesw-resize";
    }

    begin(p: Position, zoom: number, bounds: Position) {
        const state = useSnapshotStore.getState();
        const first = state.currentStep === "first_capture";

        if (!first && state.currentStep !== "capturing") return false;
        if (first && (p.x < 0 || p.y < 0 || p.x >= bounds.x || p.y >= bounds.y))
            return false;

        const edge = first ? new Point() : grip(p, zoom, state.selection);
        if (!edge) return false;

        const original = first ? state.firstCapturing : state.selection;

        this.gesture = { first, original, edge, start: new Point(p.x, p.y) };

        if (first) this.move(p, bounds);

        return true;
    }

    shift(delta: Position) {
        const state = useSnapshotStore.getState();

        if (state.currentStep === "disabled") return;

        if (this.gesture) {
            const { original, start } = this.gesture;

            this.gesture.original = {
                ...original,
                pos: shifted(original.pos, delta),
            };
            this.gesture.start = shifted(start, delta);
        }

        if (state.currentStep === "first_capture") {
            state.setCapturingPos(shifted(state.firstCapturing.pos, delta));
        } else {
            state.setSelectionPos(shifted(state.selection.pos, delta));
        }
    }

    move(p: Position, bounds: Position, finish = false) {
        if (!this.gesture) return;

        const { first, original, start, edge } = this.gesture;
        const step = useSnapshotStore.getState().currentStep;

        if (step !== (first ? "first_capture" : "capturing")) return;

        if (first) {
            const box = selectionBetween(start, p, bounds, finish);

            if (finish) {
                useSnapshotStore.setState({
                    currentStep: "capturing",
                    selection: box,
                    isEmpty: false,
                });
            } else {
                useSnapshotStore.setState({ firstCapturing: box });
            }

            return;
        }

        const dx = Math.round(p.x - start.x);
        const dy = Math.round(p.y - start.y);
        const { size, pos } = original;

        if (!edge.x && !edge.y) {
            const x = clamp(pos.x + dx, 0, bounds.x - size.width);
            const y = clamp(pos.y + dy, 0, bounds.y - size.height);

            useSnapshotStore.getState().setSelectionPos(new Point(x, y));
            return;
        }

        const [x, width] = axis(pos.x, size.width, dx, edge.x, bounds.x);
        const [y, height] = axis(pos.y, size.height, dy, edge.y, bounds.y);

        useSnapshotStore.setState({
            selection: { pos: new Point(x, y), size: { width, height } },
        });
    }

    end(cancelled: boolean) {
        if (cancelled && this.gesture) {
            const { original, first } = this.gesture;
            useSnapshotStore.setState(
                first ? { firstCapturing: original } : { selection: original },
            );
        }

        this.gesture = undefined;
    }

    draw(layers: Layer[], bounds: Position) {
        const state = useSnapshotStore.getState();
        const first = state.currentStep === "first_capture";

        if (!first && state.currentStep !== "capturing") return false;

        const { pos, size } = first ? state.firstCapturing : state.selection;
        const left = clamp(pos.x, 0, bounds.x);
        const top = clamp(pos.y, 0, bounds.y);
        const right = clamp(pos.x + size.width, left, bounds.x);
        const bottom = clamp(pos.y + size.height, top, bounds.y);

        this.rect(0, 0, 0, bounds.x, top);
        this.rect(1, 0, bottom, bounds.x, bounds.y - bottom);
        this.rect(2, 0, top, left, bottom - top);
        this.rect(3, right, top, bounds.x - right, bottom - top);

        if (!first) {
            const alpha = Math.min(
                1,
                Math.sin(performance.now() * 0.006) / 2 + 0.75,
            );

            this.corner(4, left, top, alpha);
            this.corner(6, right, top, alpha);
            this.corner(8, left, bottom, alpha);
            this.corner(10, right, bottom, alpha);
        }

        for (let i = 0; i < (first ? 4 : 12); i++)
            layers.push(this.rectangles[i]);

        return !first;
    }

    private corner(i: number, x: number, y: number, opacity: number) {
        const size = config.snapshot.cornerSize;
        const border = size * 1.25;

        this.rect(
            i,
            x - border / 2,
            y - border / 2,
            border,
            border,
            0x004c4c,
            opacity,
        );
        this.rect(
            i + 1,
            x - size / 2,
            y - size / 2,
            size,
            size,
            0x66b2b2,
            opacity,
        );
    }

    private rect(
        i: number,
        x: number,
        y: number,
        width: number,
        height: number,
        color = 0,
        opacity = 0.75,
    ) {
        const layer = this.rectangles[i];

        layer.x = x;
        layer.y = y;
        layer.width = width;
        layer.height = height;
        layer.color = color;
        layer.opacity = opacity;
    }
}
