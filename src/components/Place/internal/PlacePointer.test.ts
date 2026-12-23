import { describe, it, expect, vi } from "vitest";
import { Point } from "pixi.js";
import { useSettingsStore } from "@stores";
import { PlacePointer } from "./PlacePointer";
import { config } from "@config";

describe("cursor animation", () => {
    it("settles exactly, wakes for a shake and stops when hidden", () => {
        useSettingsStore.setState({ cursorMode: "smooth-visible" });
        const cursor = new PlacePointer();
        cursor.hover(new Point(1, 1));
        expect(cursor.advance(1)).toBe(false);
        cursor.hover(new Point(50, 1));
        expect(cursor.advance(1)).toBe(true);
        for (let i = 0; i < 30; i++) cursor.advance(1);
        expect(cursor.x).toBe(50.5);
        expect(cursor.advance(1)).toBe(false);
        const now = vi.spyOn(Date, "now").mockReturnValue(0);
        cursor.startShake();
        expect(cursor.advance(1)).toBe(true);
        now.mockReturnValue(config.time.shake + 1);
        for (let i = 0; i < 30; i++) cursor.advance(1);
        expect(cursor.advance(1)).toBe(false);
        cursor.out();
        expect(cursor.visible).toBe(false);
        cursor.destroy({ children: true });
        now.mockRestore();
    });
});
