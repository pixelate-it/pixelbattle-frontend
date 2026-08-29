import { UserRole, type ProfileInfo, type Tag } from "@interfaces";

/**
 * Whether `viewer` may open a tag's Settings tab - rename, recolor, toggle
 * join mode, or disband it.
 *
 * Matches what the backend enforces on PATCH/DELETE /tags/:id
 * (requireOwnedOrModeratedTag): the owner, or Moderator+ acting over their
 * head for a rules violation. Deliberately not extended to transfer or the
 * join-request queue - those stay owner-only on the backend too, since
 * handing a tag to someone else or triaging its queue is membership
 * control, not a response to a name/colour that needs fixing.
 */
export function canManageTag(viewer: ProfileInfo | null, tag: Tag): boolean {
    if (!viewer) return false;
    if (viewer.id === tag.owner) return true;

    return viewer.role >= UserRole.Moderator;
}
