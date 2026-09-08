import { useState } from "preact/hooks";
import { AppFetch } from "@classes";
import { Icon } from "@components";
import { useProfileStore } from "@stores";
import { UserRole, type ProfileInfo } from "@interfaces";
import { useTranslation } from "@hooks";
import { canEditRole } from "../permissions";
// Shares UsernameEditor's row/editor/input/confirm/cancel styling rather than
// duplicating it - the two are the same "label, or a small inline form in its
// place" shape, just a select instead of a text input.
import editorStyles from "../UsernameEditor/index.module.css";

/** Every grantable role - the reserved gap between User and Academy excluded. */
const GRANTABLE_ROLES = [
    UserRole.User,
    UserRole.Academy,
    UserRole.Moderator,
    UserRole.Admin,
];

interface RoleEditorProps {
    profile: ProfileInfo;
    onUpdated: (profile: ProfileInfo) => void;
}

export function RoleEditor({ profile, onUpdated }: RoleEditorProps) {
    const viewer = useProfileStore((state) => state.user);
    const { t } = useTranslation();

    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState<UserRole>(profile.role);
    const [pending, setPending] = useState(false);

    const editable = canEditRole(viewer, profile);
    const unchanged = value === profile.role;
    const canSubmit = !pending && !unchanged;

    /**
     * `null` for User: the read-only header never names an ordinary player's
     * role at all (that's what the surrounding `!== UserRole.User` checks
     * below are for) - only the dropdown, which has to offer every grantable
     * role including that one, needs a label for it.
     */
    const roleLabel: Record<UserRole, string | null> = {
        [UserRole.User]: null,
        [UserRole.RESERVED_1]: null,
        [UserRole.RESERVED_2]: null,
        [UserRole.RESERVED_3]: null,
        [UserRole.Academy]: t("profile.moderation_academy"),
        [UserRole.Moderator]: t("profile.moderator"),
        [UserRole.Admin]: t("profile.administrator"),
    };

    const optionLabel = (role: UserRole) =>
        role === UserRole.User ? t("profile.regular_user") : roleLabel[role];

    const label =
        profile.role !== UserRole.User ? (
            <>
                <div>-</div>
                <div>{roleLabel[profile.role]}</div>
            </>
        ) : null;

    if (!editable) return label;

    if (!editing) {
        return (
            <span className={editorStyles.row}>
                {label}
                <button
                    className={editorStyles.edit}
                    onClick={() => {
                        setValue(profile.role);
                        setEditing(true);
                    }}
                    title={t("profile.change_role")}
                    aria-label={t("profile.change_role")}
                >
                    <Icon icon="pencil" size={13} />
                </button>
            </span>
        );
    }

    const cancel = () => {
        setValue(profile.role);
        setEditing(false);
    };

    const submit = async () => {
        if (!canSubmit) return;

        setPending(true);

        try {
            // AppFetch reports the server's error as a notification, so
            // nothing is rendered inline for it - just stay in edit mode.
            const updated = await AppFetch.patchUserRole(profile.id, value);

            onUpdated(updated);
            setEditing(false);
        } catch {
            /* already surfaced by AppFetch.processError */
        } finally {
            setPending(false);
        }
    };

    return (
        <span className={editorStyles.editor}>
            <span className={editorStyles.inputRow}>
                <select
                    className={editorStyles.input}
                    value={value}
                    disabled={pending}
                    onChange={(event) =>
                        setValue(
                            Number(event.currentTarget.value) as UserRole,
                        )
                    }
                    aria-label={t("profile.change_role")}
                >
                    {GRANTABLE_ROLES.map((role) => (
                        <option key={role} value={role}>
                            {optionLabel(role)}
                        </option>
                    ))}
                </select>
                <button
                    className={editorStyles.confirm}
                    onClick={submit}
                    disabled={!canSubmit}
                    title={t("common.save")}
                    aria-label={t("common.save")}
                >
                    <Icon icon="check" size={15} />
                </button>
                <button
                    className={editorStyles.cancel}
                    onClick={cancel}
                    disabled={pending}
                    title={t("common.cancel")}
                    aria-label={t("common.cancel")}
                >
                    <Icon icon="plus" size={15} />
                </button>
            </span>

            {unchanged && (
                <span className={editorStyles.hint}>
                    {t("profile.thats_the_current_role")}
                </span>
            )}
        </span>
    );
}
