// A flat card (no foil, glare or lean). Kept as a component so callers do not change.
//   as: the element to draw (a section by default)
export default function ShineCard({ as: Tag = 'section', tilt, className = '', style, children, ...rest }) {
  return (
    <Tag className={className} style={style} {...rest}>
      {children}
    </Tag>
  );
}
