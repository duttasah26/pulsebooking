import BookingWizard from './BookingWizard';

/*
  Editing an existing booking or hold uses the same three steps as a new booking (BookingWizard: Guest, Room, Review), with the
  booking's values filled in. Delete is not here: it is in the details (hold the button), so the footer only has Cancel/Back and Save.
  Props: see useBookingForm, plus rooms and onCancel.
*/
export default function EditBooking(props) {
  return <BookingWizard {...props} mode="edit" />;
}
