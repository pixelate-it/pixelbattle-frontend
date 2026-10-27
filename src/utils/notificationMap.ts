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
            title: "notifications.tag_not_found_s",
            message: "notifications.check_the_link",
        };
    },

    /* The backend's TagDisbandedError carries the tag's own name, so the
     * player is told which one rather than reading it off the URL. */
    TagDisbanded(details) {
        const name = details.name;
        if (typeof name !== "string") return null;

        return {
            title: "notifications.tag_disbanded_s",
            message:
                "notifications.name_is_no_longer_active_but_it_stays_on_the_leade",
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
            title: "notifications.you_disbanded_a_tag_recently_s",
            message: "notifications.youll_be_able_to_found_another_one_time",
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
            title: "notifications.this_tag_was_renamed_recently_s",
            message: "notifications.it_can_be_renamed_again_time",
            vars: { time: formatTimeUntil(until, locale, now) },
        };
    },
};

export const ServerNotificationMap: NotificationMap = {
    UserCooldown: {
        title: "notifications.cooldown_active_s",
        message: "notifications.please_wait_a_few_seconds",
    },
    RateLimit: {
        title: "notifications.rate_limit_s",
        message: "notifications.please_wait_a_few_seconds",
    },
    TokenBanned: {
        title: "notifications.account_banned_s",
        message: "notifications.your_account_is_banned",
    },
    NotAuthorized: {
        title: "notifications.authorization_required_s",
        message: "notifications.your_token_has_probably_expired",
    },
    /* The two a login can fail with. They reach the page as the OAuth
     * callback's `?login_error=` (see `readLoginError`) rather than as a
     * response, since the browser arrives at the callback by the provider's
     * redirect - which used to leave the player on raw JSON at the API host. */
    AuthLogin: {
        title: "notifications.couldnt_log_in_s",
        message:
            "notifications.the_login_was_cancelled_or_did_not_go_through_try_again",
    },
    NotVerifiedEmail: {
        title: "notifications.couldnt_log_in_s",
        message:
            "notifications.verify_your_email_with_the_provider_then_log_in_again",
    },
    /* Both of the backend's generic document errors. Without an entry the
     * toast reads "Неизвестная ошибка" over the raw English message the API
     * sent - which is how a disbanded tag came to announce itself as
     * "Entity is not found". */
    EntityNotFound: {
        title: "notifications.not_found_s",
        message: "notifications.this_doesnt_seem_to_exist_anymore",
    },
    EntityInvalid: {
        title: "notifications.invalid_data_s",
        message: "notifications.check_what_youre_sending",
    },
    /* Every schema rejection arrives under this one code, carrying AJV's own
     * account of which keyword failed - too technical to put in front of a
     * player, and the form that sent it is the place to say what it wanted.
     * Without an entry, though, this was "Неизвестная ошибка" over the word
     * "Validation error". */
    Validation: {
        title: "notifications.check_what_you_entered_s",
        message: "notifications.something_is_filled_in_incorrectly",
    },
    UsernameTaken: {
        title: "notifications.username_taken_s",
        message: "notifications.please_pick_another_one",
    },
    /* Avatar cropping. The client checks the same three things before it
     * uploads, so these are the backstop for a stale tab or a request built by
     * hand - but without them the toast read "Неизвестная ошибка" over the
     * API's own English sentence, which is exactly how "Avatar region too
     * small" reached a player. */
    AvatarRegion: {
        title: "notifications.invalid_selection_s",
        message: "notifications.select_an_area_of_the_canvas_again",
    },
    AvatarShape: {
        title: "notifications.avatar_must_be_square_s",
        message: "notifications.the_selections_width_and_height_must_match",
    },
    AvatarSize: {
        title: "notifications.selection_too_small_s",
        message: "notifications.select_a_larger_area_for_an_avatar",
    },
    AvatarTooLarge: {
        title: "notifications.selection_too_large_s",
        message: "notifications.select_a_smaller_area_for_an_avatar",
    },
    NotEnoughPrivileges: {
        title: "notifications.not_enough_privileges_s",
        message: "notifications.this_action_is_not_available_to_you",
    },
    InvalidGameState: {
        title: "notifications.wrong_game_state_s",
        message: "notifications.this_action_is_unavailable_right_now",
    },
    /* Switching a mode on would resize the live canvas, and the request did
     * not agree to it - the admin page's checkbox is the way to. */
    ModeResizeRequired: {
        title: "notifications.the_mode_would_resize_the_canvas_s",
        message: "notifications.tick_allow_modes_to_resize_the_canvas",
    },
    CanvasShrink: {
        title: "notifications.the_canvas_can_only_grow_s",
        message:
            "notifications.the_new_size_must_be_larger_than_the_current_one",
    },
    CanvasTooLarge: {
        title: "notifications.the_canvas_is_too_large_s",
        message: "notifications.a_recording_cannot_hold_a_canvas_that_size",
    },
    InvalidSchedule: {
        title: "notifications.invalid_schedule_s",
        message: "notifications.check_the_start_and_end_dates",
    },

    /* Tags. The code is the error class name minus its "Error" suffix - see
     * src/core/errors/api/tags in the backend. Without an entry here the toast
     * falls back to "Неизвестная ошибка", which tells nobody why their action
     * was refused. */
    TagNameTaken: {
        title: "notifications.name_taken_s",
        message: "notifications.please_pick_another_one_2",
    },
    TagAlreadyOwned: {
        title: "notifications.you_already_own_a_tag_s",
        message: "notifications.a_player_can_own_only_one_tag",
    },
    NotTagOwner: {
        title: "notifications.not_enough_privileges_s",
        message: "notifications.only_the_tag_owner_can_do_that",
    },
    AlreadyInTag: {
        title: "notifications.you_are_already_in_a_tag_s",
        message: "notifications.leave_your_current_tag_first",
    },
    NotTagMember: {
        title: "notifications.player_is_not_a_member_s",
        message: "notifications.that_player_is_not_in_this_tag",
    },
    TagOwnerCannotLeave: {
        title: "notifications.you_own_this_tag_s",
        message: "notifications.transfer_it_to_another_member_or_disband_it",
    },
    TagRequestPending: {
        title: "notifications.request_already_pending_s",
        message: "notifications.wait_for_the_owner_to_respond",
    },
    TagJoinMode: {
        title: "notifications.joining_mode_changed_s",
        message: "notifications.reload_the_page_and_try_again",
    },
    /* DELETE /bans refuses with this when the ban the moderator meant to lift
     * was replaced by a newer one while the request was in flight - somebody
     * else banned the player again. Reloading shows the ban that stands. */
    BanChanged: {
        title: "notifications.ban_changed_s",
        message: "notifications.reload_the_page_and_try_again",
    },
    TagRequestResolved: {
        title: "notifications.request_already_handled_s",
        message: "notifications.someone_got_there_first",
    },
    /* Distinct from the one above on purpose: that one is the owner having got
     * there first, this one is there being nothing to withdraw - a second press
     * on a button that has already done its work, or a tab left open. */
    TagRequestMissing: {
        title: "notifications.no_request_s",
        message: "notifications.it_has_already_been_withdrawn_or_handled",
    },
    TagTransferTarget: {
        title: "notifications.cannot_transfer_the_tag_s",
        message: "notifications.a_tag_can_only_be_transferred_to_a_member",
    },
    TagDisbandCooldown: {
        title: "notifications.you_disbanded_a_tag_recently_s",
        message: "notifications.youll_be_able_to_found_another_one_later",
    },
    TagRenameCooldown: {
        title: "notifications.this_tag_was_renamed_recently_s",
        message: "notifications.it_can_be_renamed_again_later",
    },
    TagDisbanded: {
        title: "notifications.tag_disbanded_s",
        message:
            "notifications.it_is_no_longer_active_but_it_stays_on_the_leaderb",
    },
    /* Joining, being accepted into or founding a tag once the season's
       transfer window has shut, after painting for another one. The deadline
       already passed, so there is no "in {{time}}" to offer - the message says
       why, and that going back to their own tag still works. */
    TransferWindowClosed: {
        title: "notifications.the_transfer_window_is_closed_s",
        message: "notifications.you_already_played_for_another_tag_this_season",
    },
    /* The same refusal met by an owner accepting a request: it is about the
       applicant, and the copy above would tell the owner about themselves. */
    ApplicantTransferClosed: {
        title: "notifications.the_transfer_window_is_closed_s",
        message: "notifications.this_player_already_played_for_another_tag",
    },

    /* Game modes. The message the server sends is the useful half - it names
       the setting and the bound it broke - so these titles only have to say
       which kind of refusal it was. Without an entry the toast reads "Unknown
       error" over that message, which is how the mode config editor first
       looked when a save was refused. */
    InvalidModeConfig: {
        title: "notifications.mode_settings_refused_s",
        message: "notifications.check_the_fields",
    },
    UnknownMode: {
        title: "notifications.unknown_mode_s",
        message: "notifications.the_server_has_no_mode_with_that_id",
    },
    DuplicateMode: {
        title: "notifications.mode_already_listed_s",
        message: "notifications.a_mode_cannot_be_added_twice",
    },
    IncompatibleModes: {
        title: "notifications.modes_are_incompatible_s",
        message: "notifications.two_such_modes_cannot_run_in_one_season",
    },

    // Moderator rollback - see src/core/errors/api/canvas in the backend.
    RollbackUnavailable: {
        title: "notifications.rollback_unavailable_s",
        message: "notifications.this_season_has_no_recording_to_roll_back_from",
    },
    RollbackTooLarge: {
        title: "notifications.too_many_pixels_s",
        message:
            "notifications.the_rollback_would_touch_more_pixels_than_one_pass",
    },
    RollbackBanDuration: {
        title: "notifications.a_ban_duration_is_required_s",
        message:
            "notifications.a_ban_issued_with_a_rollback_cannot_be_permanent",
    },
    /* Both retryable: the first is a season change mid-rollback, the second
     * a recording the replay could not read to its end. */
    RollbackRecordingChanged: {
        title: "notifications.the_season_changed_s",
        message: "notifications.the_rollback_was_not_applied_try_again",
    },
    RollbackRecordingDefect: {
        title: "notifications.the_recording_could_not_be_read_s",
        message: "notifications.the_rollback_was_not_applied_try_again",
    },

    // Bans - see src/modules/bans/errors.ts in the backend.
    AlreadyBanned: {
        title: "notifications.already_banned_s",
        message: "notifications.this_player_already_has_a_live_ban",
    },
    /* Raised for acting on yourself, on a peer or superior, and for kicking
     * from a tag you do not run - so nothing more specific than this. */
    NotAllowed: {
        title: "notifications.not_enough_privileges_s",
        message: "notifications.this_action_is_not_available_to_you",
    },
    InvalidDate: {
        title: "notifications.invalid_date_s",
        message: "notifications.the_end_date_is_already_in_the_past",
    },

    // Fill - see src/modules/canvas/errors.ts in the backend.
    Ended: {
        title: "notifications.wait_for_a_new_game",
        message: "notifications.the_game_has_ended",
    },
    FillOutOfBounds: {
        title: "notifications.the_area_is_off_the_canvas_s",
        message: "notifications.select_an_area_inside_the_canvas",
    },
    FillTooLarge: {
        title: "notifications.the_area_is_too_large_s",
        message: "notifications.select_a_smaller_area",
    },
};

