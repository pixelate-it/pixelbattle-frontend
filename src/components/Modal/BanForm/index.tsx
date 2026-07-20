import { useState } from "preact/hooks";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import { Button, TextField } from "@components";
import styles from "./index.module.css";

const PRESETS = [
    { label: "1 день", days: 1 },
    { label: "3 дня", days: 3 },
    { label: "7 дней", days: 7 },
    { label: "14 дней", days: 14 },
    { label: "30 дней", days: 30 },
    { label: "Навсегда", days: null }
];

interface BanFormProps {
    userId: string;
}

export function BanForm({ userId }: BanFormProps) {
    const [reason, setReason] = useState("");
    const [customDays, setCustomDays] = useState("");
    const [selected, setSelected] = useState<number | null>(1);
    const { close } = useModalStore();
    const { t } = useTranslation();

    const handleSubmit = async () => {
        const days = customDays !== "" ? parseInt(customDays) : selected;

        const until =
            days !== null ? Date.now() + days * 86_400_000 : undefined;

        await AppFetch.banUser(userId, reason || null, until);
        close();
    };

    return (
        <div className={styles.wrapper}>
            <div className={styles.block}>
                <div>{t("Причина")}</div>
                <TextField
                    placeholder={t("Не указано")}
                    value={reason}
                    onInput={setReason}
                />
            </div>
            <div className={styles.block}>
                <div>{t("Срок")}</div>
                <div className={styles.presets}>
                    {PRESETS.map(({ label, days }) => (
                        <button
                            key={label}
                            onClick={() => {
                                setSelected(days);
                                setCustomDays("");
                            }}
                            className={styles.preset}
                            style={{
                                borderColor:
                                    selected === days && customDays === ""
                                        ? "var(--danger)"
                                        : "var(--border)",
                                background:
                                    selected === days && customDays === ""
                                        ? "var(--danger)"
                                        : "transparent"
                            }}
                        >
                            {t(label)}
                        </button>
                    ))}
                    <TextField
                        placeholder={t("Свой срок (дни)")}
                        type="number"
                        min={1}
                        value={customDays}
                        onInput={(e) => {
                            setCustomDays(e);
                            setSelected(null);
                        }}
                    />
                </div>
            </div>
            <Button onClick={handleSubmit} type="danger">
                {t("Забанить")}
            </Button>
        </div>
    );
}
