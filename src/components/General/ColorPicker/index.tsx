import { useState } from "preact/hooks";
import {
    HexColorInput,
    HexColorPicker,
    RgbColorPicker,
    HslColorPicker,
} from "react-colorful";
import type { RgbColor, HslColor } from "react-colorful";
import { AppColor } from "@classes";
import styles from "./index.module.css";
import "./index.css";

const MODES = ["hex", "rgb", "hsl"] as const;
type Mode = (typeof MODES)[number];

interface ColorPickerProps {
    /** Current colour as a "#rrggbb" string. */
    value: string;
    onChange: (hex: string) => void;
}

/**
 * The HEX/RGB/HSL picker body, without any popup or confirm buttons.
 *
 * Extracted from the palette's "add colour" popup so the tag colour picker is
 * the same control rather than a second, worse one - the browser's native
 * `<input type="color">` opens an OS dialog that matches nothing else here.
 * The popup shell stays with each caller, because the palette's is a
 * carefully positioned mobile bottom sheet and the tag form's is inline.
 */
export function ColorPicker({ value, onChange }: ColorPickerProps) {
    /* RGB/HSL keep their own local state (rather than being derived from
     * `value` on every render) so a continuous drag inside one picker gets
     * back exactly the object it just emitted. Deriving from the hex string
     * instead would round-trip every frame through 8-bit RGB, which isn't a
     * lossless inverse of HSL and makes the slider visibly snap/jitter.
     * They're only resynced when the mode switches, so the other formats stay
     * consistent with whatever was last edited. */
    const [rgb, setRgb] = useState<RgbColor>(() =>
        new AppColor(value).toRgbObject(),
    );
    const [hsl, setHsl] = useState<HslColor>(() => new AppColor(value).toHsl());
    const [mode, setMode] = useState<Mode>("hex");

    function switchMode(next: Mode) {
        if (next === "rgb") setRgb(new AppColor(value).toRgbObject());
        if (next === "hsl") setHsl(new AppColor(value).toHsl());
        setMode(next);
    }

    return (
        <div className="color-picker-body">
            <div className={styles.modes}>
                {MODES.map((m) => (
                    <button
                        key={m}
                        type="button"
                        className={`${styles.mode} ${
                            mode === m ? styles.modeActive : ""
                        }`}
                        onClick={() => switchMode(m)}
                    >
                        {m.toUpperCase()}
                    </button>
                ))}
            </div>

            {mode === "hex" && (
                <>
                    <HexColorPicker color={value} onChange={onChange} />
                    <HexColorInput color={value} onChange={onChange} prefixed />
                </>
            )}

            {mode === "rgb" && (
                <>
                    <RgbColorPicker
                        color={rgb}
                        onChange={(next) => {
                            setRgb(next);
                            onChange(new AppColor(next).toHex());
                        }}
                    />
                    <div className={styles.channels}>
                        {(["r", "g", "b"] as const).map((channel) => (
                            <label key={channel} className={styles.channel}>
                                <span>{channel.toUpperCase()}</span>
                                <input
                                    type="number"
                                    min={0}
                                    max={255}
                                    value={rgb[channel]}
                                    onInput={(e) => {
                                        const value = Math.min(
                                            255,
                                            Math.max(
                                                0,
                                                Number(e.currentTarget.value) ||
                                                    0,
                                            ),
                                        );
                                        const next = {
                                            ...rgb,
                                            [channel]: value,
                                        };
                                        setRgb(next);
                                        onChange(new AppColor(next).toHex());
                                    }}
                                />
                            </label>
                        ))}
                    </div>
                </>
            )}

            {mode === "hsl" && (
                <>
                    <HslColorPicker
                        color={hsl}
                        onChange={(next) => {
                            setHsl(next);
                            onChange(new AppColor(next).toHex());
                        }}
                    />
                    <div className={styles.channels}>
                        {(
                            [
                                ["h", 360],
                                ["s", 100],
                                ["l", 100],
                            ] as const
                        ).map(([channel, max]) => (
                            <label key={channel} className={styles.channel}>
                                <span>{channel.toUpperCase()}</span>
                                <input
                                    type="number"
                                    min={0}
                                    max={max}
                                    value={hsl[channel]}
                                    onInput={(e) => {
                                        const value = Math.min(
                                            max,
                                            Math.max(
                                                0,
                                                Number(e.currentTarget.value) ||
                                                    0,
                                            ),
                                        );
                                        const next = {
                                            ...hsl,
                                            [channel]: value,
                                        };
                                        setHsl(next);
                                        onChange(new AppColor(next).toHex());
                                    }}
                                />
                            </label>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
