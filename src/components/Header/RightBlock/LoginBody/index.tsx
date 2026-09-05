import { useState, useMemo } from "preact/hooks";
import { Button, Checkbox } from "@components";
import { useTranslation } from "@hooks";
import { config } from "@config";
import styles from "./index.module.css";

interface AgreementState {
    terms: boolean;
    rules: boolean;
}

export function LoginBody() {
    const { t } = useTranslation();
    const [agreement, setAgreement] = useState<AgreementState>({
        terms: false,
        rules: false
    });

    const isAllowed = useMemo(
        () => !Object.values(agreement).includes(false),
        [agreement]
    );

    const updateAgreement = (field: keyof AgreementState, value: boolean) => {
        setAgreement((prev) => ({ ...prev, [field]: value }));
    };

    return (
        <div class={styles.wrapper}>
            {t("auth.before_we_begin")}
            <div class={styles.checkboxes}>
                <Checkbox
                    name="terms"
                    onChange={(val) => updateAgreement("terms", val)}
                >
                    {t("auth.i_agree_to_the")}{" "}
                    <a
                        href={config.media.help[0] + "/legal/privacy"}
                        target="_blank"
                    >
                        {t("auth.privacy_policy")}
                    </a>{" "}
                    {t("auth.and")}{" "}
                    <a
                        href={config.media.help[0] + "/legal/terms"}
                        target="_blank"
                    >
                        {t("auth.terms_of_use")}
                    </a>
                </Checkbox>
                <Checkbox
                    name="rules"
                    onChange={(val) => updateAgreement("rules", val)}
                >
                    {t("auth.i_agree_to_the")}{" "}
                    <a href={config.media.help[0] + "/rules"} target="_blank">
                        {t("auth.pixelbattle_rules")}
                    </a>
                </Checkbox>
            </div>

            <Button href="/login" disabled={!isAllowed}>
                {t("auth.log_in")}
            </Button>
        </div>
    );
}
