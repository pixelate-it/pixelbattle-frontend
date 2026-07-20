import {
    keyElementToUiName,
    keyElementToUiNameKeys,
    KeyEventType
} from "@utils";
import styles from "./index.module.css";
import { Button, SelectKeyButton } from "@components";
import { useKeyboardStore } from "@stores";
import { useTranslation } from "@hooks";

export const KeyBindsModalBody = () => {
    const keyboard = useKeyboardStore();
    const { t } = useTranslation();
    return (
        <div className={styles.keysList}>
            {keyElementToUiNameKeys.map((value) => {
                const keyBindName =
                    keyElementToUiName[value as any as KeyEventType];

                return (
                    <div className={styles.line}>
                        <h1>{t(keyBindName)}</h1>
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
                {t("Очистить")}
            </Button>
        </div>
    );
};
