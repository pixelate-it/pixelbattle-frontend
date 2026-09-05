import { useState } from "preact/hooks";
import {
    HexColorInput,
    HexColorPicker,
    RgbColorPicker,
    HslColorPicker,
} from "react-colorful";
import type { RgbColor, HslColor } from "react-colorful";
import { AppColor } from "@classes";
import { Range } from "../Range";
import styles from "./index.module.css";
import "./index.css";

const MODES = ["hex", "rgb", "hsl"] as const;
type Mode = (typeof MODES)[number];

const RGB_CHANNELS = ["r", "g", "b"] as const;
const HSL_CHANNELS = [
    ["h", 360],
    ["s", 100],
    ["l", 100],
] as const;

/**
 * The track a channel's slider is drawn on: the colours that channel would
 * produce across its range, with the other two held where they are.
 *
 * The point of a slider over a number field is that the range is *visible* -
 * on a flat grey bar it is not, and the thumb has to be dragged around to find
 * out what it does, which is the number field again with extra steps.
 *
 * Two stops are exact for R/G/B and for S, all of which interpolate linearly in
 * sRGB at fixed everything-else. L needs its midpoint pinned, since the two
 * halves of it are linear separately and not together.
 */
function rgbTrack(rgb: RgbColor, channel: (typeof RGB_CHANNELS)[number]) {
    const at = (value: number) => {
        const { r, g, b }: RgbColor = { ...rgb, [channel]: value };

        return `rgb(${r}, ${g}, ${b})`;
    };

    return `linear-gradient(90deg, ${at(0)}, ${at(255)})`;
}

function hslTrack({ h, s, l }: HslColor, channel: string) {
    if (channel === "h") {
        // Every 60deg: the hue wheel's corners, which a two-stop gradient would
        // cut straight across and turn into a grey smear.
        const stops = [0, 60, 120, 180, 240, 300, 360].map(
            (hue) => `hsl(${hue}, ${s}%, ${l}%)`,
        );

        return `linear-gradient(90deg, ${stops.join(", ")})`;
    }

    if (channel === "s")
        return `linear-gradient(90deg, hsl(${h}, 0%, ${l}%), hsl(${h}, 100%, ${l}%))`;

    return `linear-gradient(90deg, hsl(${h}, ${s}%, 0%), hsl(${h}, ${s}%, 50%), hsl(${h}, ${s}%, 100%))`;
}

interface ColorPickerProps {
    /** Current color as a "#rrggbb" string. */
    value: string;
    onChange: (hex: string) => void;
}

/**
 * The HEX/RGB/HSL picker body, without any popup or confirm buttons.
 *
 * Extracted from the palette's "add color" popup so the tag color picker is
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

    function editRgb(channel: (typeof RGB_CHANNELS)[number], next: number) {
        const updated = { ...rgb, [channel]: next };

        setRgb(updated);
        onChange(new AppColor(updated).toHex());
    }

    function editHsl(channel: keyof HslColor, next: number) {
        const updated = { ...hsl, [channel]: next };

        setHsl(updated);
        onChange(new AppColor(updated).toHex());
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
                        {RGB_CHANNELS.map((channel) => (
                            <Range
                                key={channel}
                                inline
                                name={`color-rgb-${channel}`}
                                label={channel.toUpperCase()}
                                min={0}
                                max={255}
                                value={rgb[channel]}
                                fill={value}
                                track={rgbTrack(rgb, channel)}
                                onChange={(next) => editRgb(channel, next)}
                            >
                                <input
                                    className="channel-value"
                                    type="number"
                                    min={0}
                                    max={255}
                                    value={rgb[channel]}
                                    aria-label={channel.toUpperCase()}
                                    onInput={(e) =>
                                        editRgb(
                                            channel,
                                            clampChannel(
                                                e.currentTarget.value,
                                                255,
                                            ),
                                        )
                                    }
                                />
                            </Range>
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
                        {HSL_CHANNELS.map(([channel, max]) => (
                            <Range
                                key={channel}
                                inline
                                name={`color-hsl-${channel}`}
                                label={channel.toUpperCase()}
                                min={0}
                                max={max}
                                value={hsl[channel]}
                                fill={value}
                                track={hslTrack(hsl, channel)}
                                onChange={(next) => editHsl(channel, next)}
                            >
                                <input
                                    className="channel-value"
                                    type="number"
                                    min={0}
                                    max={max}
                                    value={hsl[channel]}
                                    aria-label={channel.toUpperCase()}
                                    onInput={(e) =>
                                        editHsl(
                                            channel,
                                            clampChannel(
                                                e.currentTarget.value,
                                                max,
                                            ),
                                        )
                                    }
                                />
                            </Range>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

/** A typed channel value, held inside its range - an empty field reads as 0. */
function clampChannel(raw: string, max: number) {
    return Math.min(max, Math.max(0, Number(raw) || 0));
}
