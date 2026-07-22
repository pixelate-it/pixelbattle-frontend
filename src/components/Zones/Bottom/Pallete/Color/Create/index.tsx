import { useState } from "preact/hooks";
import {
    HexColorInput,
    HexColorPicker,
    RgbColorPicker,
    HslColorPicker,
} from "react-colorful";
import type { RgbColor, HslColor } from "react-colorful";
import { Button, Icon } from "@components";
import { usePaletteStore } from "@stores";
import { useTranslation, useIsMobile } from "@hooks";
import { AppColor } from "@classes";
import styles from "./index.module.css";
import "./index.css";

const MODES = ["hex", "rgb", "hsl"] as const;
type Mode = (typeof MODES)[number];

interface ColorCreateProps {
    onToggle?: (open: boolean) => void;
}

export function ColorCreate({ onToggle }: ColorCreateProps) {
    const palette = usePaletteStore();
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const [color, setColor] = useState(palette.selected.toHex());
    // RGB/HSL keep their own local state (rather than being derived from
    // `color` on every render) so a continuous drag inside one picker gets
    // back exactly the object it just emitted. Deriving from the hex string
    // instead would round-trip every frame through 8-bit RGB, which isn't a
    // lossless inverse of HSL and makes the slider visibly snap/jitter.
    // They're only resynced from `color` when the picker opens or the mode
    // switches, so the other formats stay consistent with whatever was last
    // edited.
    const [rgb, setRgb] = useState<RgbColor>(() =>
        new AppColor(color).toRgbObject(),
    );
    const [hsl, setHsl] = useState<HslColor>(() => new AppColor(color).toHsl());
    const [mode, setMode] = useState<Mode>("hex");
    const [open, setOpen] = useState(false);

    function onSelect() {
        toggle();

        palette.addAndSelect(new AppColor(color));
    }

    function toggle() {
        const next = !open;
        setOpen(next);
        onToggle?.(next);
    }

    function openPicker() {
        const hex = palette.selected.toHex();
        setColor(hex);
        setRgb(new AppColor(hex).toRgbObject());
        setHsl(new AppColor(hex).toHsl());
        setMode("hex");

        toggle();
    }

    function switchMode(next: Mode) {
        if (next === "rgb") setRgb(new AppColor(color).toRgbObject());
        if (next === "hsl") setHsl(new AppColor(color).toHsl());
        setMode(next);
    }

    return (
        <div className={styles.wrapper}>
            {open ? (
                <div className="color-picker">
                    <div className={styles.modes}>
                        {MODES.map((m) => (
                            <button
                                key={m}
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
                            <HexColorPicker color={color} onChange={setColor} />
                            <HexColorInput
                                color={color}
                                onChange={setColor}
                                prefixed
                            />
                        </>
                    )}

                    {mode === "rgb" && (
                        <>
                            <RgbColorPicker
                                color={rgb}
                                onChange={(next) => {
                                    setRgb(next);
                                    setColor(new AppColor(next).toHex());
                                }}
                            />
                            <div className={styles.channels}>
                                {(["r", "g", "b"] as const).map((channel) => (
                                    <label
                                        key={channel}
                                        className={styles.channel}
                                    >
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
                                                        Number(
                                                            e.currentTarget
                                                                .value,
                                                        ) || 0,
                                                    ),
                                                );
                                                const next = {
                                                    ...rgb,
                                                    [channel]: value,
                                                };
                                                setRgb(next);
                                                setColor(
                                                    new AppColor(next).toHex(),
                                                );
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
                                    setColor(new AppColor(next).toHex());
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
                                    <label
                                        key={channel}
                                        className={styles.channel}
                                    >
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
                                                        Number(
                                                            e.currentTarget
                                                                .value,
                                                        ) || 0,
                                                    ),
                                                );
                                                const next = {
                                                    ...hsl,
                                                    [channel]: value,
                                                };
                                                setHsl(next);
                                                setColor(
                                                    new AppColor(next).toHex(),
                                                );
                                            }}
                                        />
                                    </label>
                                ))}
                            </div>
                        </>
                    )}

                    <div className={styles.buttons}>
                        <Button onClick={onSelect}>{t("Готово")}</Button>
                        <Button onClick={toggle} type="danger">
                            {t("Отмена")}
                        </Button>
                    </div>
                </div>
            ) : null}

            {/* Hidden rather than just covered while open, but only on
                mobile - the rest of the bar around it collapses there
                (see Palette/index.tsx), so this button's own box no
                longer lines up with wherever the popup's bottom-anchored
                edge ends up, and could peek out past it. On desktop the
                bar stays put and the popup already sits right above the
                button without covering it, so hiding it there was just a
                regression - the button should stay visible. */}
            {!(open && isMobile) && (
                <button
                    onClick={openPicker}
                    className={styles.button}
                    title={t("Добавить цвет")}
                >
                    <Icon icon="plus" />
                    {/* <img
                        width={15}
                        height={15}
                        src="/images/icons/plus.svg"
                        className={styles.icon} /> */}
                </button>
            )}

            {/* <input
                type="color"
                name="create-color"
                className={styles.input}
                value={AppColor.getRandom().toHex()}
                onChange={e => palette.addAndSelect(new AppColor(e.currentTarget.value))}/> */}
        </div>
    );
}
