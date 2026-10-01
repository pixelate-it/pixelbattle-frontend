import { describe, it, expect, beforeEach } from "vitest";
import { usePaletteStore } from "./palette";
import { AppColor } from "@classes";
import { config } from "@config";

const defaults = config.defaults.colors.palette;

describe("usePaletteStore", () => {
    beforeEach(() => {
        usePaletteStore.getState().reset();
    });

    it("starts with the default palette selected", () => {
        expect(usePaletteStore.getState().isDefaultColors()).toBe(true);
        expect(
            usePaletteStore.getState().selected.equals(defaults.selected)
        ).toBe(true);
    });

    it("recognizes default colors regardless of instance", () => {
        expect(
            usePaletteStore
                .getState()
                .isDefaultColor(new AppColor(defaults.colors[0].toHex()))
        ).toBe(true);
        expect(
            usePaletteStore.getState().isDefaultColor(new AppColor("#123456"))
        ).toBe(false);
    });

    it("addColor appends without changing selection", () => {
        const before = usePaletteStore.getState().selected;
        const color = new AppColor("#123456");

        usePaletteStore.getState().addColor(color);

        expect(usePaletteStore.getState().isDefaultColors()).toBe(false);
        expect(usePaletteStore.getState().selected).toBe(before);
        expect(
            usePaletteStore.getState().colors.some((c) => c.equals(color))
        ).toBe(true);
    });

    it("addAndSelect adds a new color and selects it", () => {
        const color = new AppColor("#123456");

        usePaletteStore.getState().addAndSelect(color);

        expect(usePaletteStore.getState().selected.equals(color)).toBe(true);
        expect(
            usePaletteStore.getState().colors.filter((c) => c.equals(color))
                .length
        ).toBe(1);
    });

    it("addAndSelect does not duplicate a color already in the palette", () => {
        const existing = defaults.colors[0];
        const countBefore = usePaletteStore.getState().colors.length;

        usePaletteStore.getState().addAndSelect(new AppColor(existing.toHex()));

        expect(usePaletteStore.getState().colors.length).toBe(countBefore);
        expect(usePaletteStore.getState().selected.equals(existing)).toBe(true);
    });

    it("removeColor removes the color from the palette", () => {
        const toRemove = defaults.colors[defaults.colors.length - 1];

        usePaletteStore.getState().removeColor(toRemove);

        expect(
            usePaletteStore.getState().colors.some((c) => c.equals(toRemove))
        ).toBe(false);
    });

    it("removeColor leaves the selection alone when another swatch goes", () => {
        const { colors } = usePaletteStore.getState();
        usePaletteStore.getState().setCurrentColor(colors[1]);

        usePaletteStore.getState().removeColor(colors[0]);

        expect(usePaletteStore.getState().selected.equals(colors[1])).toBe(
            true,
        );
    });

    it("removeColor moves the selection off a removed selected swatch", () => {
        const { colors } = usePaletteStore.getState();
        usePaletteStore.getState().setCurrentColor(colors[0]);

        usePaletteStore.getState().removeColor(colors[0]);

        const after = usePaletteStore.getState();
        expect(after.selected.equals(colors[0])).toBe(false);
        expect(after.selected.equals(after.colors.at(-1)!)).toBe(true);
    });

    it("reset restores the default palette", () => {
        usePaletteStore.getState().addAndSelect(new AppColor("#123456"));
        usePaletteStore.getState().reset();

        expect(usePaletteStore.getState().isDefaultColors()).toBe(true);
        expect(
            usePaletteStore.getState().selected.equals(defaults.selected)
        ).toBe(true);
    });
});
