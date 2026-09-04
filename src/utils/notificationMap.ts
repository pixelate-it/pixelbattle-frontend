import type { NotificationInfo } from "@stores";
import { ErrorCode } from "@proto";
import { formatTimeUntil } from "./relativeTime";
import type { Locale } from "./i18n";

// Just the copy - the caller supplies the type, and the store fills in the
// id and lifetime when the entry is raised.
type NotificationCopy = Omit<NotificationInfo, "id" | "type" | "duration">;

type NotificationMap = {
    [key: string]: NotificationCopy;
};

/**
 * Copy that can only be written once the failing response is in hand.
 *
 * Separate from the static map rather than folded into it because these have to
 * be able to decline: a response whose `details` did not arrive - an older
 * backend, a proxy that rewrote the body - must fall back to the vague wording
 * rather than show a player "{{time}}".
 */
export const ServerNotificationDetailsMap: {
    [code: string]: (
        details: Record<string, unknown>,
        locale: Locale,
        now?: number,
    ) => NotificationCopy | null;
} = {
    /* The backend 404s every missing document through one error carrying the
     * kind in `details.entity`, so the copy can name it. A disbanded tag
     * answers through TagDisbanded instead (below), so reaching this one for
     * a tag means the id never existed at all. */
    EntityNotFound(details) {
        if (details.entity !== "tag") return null;

        return {
            title: "Тег не найден (С)",
            message: "Проверьте ссылку",
        };
    },

    /* The backend's TagDisbandedError carries the tag's own name, so the
     * player is told which one rather than reading it off the URL. */
    TagDisbanded(details) {
        const name = details.name;
        if (typeof name !== "string") return null;

        return {
            title: "Тег распущен (С)",
            message:
                "«{{name}}» больше не активен, но остаётся в таблице лидеров",
            vars: { name },
        };
    },

    /* "Wait a while" is not a thing anyone can act on, and the wait here is a
     * week - long enough that a player reads silence about the length as the
     * feature being broken and files it as a bug (which is exactly how this
     * got reported). The deadline is on the error already: the backend's
     * TagDisbandCooldownError carries `until`. */
    TagDisbandCooldown(details, locale, now = Date.now()) {
        const { until } = details;

        if (typeof until !== "number" || until <= now) return null;

        return {
            title: "Недавно распущен тег (С)",
            message: "Создать новый можно будет {{time}}",
            vars: { time: formatTimeUntil(until, locale, now) },
        };
    },

    /* Same reasoning as TagDisbandCooldown just above - the backend's
     * TagRenameCooldownError carries `until` too, and this one is only ever
     * a couple of hours, but "wait a while" still isn't a thing anyone can
     * act on. */
    TagRenameCooldown(details, locale, now = Date.now()) {
        const { until } = details;

        if (typeof until !== "number" || until <= now) return null;

        return {
            title: "Недавно переименован тег (С)",
            message: "Переименовать снова можно будет {{time}}",
            vars: { time: formatTimeUntil(until, locale, now) },
        };
    },
};

