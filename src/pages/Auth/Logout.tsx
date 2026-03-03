import { useEffect } from "preact/hooks";
import { useProfileStore } from "@stores";

export function Logout() {
    const logout = useProfileStore((state) => state.logout);

    useEffect(() => {
        const performLogout = async () => {
            try {
                await logout();
                window.location.replace("/");
            } catch (e) {
                window.location.replace("/");
            }
        };

        performLogout();
    }, [logout]);

    return null;
}
