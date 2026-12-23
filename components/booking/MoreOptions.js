import { useState } from 'react';
import { Baby, Megaphone, Note, Receipt, SlidersHorizontal, Tag, Users } from '@phosphor-icons/react';
import FieldLabel from '../FieldLabel';
import ColorPicker from './ColorPicker';
import StatusPicker from './StatusPicker';
import FoldSection, { FoldGroup } from './FoldSection';
import { CHANNELS, RATE_PLANS } from './bookingOptions';

// A note is written on a soft fill with only the caret to show where: no ring or heavy edge.
export const NOTE_FIELD = 'field border-transparent bg-surface-2 hover:border-transparent focus-visible:border-transparent focus-visible:shadow-none';

// Everything that is not needed for most bookings, folded away so the form fits on screen.
// hideParty: the adults and children fields are elsewhere (step 1 of a new booking, the Guests part of the edit form).
// hideStatus: the status is shown elsewhere too (its own part of the edit form).
// hideColor: the colour is chosen elsewhere (step 1 of a new booking).
// hideNotes: the notes have their own part of the edit form.
// holdLabel: while the booking is a hold, its label is the first field here (folded away, so choosing On Hold moves nothing).
// bare: just the fields, with no folding "More options" row (the edit form folds them in its own section).
export default function MoreOptions({ f, defaultOpen = false, hideParty = false, hideStatus = false, hideColor = false, hideNotes = false, holdLabel = false, bare = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const fields = (
    <>
      {holdLabel && f.isHold && (
        <div>
          <FieldLabel icon={Tag} htmlFor="b-label">Hold label (optional)</FieldLabel>
          <input id="b-label" name="label" className="field" placeholder="For example, Sharma wedding party…" value={f.label} onChange={(e) => f.setLabel(e.target.value)} autoComplete="off" />
        </div>
      )}
      {!hideStatus && <StatusPicker value={f.status} onChange={f.setStatus} />}
      {!hideParty && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel icon={Users} htmlFor="b-adults">Adults</FieldLabel>
            <input id="b-adults" name="adults" autoComplete="off" type="number" inputMode="numeric" min="1" className="field" value={f.adults} onChange={(e) => f.setAdults(e.target.value)} />
          </div>
          <div>
            <FieldLabel icon={Baby} htmlFor="b-children">Children</FieldLabel>
            <input id="b-children" name="children" autoComplete="off" type="number" inputMode="numeric" min="0" className="field" value={f.children} onChange={(e) => f.setChildren(e.target.value)} />
          </div>
        </div>
      )}

      <div className="grid gap-4">
        <div>
          <FieldLabel icon={Megaphone} htmlFor="b-channel">How did they book?</FieldLabel>
          <select id="b-channel" name="channel" className="field" value={f.channel} onChange={(e) => f.setChannel(e.target.value)}>
            {[...new Set([...CHANNELS, f.channel])].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <FieldLabel icon={Receipt} htmlFor="b-rate">Meals included</FieldLabel>
          <select id="b-rate" name="rate_plan" className="field" value={f.ratePlan} onChange={(e) => f.setRatePlan(e.target.value)}>
            {RATE_PLANS.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          </select>
        </div>
      </div>

      {!hideColor && <ColorPicker color={f.color} onChange={f.setColor} />}

      {!hideNotes && (
        <div>
          <FieldLabel icon={Note} htmlFor="b-notes">{!f.edit && f.roomIds.length + f.extraStays.length > 1 ? 'Note for all rooms' : 'Notes'}</FieldLabel>
          <textarea id="b-notes" name="notes" rows={2} className={NOTE_FIELD} value={f.notes} onChange={(e) => f.setNotes(e.target.value)} />
        </div>
      )}
    </>
  );
  if (bare) return <div className="space-y-4">{fields}</div>;
  return (
    <FoldGroup>
      {/* What is set now is on the row, so it need not be opened to know: how they booked, the meal plan, and whether there is a note. */}
      <FoldSection id="b-more" icon={SlidersHorizontal} title="More options" summary={[f.channel, f.ratePlan, f.notes.trim() && 'note'].filter(Boolean).join(', ')} open={open} onToggle={() => setOpen((o) => !o)}>
        {fields}
      </FoldSection>
    </FoldGroup>
  );
}
