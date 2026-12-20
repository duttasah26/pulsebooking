import BookingWizard from './BookingWizard';

// A new booking is the three-step wizard (BookingWizard). An existing booking is edited on its details card, one item at a time (BookingDetails).
// Props: see useBookingForm, plus rooms (all rooms) and onCancel.
export default function BookingForm(props) {
  return <BookingWizard {...props} />;
}
