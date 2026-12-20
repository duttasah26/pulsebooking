import { Note } from '@phosphor-icons/react';

// A booking's note (bookings.notes) as the last line of a card or row: a quiet Note icon and the text, wrapping, two lines at most.
// Nothing is drawn when there is no note. tinted: the card has its own colour, so the ink is darker to stay readable on it.
export default function NoteLine({ children, tinted = false, className = '' }) {
  const text = typeof children === 'string' ? children.trim() : '';
  if (!text) return null;
  return (
    <span className={`flex w-full items-start gap-2 text-[0.9375rem] leading-snug ${tinted ? 'text-ink/80' : 'text-muted'} ${className}`}>
      <Note size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span className="sr-only">Note: </span>
      <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </span>
  );
}
