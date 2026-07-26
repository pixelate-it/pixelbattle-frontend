import type { NotificationInfo } from "@stores";
import { ErrorCode } from "@proto";

type NotificationMap = {
    // Just the copy - the caller supplies the type, and the store fills in the
    // id and lifetime when the entry is raised.
    [key: string]: Omit<NotificationInfo, "id" | "type" | "duration">;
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
    UsernameTaken: {
        title: "Никнейм занят (С)",
        message: "Придумайте другой",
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
};

export const ConnectionNotificationMap: NotificationMap = {
    [ErrorCode.USER_COOLDOWN]: {
        title: "Кулдаун активен (С)",
        message: "Подождите пару секунд",
    },
    [ErrorCode.USER_NOT_FOUND]: {
        title: "Необходимо авторизоваться (С)",
        message: "Вы не вошли в дискорд аккаунт",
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
    RateLimited: {
        title: "Временная блокировка",
        message: "Слишком много запросов, подождите немного",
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
    SnapshotAvatarWrongShape: {
        title: "Аватар должен быть квадратом",
        message: "Ну а как иначе-то?",
    },
    SnapshotAvatarSuccess: {
        title: "Снимок холста",
        message: "Аватар успешно установлен",
    },
    KeyboardSettingsRepeat: {
        title: "Кнопка уже зарегистрирована",
        message: "Кнопка уже зарегистрирована",
    },
};
