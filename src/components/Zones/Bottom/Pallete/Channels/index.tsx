import { useEffect, useRef, useState } from "preact/hooks";
import { Range } from "@components";
import { AppColor } from "@classes";
import styles from "./index.module.css";

const MODES = ["rgb", "hsl"] as const;
type Mode = (typeof MODES)[number];

/** Each channel's letter and the top of its range; `0` is the bottom of all six. */
const CHANNELS = {
    rgb: [
        ["r", 255],
        ["g", 255],
        ["b", 255],
    ],
    hsl: [
        ["h", 360],
        ["s", 100],
        ["l", 100],
    ],
} as const satisfies Record<Mode, readonly (readonly [string, number])[]>;

interface ChannelsProps {
    /** The colour the sliders sit on - the palette's current selection. */
    color: AppColor;
    onChange: (color: AppColor) => void;
}

/**
 * Three sliders that move the selected colour, in RGB or HSL.
 *
 * Beside the palette rather than inside the "add colour" popup: the popup makes
 * a *new* swatch, which is the wrong gesture for nudging the colour you are
 * already painting with, and it covers the bar it was opened from. Nothing is
 * added to the palette here - the selection is persisted on its own, and a
 * swatch per slider frame would bury the saved ones within a second.
 */
export function ColorChannels({ color, onChange }: ChannelsProps) {
    const [mode, setMode] = useState<Mode>("rgb");

    /* RGB and HSL keep their own state rather than being derived from `color`
     * on every render, so a drag gets back exactly the numbers it just emitted.
     * Deriving would round-trip each frame through 8-bit RGB, which is not a
     * lossless inverse of HSL: the hue of a grey is undefined and comes back as
     * 0, so dragging H past a fully desaturated colour snapped the thumb home.
     * The other format is resynced when the mode switches - the same trade the
     * HEX/RGB/HSL picker makes. */
    const [rgb, setRgb] = useState(() => color.toRgbObject());
    const [hsl, setHsl] = useState(() => color.toHsl());

    /* The last colour these sliders emitted, so the effect below can tell the
     * store echoing our own edit back from the selection genuinely changing
     * under us - a swatch clicked, the eyedropper used, a keybind. */
    const emitted = useRef(color.toHex());
    const hex = color.toHex();

    useEffect(() => {
        if (hex === emitted.current) return;

        emitted.current = hex;
        setRgb(new AppColor(hex).toRgbObject());
        setHsl(new AppColor(hex).toHsl());
    }, [hex]);

    function switchMode(next: Mode) {
        const current = new AppColor(hex);

        if (next === "rgb") setRgb(current.toRgbObject());
        if (next === "hsl") setHsl(current.toHsl());

        setMode(next);
    }

    function edit(channel: string, value: number) {
        const next =
            mode === "rgb"
                ? { ...rgb, [channel]: value }
                : { ...hsl, [channel]: value };

        if (mode === "rgb") setRgb(next as typeof rgb);
        else setHsl(next as typeof hsl);

        const color = new AppColor(next);
        emitted.current = color.toHex();

        onChange(color);
    }

    return (
        <div class={styles.channels}>
            {/* One button carrying the mode it is in rather than a pair of
                tabs: two modes cycle, and the bar has no room to spend a row on
                the one that is not selected. */}
            <div class={styles.head}>
                <span class={styles.preview} style={{ background: hex }} />
                <button
                    type="button"
                    class={styles.mode}
                    onClick={() =>
                        switchMode(
                            MODES[(MODES.indexOf(mode) + 1) % MODES.length],
                        )
                    }
                >
                    {mode.toUpperCase()}
                </button>
            </div>

            <div class={styles.sliders}>
                {CHANNELS[mode].map(([channel, max]) => (
                    <Range
                        key={channel}
                        inline
                        name={`palette-channel-${channel}`}
                        label={channel.toUpperCase()}
                        min={0}
                        max={max}
                        value={
                            mode === "rgb"
                                ? rgb[channel as keyof typeof rgb]
                                : hsl[channel as keyof typeof hsl]
                        }
                        fill={hex}
                        onChange={(value) => edit(channel, value)}
                    />
                ))}
            </div>
        </div>
    );
}
