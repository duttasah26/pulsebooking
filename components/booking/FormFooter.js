import { CheckCircle, Clock } from '@phosphor-icons/react';
import SaveButton from '../SaveButton';
import SaveToast from '../SaveToast';

// What went wrong, right above the button that was pressed.
export function FooterMessage({ children }) {
  if (!children) return null;
  return <p key={children} role="alert" className="animate-fade rounded-lg bg-danger-soft px-3 py-2 text-base font-medium text-danger">{children}</p>;
}

const BAR = 'sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:pb-3';
const HALF = 'btn-lg min-h-13 min-w-0 flex-1 px-2';

// The buttons pinned to the bottom of the form. One filled green button says what happens next; leaving is a quiet word.
// Deleting is done from the details (hold the button there), not from the form.
export default function FormFooter({ f, onCancel, phone = false, asking = false, onKeep, onDiscard }) {
  const { edit, busy, unconfirmed, roomIds, isHoldEdit } = f;
  const saving = busy || unconfirmed;
  // Editing a booking, or confirming a hold: the save pill (components/SaveToast.js). A new booking keeps the plain buttons.
  // A phone's edit form: two equal buttons side by side. Closing with changes swaps them, in place, for the question.
  if (edit && phone) {
    const state = f.saved ? 'saved' : saving ? 'saving' : 'idle';
    return (
      <div className={BAR}>
        <FooterMessage>{f.error}</FooterMessage>
        {asking ? (
          <div key="ask" role="group" aria-label="Discard changes?" className="flex gap-3">
            <button type="button" className={`btn ${HALF}`} onClick={onKeep} autoFocus>Keep Editing</button>
            <button type="button" className={`btn btn-danger ${HALF}`} onClick={onDiscard ?? undefined}>Discard Changes</button>
          </div>
        ) : isHoldEdit ? (
          <div key="hold" role="group" aria-label="Save" className="flex gap-3">
            <button type="button" className={`btn btn-hold ${HALF}`} onClick={() => f.submit(true)} disabled={saving}>Keep on Hold</button>
            <SaveButton className={HALF} state={state} icon={CheckCircle} words={{ idle: 'Confirm', saving: 'Saving', saved: 'Confirmed' }} onClick={() => f.submit(false, 'confirmed')} />
          </div>
        ) : (
          <div key="edit" role="group" aria-label="Save" className="flex gap-3">
            <button type="button" className={`btn btn-quiet ${HALF}`} onClick={onCancel} disabled={saving}>Cancel</button>
            <SaveButton type="submit" className={HALF} colour={f.isHold ? 'btn-hold-solid' : 'btn-primary'} state={state} words={{ idle: 'Save', saving: 'Saving', saved: 'Saved' }} changed={f.changed} />
          </div>
        )}
      </div>
    );
  }
  if (edit) {
    const state = f.saved ? 'success' : saving ? 'loading' : 'initial';
    return (
      <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:pb-3">
        <FooterMessage>{f.error}</FooterMessage>
        {isHoldEdit ? (
          <SaveToast state={state} text="On hold" successText="Confirmed" resetText="Keep on hold" resetClass="btn-hold" onReset={() => f.submit(true)} saveText="Confirm" onSave={() => f.submit(false, 'confirmed')} />
        ) : (
          <SaveToast state={state} text="Editing" resetText="Cancel" onReset={onCancel} saveText="Save" saveType="submit" saveClass={f.isHold ? 'btn-hold-solid' : 'btn-primary'} saveDisabled={!f.changed} />
        )}
      </div>
    );
  }
  return (
    <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:pb-3">
      <FooterMessage>{f.error}</FooterMessage>
      <div className="flex gap-3">
        {onCancel && (
          <button type="button" className="btn btn-lg btn-quiet min-h-13" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
        {/* A hold has two clear endings: keep holding it, or turn it into a real booking. */}
        {isHoldEdit && (
          <button type="button" className="btn btn-lg btn-hold min-h-13" onClick={() => f.submit(true)} disabled={saving}>
            <Clock size={20} weight="fill" aria-hidden="true" /> Keep On Hold
          </button>
        )}
        <SaveButton
          type={isHoldEdit ? 'button' : 'submit'}
          onClick={isHoldEdit ? () => f.submit(false, 'confirmed') : undefined}
          colour={f.isHold && !isHoldEdit ? 'btn-hold-solid' : 'btn-primary'}
          className="btn-lg min-h-13 flex-1"
          state={f.saved ? 'saved' : saving ? 'saving' : 'idle'}
          icon={f.isHold && !isHoldEdit ? Clock : CheckCircle}
          words={{ idle: !isHoldEdit && roomIds.length > 1 ? `Confirm ${roomIds.length} Rooms` : 'Confirm Booking', saving: 'Saving', saved: 'Saved' }}
        />
      </div>
    </div>
  );
}
