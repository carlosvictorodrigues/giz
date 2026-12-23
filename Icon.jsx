import React from "react";
// One drawing hand for every icon: thin line, square ends, no rounded joints.
const paths = {
  power: "M12 3v9M6.3 6.6a8.4 8.4 0 1 0 11.4 0",
  photo: "M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z",
  file: "M3 5h18v14H3zM3 16l5-5l4 4l3-3l6 6M15.5 8.5h.01",
  phone: "M7 3h10v18H7zM10.5 18h3",
  live: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  tune: "M4 7h9M17 7h3M4 17h3M11 17h9M13 4.5h4v5h-4zM7 14.5h4v5H7z",
  page: "M5 3h10l4 4v14H5zM15 3v4h4M8.5 13h7M8.5 17h7",
  fresh: "M4 4h16v16H4zM12 8.5v7M8.5 12h7",
  close: "M5 5l14 14M19 5L5 19",
  moon: "M19.5 14.5A8 8 0 1 1 9.5 4.5a6.4 6.4 0 0 0 10 10z",
  sun: "M12 16a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  more: "M6 9l6 6l6-6",
  back: "M4 12h15M10 5l-7 7l7 7",
  check: "M4 12.5l5.5 5.5L20 7",
  again: "M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5",
};
export const Icon = ({ name, size = 20 }) => (
  <svg className="icon" aria-hidden="true" style={{ width: size, height: size }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter">
    <path d={paths[name]} />
  </svg>
);