export const ConnectionNotificationMap: NotificationMap = {
    /* The fallback, and the code the server sends when an operation failed for
     * a reason it has no name for. Reached for whenever a code has no entry
     * here, because the alternative is what used to happen to an unmapped one:
     * the pixel quietly reverts and nothing is said, which looks like the
     * click never registered. */
    [ErrorCode.UNSPECIFIED]: {
        title: "notifications.couldnt_place_the_pixel_s",
        message: "notifications.please_try_again",
    },
    [ErrorCode.USER_COOLDOWN]: {
        title: "notifications.cooldown_active_s",
        message: "notifications.please_wait_a_few_seconds",
    },
    [ErrorCode.USER_NOT_FOUND]: {
        title: "notifications.authorization_required_s",
        message: "notifications.you_are_not_signed_in_with_discord",
    },
    /* A click past an edge this page has not caught up with - a resize
     * broadcast it missed. The refusal carries the real window and the
     * client resyncs from it, so by the time this is read the edges are
     * right; "try again" against the old ones never could have worked. */
    [ErrorCode.PIXEL_OUT_OF_BOUNDS]: {
        title: "notifications.the_pixel_is_off_the_canvas_s",
        message: "notifications.the_canvas_has_moved_its_edges_are_updated_now",
    },
    /* Used to arrive as UNSPECIFIED, read "try again", and have the player
     * keep clicking - a ban issued while their socket was down reaches the
     * profile store only through this refusal. */
    [ErrorCode.USER_BANNED]: {
        title: "notifications.account_banned_s",
        message: "notifications.your_account_is_banned",
    },
    /* The server refusing on the season's state while this page still
     * believes it is running - the end broadcast not arrived yet, or the
     * canvas not accepting writes for a reason of the server's own (its
     * recording sealed, say). Without an entry it fell through to "couldn't
     * place the pixel, try again", and trying again is the one thing that
     * cannot help. */
    [ErrorCode.GAME_NOT_RUNNING]: {
        title: "notifications.the_canvas_isnt_accepting_pixels_s",
        message:
            "notifications.the_season_isnt_running_right_now_try_again_later",
    },
    /* A season running the palette mode. The refusal carries the allowed set
     * and the client resyncs from it, so by the time this is read the bar
     * already shows the right colors - the toast is only there to say that
     * this is why the pixel did not land. */
    [ErrorCode.PIXEL_COLOR_NOT_ALLOWED]: {
        title: "notifications.color_is_not_in_the_palette_s",
        message:
            "notifications.only_colors_from_the_seasons_palette_can_be_placed",
    },
};

