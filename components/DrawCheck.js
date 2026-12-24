// A check that draws itself once, for success and finished steps (280ms, see .draw-check in styles/globals.css). Decorative: the text
// beside it carries the meaning. It takes the text colour.
export default function DrawCheck({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`draw-check shrink-0 ${className}`}>
      <path d="M4.5 12.5l5 5L19.5 7" pathLength="1" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
