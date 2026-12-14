const paths = {
  scribble:
    "M3 16l1-4L14 2a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 17l-6 1z M12 4l5 5 M4 12l5 5 M3 21h10c3 0 4-5 6-5s-1 5 2 5",
  pen: "M4 15 16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1z M14 5l5 5 M4 15l5 5",
  line: "M4 20 20 4",
  rect: "M4 5h16q1 0 1 1v12q0 1-1 1H4q-1 0-1-1V6q0-1 1-1Z",
  triangle: "M11 4q1-1.8 2 0l9 15q.5 1-1 1H3q-1.5 0-1-1Z",
  circle: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z",
  eraser:
    "m3 13 10-10a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8l-5-5a2 2 0 0 1 0-3ZM8 8l8 8M11 21h10",
  fill: "M2 12 11 3l9 9-8 8q-1 1-2 0z M2 12h18 M5 2l7 7 M21 15q-4 5 0 6 4-1 0-6Z",
  undo: "M8 4 3 9l5 5 M4 9h11a6 6 0 0 1 0 12h-3",
  redo: "m16 4 5 5-5 5 M20 9H9a6 6 0 0 0 0 12h3",
  trash: "M3 6h18M9 6V3h6v3 M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14 M10 10v7m4-7v7",
  close: "M6 6l12 12M18 6 6 18",
  check: "m4 12 5 5L20 6",
  backspace: "M2 12l7-8h12q1 0 1 1v14q0 1-1 1H9Z M11 9l6 6m0-6-6 6",
  trophy:
    "M6 3h12v5a6 6 0 0 1-12 0ZM6 5H2q0 7 6 7m10-7h4q0 7-6 7M12 14v5m-5 2h10M9 21l3-3 3 3",
};
export default function Icon({
  name,
  size = 20,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{
        display: "inline-block",
        verticalAlign: "middle",
        flexShrink: 0,
      }}
    >
      <path d={paths[name]} />
    </svg>
  );
}