export const ClientNotificationMap: NotificationMap = {
    Banned: {
        title: "notifications.account_banned",
        message: "notifications.your_account_is_banned",
    },
    Cooldown: {
        title: "notifications.please_wait_a_few_seconds",
        message: "notifications.cooldown_active",
    },
    "Not logged": {
        title: "notifications.authorization_required",
        message: "notifications.you_are_not_signed_in_with_discord",
    },
    "Game ended": {
        title: "notifications.wait_for_a_new_game",
        message: "notifications.the_game_has_ended",
    },
    NoConnection: {
        title: "notifications.no_connection",
        message: "notifications.try_reloading_the_page",
    },
    TimeTravel: {
        title: "notifications.you_are_viewing_the_past",
        message: "notifications.return_to_the_present_to_place_pixels",
    },
    RateLimited: {
        title: "notifications.temporarily_blocked",
        message: "notifications.too_many_requests_please_wait_a_moment",
    },
    DuplicateSession: {
        title: "notifications.the_game_is_open_in_another_tab",
        message:
            "notifications.one_player_one_connection_reload_the_page_to_play",
        action: {
            label: "notifications.reload_the_page",
            onClick: () => window.location.reload(),
        },
    },
    SnapshotSuccess: {
        title: "snapshot.canvas_snapshot",
        message: "notifications.snapshot_copied_to_clipboard",
    },
    SnapshotFailed: {
        title: "snapshot.canvas_snapshot",
        message: "notifications.your_browser_doesnt_support_clipboard_access",
    },
    SnapshotNegativeScale: {
        title: "snapshot.canvas_snapshot",
        message: "notifications.the_multiplier_must_be_greater_than_zero",
    },
    SnapshotScaleClamped: {
        title: "notifications.multiplier_reduced",
        message:
            "notifications.it_was_too_large_for_the_selected_area_the_snapsho",
    },
    SnapshotAvatarWrongShape: {
        title: "notifications.avatar_must_be_square",
        message: "notifications.how_else_would_it_work",
    },
    SnapshotAvatarTooSmall: {
        title: "notifications.selection_too_small",
        message: "notifications.an_avatar_needs_at_least_size_size_pixels",
    },
    SnapshotAvatarTooLarge: {
        title: "notifications.selection_too_large",
        message: "notifications.an_avatar_can_be_at_most_size_size_pixels",
    },
    SnapshotAvatarSuccess: {
        title: "snapshot.canvas_snapshot",
        message: "notifications.avatar_set_successfully",
    },
    FillAreaSuccess: {
        title: "notifications.fill",
        message: "notifications.the_area_was_filled_successfully",
    },
    KeyboardSettingsRepeat: {
        title: "notifications.key_already_assigned",
        message: "notifications.key_already_assigned",
    },
    /* The canvas is still showing a past moment when this is raised, and
     * nothing on screen says so any more - the readout has already gone back
     * to "Сейчас" - so this has to. */
    HistoryReturnFailed: {
        title: "notifications.couldnt_return_to_the_present",
        message:
            "notifications.the_canvas_is_still_showing_the_past_reload_the_pa",
    },
    /* setLocale rolls the locale back on this, so without a word for it the
     * switch just silently did nothing - the source Russian text kept
     * showing under whatever locale the player picked. */
    LocaleLoadFailed: {
        title: "notifications.failed_to_load_the_translation",
        message: "notifications.check_your_connection_and_try_again",
    },
    /* The backstop for a profile-pick lookup that never got a response at
     * all (a network failure, before AppFetch.processError's own notice for
     * a structured API error would even run) - without it, the click just
     * looked like it had done nothing. */
    ProfilePickFailed: {
        title: "notifications.couldnt_open_the_profile",
        message: "notifications.please_try_again",
    },
};
