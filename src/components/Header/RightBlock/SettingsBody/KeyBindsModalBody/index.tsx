import {
    keyElementToUiName,
    keyElementToUiNameKeys,
    KeyEventType
} from "@utils";
import styles from "./index.module.css";
import { SelectKeyButton } from "../../../../General/SelectKeyButton";
import { Button } from "../../../../General";
import { useKeyboardStore } from "@stores";

export const KeyBindsModalBody = () => {
    const keyboard = useKeyboardStore();
    return (
        <div className={styles.keysList}>
            {keyElementToUiNameKeys.map((value) => {
                const keyBindName =
                    keyElementToUiName[value as any as KeyEventType];

                return (
                    <div className={styles.line}>
                        <h1>{keyBindName}</h1>
                        <SelectKeyButton
                            keyType={
                                KeyEventType[
                                    Number(value)
                                ] as any as KeyEventType
                            }
                        />
                    </div>
                );
            })}
            <Button
                onClick={() => {
                    keyboard.clearBinds();
                }}
                type="danger"
            >
                Очистить
            </Button>
        </div>
    );
};
