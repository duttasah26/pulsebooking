import Sheet from '../Sheet';
import { useLeave } from '../useLeave';
import BookingForm from './BookingForm';
import ExistingBooking from './ExistingBooking';
import PinButton from '../PinButton';

// The booking in a pop-up: a bottom sheet on phones, and on the Bookings and Guests tabs.
//   mode="create": the form, to enter a new booking.
//   mode="edit":   an existing booking as details; a pencil beside each item edits just that item (BookingDetails).
// onShowInCalendar(booking): adds an arrow button that takes the person to the booking on the calendar.
// editing / onEditingChange: a caller (the calendar) may still ask for the guest to be filled in; the details then open the guest editor.
export default function BookingSheet({ onClose: closeNow, editing, onEditingChange, ...props }) {
  const [leaving, onClose] = useLeave(closeNow); // every way out (X, Cancel, Done, Escape) plays the exit
  const existing = props.mode === 'edit';

  return (
    <Sheet
      title={existing ? props.booking.name : 'New Booking'}
      onClose={onClose}
      leaving={leaving}
      locked={!existing}
      dockable={!existing}
      modeless={existing}
      actions={existing ? <PinButton booking={props.booking} /> : null}
    >
      {existing ? (
        <ExistingBooking
          editing={editing}
          onCancelEdit={() => onEditingChange?.(false)}
          onDone={() => onEditingChange?.(false)}
          onClose={onClose}
          booking={props.booking}
          group={props.group}
          rooms={props.rooms}
          isBusy={props.isBusy}
          onPreview={props.onPreview}
          onSaved={props.onSaved}
          onRemove={props.onRemove}
          onConfirm={props.onConfirm}
          onPutOnHold={props.onPutOnHold}
          groupCount={props.groupCount}
          onShowGroup={props.onShowGroup}
          onShowInCalendar={props.onShowInCalendar}
          pending={props.pending}
          onSavePending={props.onSavePending}
          onCancelPending={props.onCancelPending}
        />
      ) : (
        <BookingForm {...props} onDone={onClose} onCancel={onClose} />
      )}
    </Sheet>
  );
}
