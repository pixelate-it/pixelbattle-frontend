import { useEffect } from "preact/hooks";
import {
    keyElementToUiName,
    keyElementToUiNameKeys,
    KeyEventType,
} from "@utils";
import styles from "./index.module.css";
import { Button, SelectKeyButton } from "@components";
import { useKeyboardStore } from "@stores";
import { useTranslation } from "@hooks";

export const KeyBindsModalBody = () => {
    const keyboard = useKeyboardStore();
    const { t } = useTranslation();

    /* "bind-select" swallows the next keypress anywhere on the page and turns
     * it into a binding - which only makes sense while this list is on screen
     * to have asked for it. Closing the panel mid-binding used to leave the
     * mode armed: the next key the player pressed over the canvas was quietly
     * bound to whichever action they had clicked, instead of doing what it was
     * already bound to. */
    useEffect(
        () => () => {
            if (useKeyboardStore.getState().mode === "bind-select")
                useKeyboardStore.setState({ mode: "enabled" });
        },
        [],
    );

    return (
        <div className={styles.keysList}>
            {keyElementToUiNameKeys.map((value) => {
                const keyBindName =
                    keyElementToUiName[value as any as KeyEventType];

                return (
                    <div className={styles.line}>
                        <h1>{t(keyBindName)}</h1>
                        {/* The number itself, not KeyEventType[number] - that
                            is the enum's reverse mapping, i.e. the *name*.
                            Binding through it filed the alias under
                            "PROFILE_PICK" instead of 3, which reads back
                            correctly in this list (wrong key both ways) and
                            matches nothing at all when the key is pressed:
                            keybinds that could be set and never fired. Two
                            `as any` casts were what let it type-check. */}
                        <SelectKeyButton keyType={Number(value)} />
                    </div>
                );
            })}
            <Button
                onClick={() => {
                    keyboard.clearBinds();
                }}
                type="danger"
            >
                {t("hotkeys.clear")}
            </Button>
        </div>
    );
};
