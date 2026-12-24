import { useEffect, useState } from 'react';
import { Buildings, Envelope, Note, Phone, User } from '@phosphor-icons/react';
import Sheet, { SheetDefaults } from '../Sheet';
import FieldLabel from '../FieldLabel';
import { useLeave } from '../useLeave';
import GuestForm from './GuestForm';
import GuestTop from './GuestTop';
import MergeSheet from './MergeSheet';
import PickGuestSheet from './PickGuestSheet';
import { useToast } from '../Toast';
import { useApi } from '../../lib/useApi';

// What the guest form looks like while the guest is still loading: the same blocks in the same places, with what the list row already
// knows (name, phone, organization) filled in, and room kept for the rest and the stays, so nothing jumps when the details arrive.
function GuestSkeleton({ row }) {
  const bar = (w, h = 'h-11') => <div className={`skeleton ${h} ${w} rounded-lg`} />;
  const known = (id, icon, label, value, hint) => (
    <div>
      <FieldLabel icon={icon} htmlFor={id}>{label}</FieldLabel>
      {row ? <input id={id} className="field" value={value ?? ''} placeholder={hint} readOnly tabIndex={-1} /> : bar('w-full')}
    </div>
  );
  return (
    <div className="form-area space-y-4" aria-busy="true">
      {row && <GuestTop organization={row.organization} phone={row.phone} last={row.last_check_in} />}
      <div className="card space-y-4">
        {known('gs-name', User, 'Name', row?.name)}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {known('gs-phone', Phone, 'Phone (optional)', row?.phone, '+91 98450 12345')}
          {known('gs-email', Envelope, 'Email (optional)', row?.email, 'name@example.com')}
        </div>
      </div>
      <div className="card space-y-4">
        {known('gs-org', Buildings, 'Company or group (optional)', row?.organization)}
        <div className="space-y-2">{bar('w-40', 'h-5')}{bar('w-40')}<div className="flex gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton size-11 rounded-lg" style={{ animationDelay: `${i * 80}ms` }} />)}</div></div>
        <div>
          <FieldLabel icon={Note}>Notes</FieldLabel>
          {bar('w-full', 'h-20')}
        </div>
      </div>
      <div className="card space-y-2">
        {bar('w-24', 'h-5')}
        {[0, 1, 2].map((i) => <div key={i} className="skeleton h-14 w-full rounded-lg" style={{ animationDelay: `${i * 90}ms` }} />)}
      </div>
    </div>
  );
}

// Loads a guest (id) or starts a new one (id === 'new') and shows the form in a sheet. From an existing guest, "Merge with
// another guest" picks the other one and opens the merge screen (nothing changes until it is confirmed there).
export default function GuestSheet({ id, row, initialName, onClose, onChanged, onDrop }) {
  const toast = useToast();
  const isNew = id === 'new';
  const detail = useApi(isNew ? null : `/api/guests/${id}`, { fresh: true });
  const rooms = useApi('/api/rooms');
  const guest = detail.data;
  const [merge, setMerge] = useState(null); // null | 'pick' | { other }
  // Guest already in hand on the first frame (cached, or new): the form itself slides up. Otherwise the loading sheet does, and the
  // form takes its place only once it has arrived, without a second entrance.
  const [waited] = useState(() => !isNew && !guest);
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setArrived(true), 280);
    return () => clearTimeout(timer);
  }, []);
  const [leaving, close] = useLeave(onClose); // held here, so a close during loading is not lost when the form takes over

  if (!isNew && (!guest || (waited && (!arrived || leaving)))) {
    return (
      <SheetDefaults.Provider value={{ tall: true }}>
      <Sheet title={row?.name ?? 'Guest'} onClose={close} leaving={leaving} footer={<div className="h-bar" />}>
        {detail.error ? (
          <p role="alert" className="rounded-lg border border-danger px-3 py-2 text-base text-danger">
            Could not load this guest: {detail.error.message}
            <button type="button" className="btn btn-sm ml-3" onClick={detail.reload}>Try Again</button>
          </p>
        ) : (
          <GuestSkeleton row={row} />
        )}
      </Sheet>
      </SheetDefaults.Provider>
    );
  }
  return (
    <>
      <SheetDefaults.Provider value={{ still: waited, tall: !isNew }}>
        <GuestForm
          key={id}
          isNew={isNew}
          initialName={initialName}
          guest={guest}
          rooms={rooms.data ?? []}
          onClose={onClose}
          onDrop={onDrop}
          onChanged={() => { onChanged(); detail.reload(); }}
          toast={toast}
          onMerge={isNew ? undefined : () => setMerge('pick')}
        />
      </SheetDefaults.Provider>
      {merge === 'pick' && <PickGuestSheet id={id} onClose={() => setMerge(null)} onPick={(other) => setMerge({ other })} />}
      {merge && merge !== 'pick' && (
        <MergeSheet
          a={Number(id)}
          b={merge.other}
          onClose={() => setMerge(null)}
          onDone={() => { setMerge(null); onChanged(); onClose(); }}
        />
      )}
    </>
  );
}
