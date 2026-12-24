import { duplicateGuests } from '../../../lib/duplicateGuests';
import { route } from '../../../lib/api';

// GET /api/guests/duplicates: guests that may be the same person, grouped. Two guests are "the same name" when their
// names are equal once spaces, dots and capitals are ignored (Z B, Z.B. and ZB). Nothing is merged here: the person at
// the desk decides, and merges from the Guests screen.
async function list(req, res) {
  res.status(200).json(await duplicateGuests());
}

export default route({ GET: list });
