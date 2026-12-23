import { useEffect } from 'react';
import { success } from '../lib/haptics';
import { Info } from '@phosphor-icons/react';
import DrawCheck from './DrawCheck';
import TextMorph from './TextMorph';

// A bar that carries a form through saving: what state it is in, a quiet button to leave or reset, and the green one to save, whose word
// changes from Save to Saving to Saved with a drawn check. Nothing changes size or moves. Full-size buttons and 16px text: it is the
// action that ends a form.
//   state: 'initial' | 'loading' | 'success'    text: what the bar says    onReset, resetText, resetClass: the other button (leave onReset out to hide it)
//   onSave, saveText: the green button; with saveType="submit" and form="id" it submits a form    saveDisabled: the button cannot be pressed (dimmed unless saveClass says otherwise)
export default function SaveToast({
  state = 'initial', text = 'Unsaved changes', loadingText = 'Saving', successText = 'Saved',
  onReset, resetText = 'Reset', resetClass = 'btn-quiet', onSave, saveText = 'Save', saveClass = 'btn-primary', saveType = 'button', form, saveDisabled = false, resetDisabled = false, className = '',
}) {
  useEffect(() => {
    if (state === 'success') success();
  }, [state]);
  const busy = state !== 'initial';
  const label = state === 'loading' ? loadingText : state === 'success' ? successText : saveText;
  return (
    <div role="group" aria-label="Save" className={`flex min-h-bar w-full items-center justify-between gap-2 ${className}`}>
      <p className="flex min-w-0 items-center gap-2 pl-2 text-base font-medium text-ink max-[359px]:sr-only">
        <Info size={20} aria-hidden="true" className="shrink-0 text-muted" />
        <span className="truncate">{text}</span>
      </p>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {onReset && (
          <button type="button" className={`btn min-h-13 shrink-0 px-4 ${resetClass}`} onClick={onReset} disabled={resetDisabled || busy}>{resetText}</button>
        )}
        <button
          type={saveType}
          form={form}
          className={`btn ${saveClass} min-h-13 min-w-28 shrink-0 px-6`}
          onClick={(e) => {
            if (busy) e.preventDefault();
            else if (saveType !== 'submit') onSave?.();
          }}
          aria-disabled={busy || undefined}
          aria-busy={state === 'loading'}
          disabled={saveDisabled && !busy}
        >
          {state === 'success' && <DrawCheck />}
          <span aria-live="polite"><TextMorph>{label}</TextMorph></span>
        </button>
      </div>
    </div>
  );
}
