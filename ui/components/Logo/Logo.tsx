/** The mark of Test ABC: a sun rising over a solar panel. ui/app/icon.svg is the same drawing. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#fff" />
      <g stroke="#111" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10.5 15a5.5 5.5 0 0 1 11 0" fill="#111" />
        <path d="M16 4.5v2M7.6 7.6 9 9M24.4 7.6 23 9M4.5 15h2M25.5 15h2" />
        <path d="M8 18.5h16l3 8H5l3-8ZM13.4 18.5l-1.2 8M18.6 18.5l1.2 8M6.6 22.5h18.8" />
      </g>
    </svg>
  );
}
