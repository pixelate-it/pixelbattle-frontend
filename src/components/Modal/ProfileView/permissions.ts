import { UserRole, type ProfileInfo } from "@interfaces";

/**
 * Whether `viewer` may edit `target`'s profile (rename, remove the avatar).
 *
 * Matches what the backend enforces on PATCH /users/:id - self, or Moderator+
 * for anyone else - plus the same "can't act on your equals or superiors" rule
 * the surrounding moderation actions already apply.
 */
export function canEditProfile(
    viewer: ProfileInfo | null,
    target: ProfileInfo,
): boolean {
    if (!viewer) return false;
    if (viewer.id === target.id) return true;

    return viewer.role >= UserRole.Moderator && viewer.role > target.role;
}

/**
 * Whether `viewer` may change `target`'s role.
 *
 * Matches PATCH /users/:id/role: Admin-only outright, not Moderator+ like
 * `canEditProfile` above - there is no rank above Admin for a "your equals or
 * superiors" rule to bite on, so the backend gates this on rank alone. Also
 * refuses to act on the viewer's own id, the same footgun the route itself
 * blocks (an Admin locking themselves out of every other admin route in one
 * click), not a privilege check.
 */
export function canEditRole(
    viewer: ProfileInfo | null,
    target: ProfileInfo,
): boolean {
    if (!viewer || viewer.id === target.id) return false;

    return viewer.role >= UserRole.Admin;
}
