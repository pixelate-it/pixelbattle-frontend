import { useState } from "preact/hooks";
import { Overlays } from "./Overlays";
import { Snapshot } from "./Snapshot";
import { TagsPanel } from "./Tags";
import { TerritoriesPanel } from "./Territories";
import { Utilities } from "./Utilities";
import { Notifications } from "@components";
import styles from "./index.module.css";

export function SideBar() {
    // Tracks which panels are open so .sidebar_container only reserves
    // room for a fully open panel while one actually is - see the comment
    // on .hasOpen in index.module.css for why an unconditional reservation
    // broke touch input on the Place canvas underneath.
    const [openPanels, setOpenPanels] = useState<Set<string>>(new Set());

    const handleToggle = (id: string) => (opened: boolean) => {
        setOpenPanels((prev) => {
            const next = new Set(prev);
            if (opened) next.add(id);
            else next.delete(id);
            return next;
        });
    };

    return (
        <div className={styles.sidebar}>
            <div
                className={`${styles.sidebar_container} ${
                    openPanels.size > 0 ? styles.hasOpen : ""
                }`}
            >
                <TagsPanel
                    opened={openPanels.has("tags")}
                    onToggle={handleToggle("tags")}
                />
                <TerritoriesPanel
                    opened={openPanels.has("territories")}
                    onToggle={handleToggle("territories")}
                />
                <Utilities
                    opened={openPanels.has("utilities")}
                    onToggle={handleToggle("utilities")}
                />
                <Overlays onToggle={handleToggle("overlays")} />
                <Snapshot onToggle={handleToggle("snapshot")} />
            </div>

            <Notifications />
        </div>
    );
}
