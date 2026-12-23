import { useRef, useState } from 'react';
import Sheet from '../Sheet';
import { useLeave } from '../useLeave';
import BookingForm from './BookingForm';
import ExistingBooking from './ExistingBooking';
import PinButton from '../PinButton';
import EditButton from './EditButton';
import { usePhone } from './formParts';

// The booking in a pop-up: a bottom sheet on phones, and on the Bookings and Guests tabs.
//   mode="create": the form, to enter a new booking.
//   mode="edit":   an existing booking as details, with a pencil that switches to the form.
// onShowInCalendar(booking): adds an arrow button that takes the person to the booking on the calendar.
// The caller may control the pencil state (editing / onEditingChange); otherwise it is kept here.
export default function BookingSheet({ onClose: closeNow, editing: editingProp, onEditingChange, ...props }) {
  const [leaving, leave] = useLeave(closeNow); // every way out (X, Cancel, Done, Escape) plays the exit
  // On a phone an edit with changes is not thrown away by a stray X or swipe: the form answers, and asks in its footer.
  const guard = useRef(null);
  const onClose = () => { if (!guard.current?.()) leave(); };
  const phone = usePhone();
  const existing = props.mode === 'edit';
  const [localEditing, setLocalEditing] = useState(false);
  const editing = editingProp ?? localEditing;
  const setEditing = onEditingChange ?? setLocalEditing;
  const fullForm = existing && editing && phone;

  return (
    <Sheet
      title={fullForm ? 'Edit Booking' : existing ? props.booking.name : 'New Booking'}
      tall={fullForm}
      asks={fullForm}
      onClose={onClose}
      leaving={leaving}
      locked={!existing}
      dockable={!existing}
      modeless={existing}
      actions={existing && !editing ? (
        <>
          <EditButton onClick={() => setEditing(true)} disabled={props.booking.id < 0} />
          <PinButton booking={props.booking} />
        </>
      ) : null}
    >
      {existing ? (
        <ExistingBooking
          guard={guard}
          editing={editing}
          onCancelEdit={() => setEditing(false)}
          onDone={() => setEditing(false)}
          onClose={onClose}
          booking={props.booking}
          group={props.group}
          mates={props.mates}
          rooms={props.rooms}
          isBusy={props.isBusy}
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
