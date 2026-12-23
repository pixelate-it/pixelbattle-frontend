/**
 * A switch the backend reports through `GET /features`.
 *
 * Mirrors the backend's closed `Feature` union. A server ahead of this build
 * may report names missing from it, which is why the store keeps plain
 * strings and only asks with these.
 */
export type Feature =
    | "auth.discord"
    | "auth.google"
    | "auth.twitch"
    | "auth.github"
    | "moderation.flagged";

export interface FeaturesResponse {
    features: string[];
}
