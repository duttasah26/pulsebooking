import { Clock } from '@phosphor-icons/react';
import DrawCheck from '../DrawCheck';
import TextMorph from '../TextMorph';
import SaveToast from '../SaveToast';

// What went wrong, right above the button that was pressed.
export function FooterMessage({ children }) {
  if (!children) return null;
  return <p key={children} role="alert" className="animate-fade rounded-lg bg-danger-soft px-3 py-2 text-base font-medium text-danger">{children}</p>;
}

// The buttons pinned to the bottom of the form. One filled green button says what happens next; leaving is a quiet word.
// Deleting is done from the details (hold the button there), not from the form.
export default function FormFooter({ f, onCancel }) {
  const { edit, busy, unconfirmed, roomIds, isHoldEdit } = f;
  const saving = busy || unconfirmed;
  // Editing a booking, or confirming a hold: the save pill (components/SaveToast.js). A new booking keeps the plain buttons.
  if (edit) {
    const state = f.saved ? 'success' : saving ? 'loading' : 'initial';
    return (
      <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:pb-3">
        <FooterMessage>{f.error}</FooterMessage>
        {isHoldEdit ? (
          <SaveToast state={state} text="On hold" successText="Confirmed" resetText="Keep on hold" resetClass="btn-hold" onReset={() => f.submit(true)} saveText="Confirm" onSave={() => f.submit(false, 'confirmed')} />
        ) : (
          <SaveToast state={state} text="Editing" resetText="Cancel" onReset={onCancel} saveText="Save" saveType="submit" saveClass={!f.changed ? 'text-muted disabled:opacity-100' : f.isHold ? 'btn-hold-solid' : 'btn-primary'} saveDisabled={!f.changed} />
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
            <Clock size={18} aria-hidden="true" /> Keep On Hold
          </button>
        )}
        <button
          type={isHoldEdit ? 'button' : 'submit'}
          onClick={isHoldEdit ? () => f.submit(false, 'confirmed') : undefined}
          className={`btn btn-lg ${f.isHold && !isHoldEdit ? 'btn-hold-solid' : 'btn-primary'} min-h-13 flex-1 disabled:opacity-100`}
          disabled={saving}
        >
          {f.saved && <DrawCheck />}
          <TextMorph>{f.saved ? 'Saved' : saving ? 'Saving' : !isHoldEdit && roomIds.length > 1 ? `Confirm ${roomIds.length} Rooms` : 'Confirm Booking'}</TextMorph>
        </button>
      </div>
    </div>
  );
}
