import { useEffect, useRef, useState } from "preact/hooks";
import { HexColorInput, HexColorPicker } from "react-colorful";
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
 *
 * **react-colorful is mounted in HEX mode and nowhere else, and nothing but
 * react-colorful writes the colour while it is.** It is a controlled component
 * that also *echoes*: `useColorManipulation` keeps its own `hsva` beside a cache
 * of the last colour it emitted, and an effect pushes `fromHsva(hsva)` back out
 * through `onChange` whenever the two disagree. That is stable only while it is
 * the sole writer - its own round trip is lossy (a hue is rounded to the degree,
 * so rgb(1,2,3) comes back as rgb(0,1,1)), so a colour arriving from anywhere
 * else can land off its fixed point, and it answers with a *different* colour,
 * which arrives again, and never settles.
 *
 * The RGB/HSL variants used to stand in for it per mode, sharing the very state
 * the sliders write. Dragging one for a second put Chrome into an unbroken
 * render loop - the console filled with h: 97, 98, 99, 97, ... and Preact's own
 * "Too many re-renders" guard fired. Nothing of substance is lost by leaving it
 * to HEX: all three variants draw the identical square and hue bar and differ
 * only in the model they translate through, and the sliders below carry the
 * colour on their own tracks.
 */
export function ColorPicker({ value, onChange }: ColorPickerProps) {
    const [mode, setMode] = useState<Mode>("hex");

    /* A local editing copy, not a derivation. Deriving the channels from `value`
     * on every render would round-trip them through 8-bit RGB each frame, which
     * is not a lossless inverse of HSL: a grey has no hue to come back from, so
     * dragging H across a fully desaturated colour snapped the thumb home. */
    const [rgb, setRgb] = useState<RgbColor>(() =>
        new AppColor(value).toRgbObject(),
    );
    const [hsl, setHsl] = useState<HslColor>(() => new AppColor(value).toHsl());

    /* The last hex these channels produced, so the resync below can tell the
     * colour changing under us - the square, the hex field, the caller - from
     * our own edit arriving back. */
    const emitted = useRef(value);

    useEffect(() => {
        if (value === emitted.current) return;

        emitted.current = value;
        setRgb(new AppColor(value).toRgbObject());
        setHsl(new AppColor(value).toHsl());
    }, [value]);

    /* On the way into a mode rather than continuously: the copy the mode is
     * about has to start from the colour as it stands, and from there it is the
     * one being edited. */
    function switchMode(next: Mode) {
        if (next === "rgb") setRgb(new AppColor(value).toRgbObject());
        if (next === "hsl") setHsl(new AppColor(value).toHsl());

        setMode(next);
    }

    function commit(color: AppColor) {
        const hex = color.toHex();

        emitted.current = hex;
        onChange(hex);
    }

    function editRgb(channel: (typeof RGB_CHANNELS)[number], next: number) {
        const updated = { ...rgb, [channel]: next };

        setRgb(updated);
        commit(new AppColor(updated));
    }

    function editHsl(channel: keyof HslColor, next: number) {
        const updated = { ...hsl, [channel]: next };

        setHsl(updated);
        commit(new AppColor(updated));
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

            {mode !== "hex" && (
                /* What the square would have been showing. The sliders carry
                   the colour on their own tracks, but only a channel at a
                   time - this is the one place the whole of it is. */
                <div className={styles.preview} style={{ background: value }} />
            )}

            {mode === "rgb" && (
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
            )}

            {mode === "hsl" && (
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
            )}
        </div>
    );
}

/** A typed channel value, held inside its range - an empty field reads as 0. */
function clampChannel(raw: string, max: number) {
    return Math.min(max, Math.max(0, Number(raw) || 0));
}