export const ServerNotificationMap: NotificationMap = {
    UserCooldown: {
        title: "Кулдаун активен (С)",
        message: "Подождите пару секунд",
    },
    RateLimit: {
        title: "Рейт лимит (С)",
        message: "Подождите пару секунд",
    },
    TokenBanned: {
        title: "Аккаунт забанен (С)",
        message: "Ваш аккаунт забанен",
    },
    NotAuthorized: {
        title: "Необходимо авторизоваться (С)",
        message: "Вероятно, ваш токен истёк",
    },
    /* Both of the backend's generic document errors. Without an entry the
     * toast reads "Неизвестная ошибка" over the raw English message the API
     * sent - which is how a disbanded tag came to announce itself as
     * "Entity is not found". */
    EntityNotFound: {
        title: "Не найдено (С)",
        message: "Похоже, этого больше не существует",
    },
    EntityInvalid: {
        title: "Неверные данные (С)",
        message: "Проверьте, что вы отправляете",
    },
    /* Every schema rejection arrives under this one code, carrying AJV's own
     * account of which keyword failed - too technical to put in front of a
     * player, and the form that sent it is the place to say what it wanted.
     * Without an entry, though, this was "Неизвестная ошибка" over the word
     * "Validation error". */
    Validation: {
        title: "Проверьте введённые данные (С)",
        message: "Что-то заполнено не так",
    },
    UsernameTaken: {
        title: "Никнейм занят (С)",
        message: "Придумайте другой",
    },
    /* Avatar cropping. The client checks the same three things before it
     * uploads, so these are the backstop for a stale tab or a request built by
     * hand - but without them the toast read "Неизвестная ошибка" over the
     * API's own English sentence, which is exactly how "Avatar region too
     * small" reached a player. */
    AvatarRegion: {
        title: "Неверная область (С)",
        message: "Выделите участок холста заново",
    },
    AvatarShape: {
        title: "Аватар должен быть квадратом (С)",
        message: "Ширина и высота выделения должны совпадать",
    },
    AvatarSize: {
        title: "Слишком маленькая область (С)",
        message: "Для аватара выделите участок побольше",
    },
    NotEnoughPrivileges: {
        title: "Недостаточно прав (С)",
        message: "Это действие вам недоступно",
    },
    InvalidGameState: {
        title: "Неподходящее состояние игры (С)",
        message: "Это действие сейчас недоступно",
    },
    CanvasShrink: {
        title: "Холст можно только расширять (С)",
        message: "Новый размер должен быть больше текущего",
    },
    CanvasTooLarge: {
        title: "Холст слишком большой (С)",
        message: "Запись не выдержит холст такого размера",
    },
    InvalidSchedule: {
        title: "Неверное расписание (С)",
        message: "Проверьте даты начала и конца",
    },

    /* Tags. The code is the error class name minus its "Error" suffix - see
     * src/core/errors/api/tags in the backend. Without an entry here the toast
     * falls back to "Неизвестная ошибка", which tells nobody why their action
     * was refused. */
    TagNameTaken: {
        title: "Название занято (С)",
        message: "Придумайте другое",
    },
    TagAlreadyOwned: {
        title: "У вас уже есть тег (С)",
        message: "Один игрок может владеть только одним тегом",
    },
    NotTagOwner: {
        title: "Недостаточно прав (С)",
        message: "Это может сделать только владелец тега",
    },
    AlreadyInTag: {
        title: "Вы уже состоите в теге (С)",
        message: "Сначала покиньте текущий тег",
    },
    NotTagMember: {
        title: "Игрок не в теге (С)",
        message: "Этот игрок не состоит в этом теге",
    },
    TagOwnerCannotLeave: {
        title: "Вы владелец тега (С)",
        message: "Передайте тег другому участнику или распустите его",
    },
    TagRequestPending: {
        title: "Заявка уже подана (С)",
        message: "Дождитесь ответа владельца",
    },
    TagJoinMode: {
        title: "Способ вступления изменился (С)",
        message: "Обновите страницу и попробуйте снова",
    },
    TagRequestResolved: {
        title: "Заявка уже обработана (С)",
        message: "Кто-то успел раньше",
    },
    /* Distinct from the one above on purpose: that one is the owner having got
     * there first, this one is there being nothing to withdraw - a second press
     * on a button that has already done its work, or a tab left open. */
    TagRequestMissing: {
        title: "Заявки нет (С)",
        message: "Её уже отозвали или обработали",
    },
    TagTransferTarget: {
        title: "Нельзя передать тег (С)",
        message: "Передать тег можно только участнику",
    },
    TagDisbandCooldown: {
        title: "Недавно распущен тег (С)",
        message: "Создать новый можно будет через некоторое время",
    },
    TagRenameCooldown: {
        title: "Недавно переименован тег (С)",
        message: "Переименовать снова можно будет через некоторое время",
    },
    TagDisbanded: {
        title: "Тег распущен (С)",
        message: "Он больше не активен, но остаётся в таблице лидеров",
    },

    /* Game modes. The message the server sends is the useful half - it names
       the setting and the bound it broke - so these titles only have to say
       which kind of refusal it was. Without an entry the toast reads "Unknown
       error" over that message, which is how the mode config editor first
       looked when a save was refused. */
    InvalidModeConfig: {
        title: "Настройки режима не приняты (С)",
        message: "Проверьте поля формы",
    },
    UnknownMode: {
        title: "Неизвестный режим (С)",
        message: "Сервер не знает режима с таким идентификатором",
    },
    DuplicateMode: {
        title: "Режим уже в списке (С)",
        message: "Один режим нельзя добавить дважды",
    },
    IncompatibleModes: {
        title: "Режимы несовместимы (С)",
        message: "Два таких режима не могут работать в одном сезоне",
    },

    // Moderator rollback - see src/core/errors/api/canvas in the backend.
    RollbackUnavailable: {
        title: "Откат недоступен (С)",
        message: "У этого сезона нет записи, из которой можно откатить",
    },
    RollbackTooLarge: {
        title: "Слишком много пикселей (С)",
        message: "Откат затронул бы больше пикселей, чем разрешено за раз",
    },
    RollbackBanDuration: {
        title: "Нужен срок блокировки (С)",
        message: "Блокировка вместе с откатом не может быть вечной",
    },
};

