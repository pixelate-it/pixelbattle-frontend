import lazy from "preact-iso/lazy";

/**
 * The panel is admin-only and rarely opened, so it stays out of the main
 * bundle - this wrapper is all that ships eagerly, and preact-iso's Router
 * handles the promise it throws while the real chunk downloads.
 */
export const Admin = lazy(() => import("./Admin"));
