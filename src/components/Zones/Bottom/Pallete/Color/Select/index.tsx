import { usePaletteStore } from "@stores";
import { AppColor } from "@classes";
import styles from "./index.module.css";

interface ColorSelectProps {
    color: AppColor;
    selected: AppColor;
    /**
     * Where the choice is recorded, defaulting to the player's own palette.
     *
     * A season that restricts its colours hands in its own setter: the choice
     * then lives in a layer over the persisted store rather than in it, so a
     * player's colour is still theirs once the season is over.
     */
    onSelect?: (color: AppColor) => void;
}

export const ColorSelect = ({
    color,
    selected,
    onSelect,
}: ColorSelectProps) => {
    const palette = usePaletteStore();
    const isSelected = color.equals(selected);

    return (
        <input
            type="radio"
            name="palette"
            value={color.toHex()}
            /* The ring is drawn from this class, not from `:checked`.
             *
             * `checked` is still set - it is what makes the group behave as a
             * radio group for the keyboard - but it is DOM state the browser
             * also writes to on its own, so it is not the thing to hang the
             * only visible mark of "this is your colour" on. Picking a colour
             * from the canvas rather than from the bar left two swatches
             * ringed: the one taken, and the one that had been selected before
             * it. Which of the two mechanisms was at fault - a `checked` the
             * diff did not move, or the focus ring left on the swatch last
             * clicked - the class settles both, because exactly one swatch can
             * carry it and the stylesheet no longer draws a ring for anything
             * else. */
            className={`${styles.color} ${isSelected ? styles.selected : ""}`}
            style={{
                backgroundColor: color.toHex(),
            }}
            checked={isSelected}
            onChange={() => (onSelect ?? palette.setCurrentColor)(color)}
        />
    );
};