export const ConnectionNotificationMap: NotificationMap = {
    /* The fallback, and the code the server sends when an operation failed for
     * a reason it has no name for. Reached for whenever a code has no entry
     * here, because the alternative is what used to happen to an unmapped one:
     * the pixel quietly reverts and nothing is said, which looks like the
     * click never registered. */
    [ErrorCode.UNSPECIFIED]: {
        title: "Не удалось поставить пиксель (С)",
        message: "Попробуйте ещё раз",
    },
    [ErrorCode.USER_COOLDOWN]: {
        title: "Кулдаун активен (С)",
        message: "Подождите пару секунд",
    },
    [ErrorCode.USER_NOT_FOUND]: {
        title: "Необходимо авторизоваться (С)",
        message: "Вы не вошли в дискорд аккаунт",
    },
    /* A season running the palette mode. The refusal carries the allowed set
     * and the client resyncs from it, so by the time this is read the bar
     * already shows the right colors - the toast is only there to say that
     * this is why the pixel did not land. */
    [ErrorCode.PIXEL_COLOR_NOT_ALLOWED]: {
        title: "Цвет вне палитры (С)",
        message: "В этом сезоне можно ставить только цвета из палитры",
    },
};

export const ClientNotificationMap: NotificationMap = {
    Banned: {
        title: "Аккаунт забанен",
        message: "Ваш аккаунт забанен",
    },
    Cooldown: {
        title: "Подождите пару секунд",
        message: "Кулдаун активен",
    },
    "Not logged": {
        title: "Необходимо авторизоваться",
        message: "Вы не вошли в дискорд аккаунт",
    },
    "Game ended": {
        title: "Ждите новой игры",
        message: "Игра окончена",
    },
    NoConnection: {
        title: "Нет подключения",
        message: "Попробуйте перезагрузить страницу",
    },
    TimeTravel: {
        title: "Вы смотрите прошлое",
        message: "Вернитесь в настоящее, чтобы ставить пиксели",
    },
    RateLimited: {
        title: "Временная блокировка",
        message: "Слишком много запросов, подождите немного",
    },
    DuplicateSession: {
        title: "Игра открыта в другой вкладке",
        message:
            "Один игрок — одно подключение. Обновите страницу, чтобы играть здесь",
        action: {
            label: "Обновить страницу",
            onClick: () => window.location.reload(),
        },
    },
    SnapshotSuccess: {
        title: "Снимок холста",
        message: "Снимок сохранено в буфер обмена",
    },
    SnapshotFailed: {
        title: "Снимок холста",
        message: "Ваш браузер не поддерживает работу c буфером обмена",
    },
    SnapshotNegativeScale: {
        title: "Снимок холста",
        message: "Указан множитель меньше нуля или равный нулю",
    },
    SnapshotScaleClamped: {
        title: "Множитель уменьшен",
        message:
            "Для выделенной области он был слишком большим — снимок сохранён с максимально возможным",
    },
    SnapshotAvatarWrongShape: {
        title: "Аватар должен быть квадратом",
        message: "Ну а как иначе-то?",
    },
    SnapshotAvatarTooSmall: {
        title: "Слишком маленькая область",
        message: "Для аватара нужно хотя бы {{size}}×{{size}} пикселей",
    },
    SnapshotAvatarSuccess: {
        title: "Снимок холста",
        message: "Аватар успешно установлен",
    },
    FillAreaSuccess: {
        title: "Заливка",
        message: "Область успешно закрашена",
    },
    KeyboardSettingsRepeat: {
        title: "Кнопка уже зарегистрирована",
        message: "Кнопка уже зарегистрирована",
    },
    /* The canvas is still showing a past moment when this is raised, and
     * nothing on screen says so any more - the readout has already gone back
     * to "Сейчас" - so this has to. */
    HistoryReturnFailed: {
        title: "Не удалось вернуться в настоящее",
        message: "На холсте всё ещё прошлое — обновите страницу",
    },
    /* setLocale rolls the locale back on this, so without a word for it the
     * switch just silently did nothing - the source Russian text kept
     * showing under whatever locale the player picked. */
    LocaleLoadFailed: {
        title: "Не удалось загрузить перевод",
        message: "Проверьте соединение и попробуйте снова",
    },
    /* The backstop for a profile-pick lookup that never got a response at
     * all (a network failure, before AppFetch.processError's own notice for
     * a structured API error would even run) - without it, the click just
     * looked like it had done nothing. */
    ProfilePickFailed: {
        title: "Не удалось открыть профиль",
        message: "Попробуйте ещё раз",
    },
};
