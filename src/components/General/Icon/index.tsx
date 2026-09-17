export interface IconProps {
    className?: string;
    icon:
        | "box-arrow"
        | "check"
        | "clipboard"
        | "color-picker"
        | "discord"
        | "flag"
        | "gear"
        | "grid"
        | "heat"
        | "github"
        | "google"
        | "help"
        | "left"
        | "lightning-charge"
        | "link"
        | "lock"
        | "open-folder"
        | "pencil"
        | "person-card"
        | "plus"
        | "profile"
        | "search"
        | "snowflake"
        | "twitch"
        | "youtube";
    size?: number;
    viewBoxSize?: number;
}

export function Icon({
    className,
    icon,
    size = 15,
    viewBoxSize = 16,
}: IconProps) {
    return (
        <svg
            className={className}
            width={size}
            height={size}
            viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
        >
            <use href={`/images/icons/${icon}.min.svg#icon`}></use>
        </svg>
    );
}
