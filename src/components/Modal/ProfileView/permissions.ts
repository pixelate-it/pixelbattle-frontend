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
