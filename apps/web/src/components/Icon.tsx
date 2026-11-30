/**
 * Tiny inline-SVG icon set. Inheriting `currentColor` so we can color
 * with text utility classes. Sized via the `size` prop (default 20px).
 *
 * Heroicons-outline shapes, hand-traced and minified to avoid an extra
 * package dep.
 */
type Name =
  | "home" | "sparkles" | "checklist" | "user" | "shield"
  | "heart" | "share" | "flag" | "chevron-right" | "chevron-left" | "chevron-down"
  | "search" | "map-pin" | "bolt" | "info" | "send" | "thumbs-up" | "thumbs-down"
  | "x" | "vote" | "video" | "calendar" | "play" | "external";

interface Props { name: Name; size?: number; className?: string; }

const PATHS: Record<Name, JSX.Element> = {
  home:        <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-8.5Z" />,
  sparkles:    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" />,
  checklist:   <path d="M4 6h16M4 12h10M4 18h7M16 14l3 3 4-5" />,
  user:        <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0H5Z" />,
  shield:      <path d="M12 3 4 6v6c0 4.5 3.4 8.5 8 9 4.6-.5 8-4.5 8-9V6l-8-3Z" />,
  heart:       <path d="M12 21s-7.5-4.5-9.5-9.5C1.2 8.4 3.5 5 7 5c1.9 0 3.6 1 5 2.6C13.4 6 15.1 5 17 5c3.5 0 5.8 3.4 4.5 6.5C19.5 16.5 12 21 12 21Z" />,
  share:       <path d="M12 4v12M7 9l5-5 5 5M5 20h14" />,
  flag:        <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  "chevron-right": <path d="M9 6l6 6-6 6" />,
  "chevron-left":  <path d="M15 6l-6 6 6 6" />,
  "chevron-down":  <path d="M6 9l6 6 6-6" />,
  search:      <path d="M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm10 2-4.3-4.3" />,
  "map-pin":   <path d="M12 22s7-7.6 7-13a7 7 0 1 0-14 0c0 5.4 7 13 7 13Zm0-10.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z" />,
  bolt:        <path d="M13 3 4 14h6l-1 7 9-11h-6l1-7Z" />,
  info:        <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 7v6m0-9.5v.01" />,
  send:        <path d="M5 12 21 4l-8 16-2-7-6-1Z" />,
  "thumbs-up": <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11l3-9V9h-7ZM2 13h4v9H2z" />,
  "thumbs-down":<path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H6L3 11v4h7ZM18 11h4V2h-4z" />,
  x:           <path d="M6 6l12 12M18 6 6 18" />,
  vote:        <path d="M3 13h18l-2 7H5l-2-7Zm4-2 5-7 5 7M9 11l3-4 3 4" />,
  video:       <path d="M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm13 3 5-3v10l-5-3" />,
  calendar:    <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Zm0 4h16M8 2v4M16 2v4" />,
  play:        <path d="M7 5v14l11-7L7 5Z" />,
  external:    <path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />,
};

export function Icon({ name, size = 20, className }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
