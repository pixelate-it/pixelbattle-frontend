import { useEffect, useRef, useState } from "preact/hooks";
import { AppFetch } from "@classes";
import { Icon } from "@components";
import { useProfileStore } from "@stores";
import { type ProfileInfo } from "@interfaces";
import { useTranslation } from "@hooks";
import { USERNAME_MAX_LENGTH, validateUsername } from "@utils";
import { config } from "@config";
import { canEditProfile } from "../permissions";
import styles from "./index.module.css";

interface UsernameEditorProps {
    profile: ProfileInfo;
    onUpdated: (profile: ProfileInfo) => void;
    /** Lets the profile header hide the role label while the form is open. */
    onEditingChange?: (editing: boolean) => void;
}

export function UsernameEditor({
    profile,
    onUpdated,
    onEditingChange,
}: UsernameEditorProps) {
    const viewer = useProfileStore((state) => state.user);
    const { t } = useTranslation();

    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(profile.username);
    const [pending, setPending] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const isSelf = viewer?.id === profile.id;
    const editable = canEditProfile(viewer, profile);

    const trimmed = value.trim();
    const unchanged = trimmed === profile.username;
    const invalidReason = validateUsername(trimmed);
    const canSubmit = !pending && !unchanged && !invalidReason;

    const setMode = (next: boolean) => {
        setEditing(next);
        onEditingChange?.(next);
    };

    useEffect(() => {
        if (editing) inputRef.current?.select();
    }, [editing]);

    const name = (
        <span
            className={styles.username}
            style={{ "--color": config.roleColors[profile.role] }}
        >
            {profile.username}
        </span>
    );

    if (!editable) return name;

    if (!editing) {
        return (
            <span className={styles.row}>
                {name}
                <button
                    className={styles.edit}
                    onClick={() => {
                        setValue(profile.username);
                        setMode(true);
                    }}
                    title={
                        isSelf
                            ? t("profile.change_username")
                            : t("profile.change_this_players_username")
                    }
                    aria-label={t("profile.change_username")}
                >
                    <Icon icon="pencil" size={13} />
                </button>
            </span>
        );
    }

    const cancel = () => {
        setValue(profile.username);
        setMode(false);
    };

    const submit = async () => {
        if (!canSubmit) return;

        setPending(true);

        try {
            // AppFetch reports the server's error as a notification (e.g. a
            // taken username), so nothing is rendered inline for it - just
            // stay in edit mode so the typed value isn't lost.
            const updated = isSelf
                ? await AppFetch.patchProfile({ username: trimmed })
                : await AppFetch.patchUser(profile.id, { username: trimmed });

            onUpdated(updated);

            // Keep the header's avatar button in step when renaming yourself.
            if (isSelf) useProfileStore.setState({ user: updated });

            setMode(false);
        } catch {
            /* already surfaced by AppFetch.processError */
        } finally {
            setPending(false);
        }
    };

    return (
        <span className={styles.editor}>
            <span className={styles.inputRow}>
                <input
                    ref={inputRef}
                    className={styles.input}
                    value={value}
                    disabled={pending}
                    maxLength={USERNAME_MAX_LENGTH}
                    // Sized to the content rather than stretching: this sits
                    // inline in the profile header, and a full-width field
                    // pushed the role label onto its own line.
                    size={Math.max(trimmed.length + 1, 12)}
                    onInput={(event) => setValue(event.currentTarget.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") submit();
                        if (event.key === "Escape") cancel();
                    }}
                    aria-label={t("profile.new_username")}
                    aria-invalid={!!invalidReason}
                />
                <button
                    className={styles.confirm}
                    onClick={submit}
                    disabled={!canSubmit}
                    title={t("common.save")}
                    aria-label={t("common.save")}
                >
                    <Icon icon="check" size={15} />
                </button>
                <button
                    className={styles.cancel}
                    onClick={cancel}
                    disabled={pending}
                    title={t("common.cancel")}
                    aria-label={t("common.cancel")}
                >
                    <Icon icon="plus" size={15} />
                </button>
            </span>

            {/* Only rendered when there's something to say - an always-present
                empty line would add a gap under the header for no reason. */}
            {(invalidReason || unchanged) && (
                <span className={styles.hint} data-error={!!invalidReason}>
                    {invalidReason
                        ? t(invalidReason)
                        : t("profile.thats_the_current_username")}
                </span>
            )}
        </span>
    );
}
