// What stands where a list would be when there is nothing to show: one plain sentence and the button or two that lead on.
// `alert` is for a list that could not be loaded.
export default function ListNote({ title, alert = false, children }) {
  return (
    <div role={alert ? 'alert' : 'status'} className={`animate-fade space-y-4 rounded-lg border px-4 py-12 text-center ${alert ? 'border-danger bg-danger-soft text-danger' : 'border-line bg-surface text-muted'}`}>
      <p className="text-base [overflow-wrap:anywhere]">{title}</p>
      {children && <div className="flex justify-center gap-2">{children}</div>}
    </div>
  );
}
