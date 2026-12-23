import { useEffect, useRef } from 'react';
import BookingForm from './BookingForm';
import BookingDetails from './BookingDetails';

// An existing booking, or a hold: plain details until the pencil is used, then the form.
//   onDone:       the form finished saving (go back to the details)
//   onCancelEdit: leave the form without saving
//   onClose:      the booking was deleted (close the panel or sheet)
export default function ExistingBooking({ guard, onPreview, editing, onCancelEdit, onDone, onClose, booking, group, mates, rooms, isBusy, onSaved, onRemove, onConfirm, onPutOnHold, groupCount, onShowGroup, onShowInCalendar, pending, onSavePending, onCancelPending }) {
  // Switching between the details and the form (or to another booking) starts at the top, never halfway down.
  const top = useRef(null);
  useEffect(() => {
    top.current?.closest('[data-scroll-body]')?.scrollTo({ top: 0 });
  }, [editing, booking.id]);
  const marker = <span ref={top} hidden />;
  if (editing) {
    return (
      <>
      {marker}
      <BookingForm
        mode="edit"
        guard={guard}
        booking={booking}
        group={group}
        rooms={rooms}
        isBusy={isBusy}
        onSaved={onSaved}
        onDone={onDone}
        onRemoved={onClose}
        onCancel={onCancelEdit}
        onRemove={onRemove}
        onPreview={onPreview}
      />
      </>
    );
  }
  return <>{marker}<BookingDetails booking={booking} group={group} mates={mates ?? group} onSaved={onSaved} onDone={onDone} onRemoved={onClose} onRemove={onRemove} onConfirm={onConfirm} onPutOnHold={onPutOnHold} groupCount={groupCount} onShowGroup={onShowGroup} onShowInCalendar={onShowInCalendar} rooms={rooms} pending={pending} onSavePending={onSavePending} onCancelPending={onCancelPending} /></>;
}
