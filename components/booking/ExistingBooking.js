import { useEffect, useRef } from 'react';
import BookingDetails from './BookingDetails';

// An existing booking, or a hold, as details. Each item has its own pencil (see BookingDetails); there is no whole-form edit.
//   editing:  a caller that still says "edit" (a hold that cannot be confirmed without a guest) opens the guest editor at once
//   onClose:  the booking was deleted (close the panel or sheet)
export default function ExistingBooking({ onPreview, editing, onCancelEdit, onDone, onClose, booking, group, rooms, isBusy, onSaved, onRemove, onConfirm, onPutOnHold, groupCount, onShowGroup, onShowInCalendar, pending, onSavePending, onCancelPending }) {
  // Another booking starts at the top, never halfway down.
  const top = useRef(null);
  useEffect(() => {
    top.current?.closest('[data-scroll-body]')?.scrollTo({ top: 0 });
  }, [booking.id]);
  return (
    <>
      <span ref={top} hidden />
      <BookingDetails
        key={`${booking.id}${editing ? '-guest' : ''}`}
        booking={booking}
        group={group}
        rooms={rooms}
        isBusy={isBusy}
        onPreview={onPreview}
        startEdit={editing ? 'guest' : null}
        onEditEnd={onCancelEdit}
        onSaved={onSaved}
        onDone={onDone}
        onRemoved={onClose}
        onRemove={onRemove}
        onConfirm={onConfirm}
        onPutOnHold={onPutOnHold}
        groupCount={groupCount}
        onShowGroup={onShowGroup}
        onShowInCalendar={onShowInCalendar}
        pending={pending}
        onSavePending={onSavePending}
        onCancelPending={onCancelPending}
      />
    </>
  );
}
