// The prototype's outline icons (design/prototype/js/ui.js), drawn in the
// current text colour. Decorative: whatever they sit beside says what they
// mean, so they are hidden from screen readers.
const PATHS = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h14V9.5" />
    </>
  ),
  inbox: (
    <>
      <path d="M3 13h5l1.5 3h5L16 13h5" />
      <path d="M5 5h14l2 8v6H3v-6l2-8z" />
    </>
  ),
  wallet: (
    <>
      <path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      <path d="M3 7l12-3v3" />
      <circle cx="16.5" cy="13.5" r="1" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V4" />
      <path d="M4 20h16" />
      <path d="M8 16l4-5 3 3 5-7" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5" />
      <path d="M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.3L20 15.5" />
      <path d="M20 20v-4.5h-4.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  down: <path d="m5 9 7 7 7-7" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: (
    <>
      <path d="M12 4 2.5 20h19L12 4z" />
      <path d="M12 10v5M12 17.5v.5" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="19" cy="12" r="1.2" />
    </>
  ),
  mark: <path d="M4 18V8l5 5 4-7 7 12" />,
  // Spending groups (lib/categoryLook.js).
  food: <path d="M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17.5 3c-2 1.5-3 4.5-3 8h3v10" />,
  car: (
    <>
      <path d="M4 16v-3.5l2-5.5h12l2 5.5V16H4z" />
      <path d="M4.5 12h15M7 16v2.5M17 16v2.5" />
    </>
  ),
  bag: <path d="M5.5 8h13l-1 12.5h-11L5.5 8zM9 8a3 3 0 0 1 6 0" />,
  house: (
    <>
      <path d="M3.5 11 12 4l8.5 7" />
      <path d="M6 9.5V20h12V9.5M10 20v-5.5h4V20" />
    </>
  ),
  plane: <path d="M3 13.5 21 4l-5.5 16-3.5-6.5L3 13.5zM12 13.5 21 4" />,
  repeat: <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19l-3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5l3 3" />,
  people: (
    <>
      <circle cx="9" cy="8.5" r="3.25" />
      <path d="M3 19.5c.5-3.5 2.800-5.25 6-5.25s5.5 1.75 6 5.25M15.5 5.5a3.25 3.25 0 0 1 0 6M17.5 14.75c2 .7 3.200 2.300 3.5 4.75" />
    </>
  ),
  heart: <path d="M12 20s-7.5-4.75-7.5-10.25A4.25 4.25 0 0 1 12 7.25a4.25 4.25 0 0 1 7.5 2.5C19.5 15.25 12 20 12 20z" />,
  bolt: <path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3z" />,
  shield: <path d="M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-2.5z" />,
  spark: <path d="M12 3.5 13.800 10 20 12l-6.200 2L12 20.5 10.200 14 4 12l6.200-2L12 3.5z" />,
  tag: (
    <>
      <path d="M4 4h8l8.5 8.5-8 8L4 12V4z" />
      <circle cx="8.25" cy="8.25" r="1.25" />
    </>
  ),
  swap: <path d="M4 8.5h15l-4-4M20 15.5H5l4 4" />,
  income: <path d="M12 4v14M6 12.5l6 6 6-6" />,
};

export default function Icon({ name, className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
