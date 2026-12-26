import type { NotificationInfo } from "@stores";
import type { PlaceKeyEvent, TerritoryUpdate } from "@utils";
import {
    WebSocketError,
    WebSocketStatus,
    type CanvasSize,
    type FillArea,
    type GameStatus,
    type ModeLiveState,
    type UserRole,
} from "@interfaces";
import type { AppImage } from "@classes";
import type { Point } from "@classes/Point";

export type Events = {
    "socket:status": WebSocketStatus;
    "socket:error": WebSocketError | null;
    "socket:reconnect_attempt": number;
    "socket:metrics": { lastRTT: number; averageRTT: number; jitter: number };
    "socket:state": {
        name?: string;
        cooldown?: number;
        ended?: boolean;
        online?: number;
        status?: GameStatus;
        startsAt?: bigint;
        endsAt?: bigint;
        // Sent whenever the canvas is expanded, so clients can resync the
        // image at its new size without a reload.
        canvas?: CanvasSize;
        /**
         * The modes running right now, and what each has to say for itself.
         *
         * Only meaningful on a full payload: a repeated field cannot be
         * optional on the wire, so an empty list on the heartbeat is
         * indistinguishable from a season without modes. Read where `canvas`
         * is read.
         */
        modes?: ModeLiveState[];
        /* Full payloads only, like `canvas`: which game this is, and what a
         * tab otherwise only learnt from `GET /game` at page load - so one
         * left open across a season change kept the old season's. */
        id?: bigint;
        startedAt?: bigint;
        endedAt?: bigint;
        tagsEnabled?: boolean;
        /** `timestamp` of the envelope, in the server's clock. */
        serverNow?: number;
    };
    /**
     * The socket is subscribed to the canvas: every placement published from
     * `serverNow` (server clock) on reaches this client. A snapshot has to be
     * complete up to that moment, or what was published before it is lost.
     */
    "socket:subscribed": { serverNow: number };
    /**
     * A canvas window learnt from somewhere other than the socket - an
     * admin's own expansion answering before its broadcast does. Goes through
     * the same resync the broadcast would have started.
     */
    "info:canvas": CanvasSize;
    "socket:user": {
        banned?: bigint;
        /**
         * Deadline of a placement cooldown still owed, in the server's clock.
         *
         * Sent on connect and only when something is owed - a countdown lives
         * in memory, so a reload loses it, and without this the client
         * rediscovers the wait by placing a pixel and being refused.
         */
        cooldownUntil?: bigint;
        /** `timestamp` of the envelope this arrived on, to re-anchor the above. */
        serverNow?: bigint;
        /**
         * This account's new `UserRole`, the moment an admin changes it.
         *
         * The backend closes the socket right after sending this (see
         * `notifyRoleChange`) - the wire message is only what lets this
         * client update sooner than that reconnect does.
         */
        role?: UserRole;
    };
    "socket:pixel": { x: number; y: number; color: number };
    /* Many scattered pixels at once - a moderator rollback today. Separate
     * from a burst of "socket:pixel" because it arrives as one frame and is
     * painted as one, rather than one message per pixel. */
    "socket:batch": { pixels: { x: number; y: number; color: number }[] };
    "socket:fill": FillArea;
    /* Sectors whose holder changed at a territory sample - only those. */
    "socket:territory": TerritoryUpdate;

    /* The store assigns the id, and the lifetime too unless one is given
     * here - `duration: 0` keeps the notice up until it is dismissed, which
     * is what a connection that will not come back needs: there is nothing
     * left to explain the dead tab once the toast has faded. */
    "ui:notify": Omit<NotificationInfo, "id" | "duration"> &
        Partial<Pick<NotificationInfo, "duration">>;
    "ui:profile_pick": Point;

    "place:key_up": PlaceKeyEvent;
    "place:key_down": PlaceKeyEvent;
    "place:reload": AppImage;
    /* "the address bar changed under the camera - write it back". Raised on
     * every route change, because a navigation replaces the whole URL and
     * takes the camera's params with it: opening a profile and closing it
     * again used to leave a bare address that described nothing, until the
     * next time the camera happened to move. The camera is the source of
     * truth here and the URL is its mirror, so re-hanging it is all this
     * needs to be. */
    /**
     * The artwork moved under the camera, by this many canvas pixels.
     *
     * A resize keeps the art still and moves the *coordinate system* around it:
     * a centred grow pushes everything down and right, a cut pulls it back. The
     * camera lives in those coordinates, so without following the shift it ends
     * up looking somewhere else - which is the canvas sliding out from under
     * the cursor while somebody is drawing.
     */
    "place:shift": { x: number; y: number };
    "place:sync_url": void;
    //"canvas:put-pixel": { x: number; y: number; color: AppColor };
};
