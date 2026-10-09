import { Checkbox, TextField } from "@components";
import type { ModeManifest, ModeSchemaField } from "@interfaces";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/** What the picker holds while a season is being drafted. */
export type ModeDraft = Record<string, Record<string, string>>;

interface ModePickerProps {
    manifests: ModeManifest[];
    /** Selected mode ids, in whatever order they were ticked. */
    selected: string[];
    /** Raw field text per mode, so a half-typed number is not thrown away. */
    draft: ModeDraft;
    disabled?: boolean;
    onToggle: (id: string, on: boolean) => void;
    onField: (id: string, field: string, value: string) => void;
}

/** Colors are written as hex, because nobody reads 4926814 as a color. */
const isColorField = (field: ModeSchemaField) =>
    field.maximum === 0xffffff && field.minimum === 0;

const hex = (value: number) =>
    `#${value.toString(16).padStart(6, "0").toUpperCase()}`;

/**
 * Reads one field back into what the API wants.
 *
 * Returns `undefined` for anything blank so the backend falls back to the
 * mode's own default - an admin who left a box alone has not made a choice,
 * and sending 0 for them is a different season from the one they asked for.
 */
export function parseField(
    field: ModeSchemaField,
    raw: string,
): unknown | undefined {
    const value = raw.trim();
    if (!value) return undefined;

    if (field.type === "array") {
        const items = value
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((item) => Number.parseInt(item.replace(/^#/, ""), 16));

        /* Deduplicated: the schema says `uniqueItems`, and a colour typed
         * twice meant nothing more than once but was refused outright. */
        return items.some(Number.isNaN) ? undefined : [...new Set(items)];
    }

    if (isColorField(field)) {
        const parsed = Number.parseInt(value.replace(/^#/, ""), 16);
        return Number.isNaN(parsed) ? undefined : parsed;
    }

    const parsed = Number(value);
    return Number.isNaN(parsed) ? undefined : parsed;
}

/** Turns the picker's raw text into the `modes` array `POST /game` takes. */
export function buildModes(
    manifests: ModeManifest[],
    selected: string[],
    draft: ModeDraft,
) {
    return selected.map((id) => {
        const manifest = manifests.find((entry) => entry.id === id);
        const config: Record<string, unknown> = {};

        for (const [name, field] of Object.entries(
            manifest?.configSchema.properties ?? {},
        )) {
            const parsed = parseField(field, draft[id]?.[name] ?? "");
            if (parsed !== undefined) config[name] = parsed;
        }

        return { id, config };
    });
}

/**
 * Fills a draft from settings a season is already running under.
 *
 * The same formatting the placeholders use, because the boxes have to come up
 * showing what the mode is actually configured with - an editor seeded with
 * blanks reads as "no settings" and saves as "reset everything to defaults".
 */
export function seedDraft(
    manifest: ModeManifest,
    config: Record<string, unknown>,
): Record<string, string> {
    const draft: Record<string, string> = {};

    for (const [name, field] of Object.entries(
        manifest.configSchema.properties,
    )) {
        draft[name] = placeholder(field, config[name]) ?? "";
    }

    return draft;
}

/** Placeholder that shows what the mode would use if the box is left alone. */
function placeholder(
    field: ModeSchemaField,
    fallback: unknown,
): string | undefined {
    if (fallback === undefined) return undefined;

    if (Array.isArray(fallback))
        return fallback.map((item) => hex(Number(item))).join(" ");

    if (isColorField(field)) return hex(Number(fallback));

    return String(fallback);
}

/**
 * Builds a form for whatever modes the server says it has.
 *
 * Generated from each mode's own schema rather than hand-written per mode: the
 * server is the one that knows what a mode takes, and a panel that has to be
 * redeployed before a new mode can be configured is a panel that will be one
 * mode behind for as long as anybody can be bothered.
 *
 * Flat schemas only, which is all any mode declares - see ModeManifest.
 */
export function ModePicker({
    manifests,
    selected,
    draft,
    disabled,
    onToggle,
    onField,
}: ModePickerProps) {
    const { t } = useTranslation();

    if (!manifests.length) return null;

    return (
        <div className={styles.fields}>
            {manifests.map((manifest) => {
                const on = selected.includes(manifest.id);

                return (
                    <div key={manifest.id} className={styles.field}>
                        <Checkbox
                            name={`mode-${manifest.id}`}
                            syncValue={on}
                            disabled={disabled}
                            onChange={(value) => onToggle(manifest.id, value)}
                        >
                            {t(manifest.name)}
                        </Checkbox>

                        <span className={styles.muted}>
                            {t(manifest.description)}
                        </span>

                        {on && (
                            <ModeFields
                                manifest={manifest}
                                draft={draft[manifest.id] ?? {}}
                                disabled={disabled}
                                onField={(field, value) =>
                                    onField(manifest.id, field, value)
                                }
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}

interface ModeFieldsProps {
    manifest: ModeManifest;
    /** Raw text per field, so a half-typed number is not thrown away. */
    draft: Record<string, string>;
    disabled?: boolean;
    onField: (field: string, value: string) => void;
}

/**
 * One mode's settings, generated from its own schema.
 *
 * Its own component because two places need it: choosing what a season will be
 * played under, and changing what a season already running is played under.
 */
export function ModeFields({
    manifest,
    draft,
    disabled,
    onField,
}: ModeFieldsProps) {
    const { t } = useTranslation();

    return (
        <div className={styles.fields}>
            {Object.entries(manifest.configSchema.properties).map(
                ([name, field]) => {
                    const required =
                        manifest.configSchema.required?.includes(name);

                    return (
                        <label key={name} className={styles.field}>
                            <span>
                                {name}
                                {required ? " *" : ""}
                            </span>
                            <TextField
                                placeholder={
                                    placeholder(
                                        field,
                                        manifest.defaults[name],
                                    ) ?? (required ? t("admin.required") : "")
                                }
                                value={draft[name] ?? ""}
                                onInput={(value: string) =>
                                    onField(name, value)
                                }
                                disabled={disabled}
                            />
                        </label>
                    );
                },
            )}
        </div>
    );
}
