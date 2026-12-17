import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { humanise } from '../api/format';
import { useChangeStatus } from '../api/queries';
import type { AllowedTransition, FaultDetail, Status } from '../api/types';

// Button wording only. Which buttons exist comes from the server's allowedTransitions.
function actionLabel(from: Status, to: Status): string {
  if (from === 'RESOLVED' && to === 'IN_PROGRESS') return 'Reopen';
  if (to === 'ASSIGNED') return 'Assign to me';
  if (to === 'IN_PROGRESS') return 'Start work';
  if (to === 'RESOLVED') return 'Mark resolved';
  if (to === 'CLOSED') return 'Close';
  return humanise(to);
}

interface Props {
  detail: FaultDetail;
  /** Called with the latest state when the server answers 409. */
  onConflict: (current: FaultDetail) => void;
  onSuccess: () => void;
}

export function ActionPanel({ detail, onConflict, onSuccess }: Props) {
  const { fault, allowedTransitions } = detail;
  const change = useChangeStatus(fault.id);
  const [picked, setPicked] = useState<AllowedTransition | null>(null);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  // If fresh data no longer allows the picked action, ignore it rather than show a stale form.
  const selected =
    picked && allowedTransitions.some((t) => t.to === picked.to) ? picked : null;
  const setSelected = setPicked;

  if (allowedTransitions.length === 0) return null;

  const reset = () => {
    setPicked(null);
    setText('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!selected || change.isPending) return;
    const value = text.trim();
    if (selected.requiresReason && !value) {
      setMessage('A reason is required.');
      return;
    }
    setMessage(null);

    change.mutate(
      {
        to: selected.to,
        version: fault.version, // the version this screen was showing
        ...(selected.requiresReason ? { reason: value } : value ? { note: value } : {}),
      },
      {
        onSuccess: () => {
          reset();
          onSuccess();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409 && err.current) {
            reset();
            onConflict(err.current);
          } else {
            setMessage(err.message); // e.g. 422: the server's explanation
          }
        },
      },
    );
  };

  return (
    <div className="actions">
      <div className="action-buttons">
        {allowedTransitions.map((t) => (
          <button
            key={t.to}
            className={selected?.to === t.to ? 'primary' : undefined}
            disabled={change.isPending}
            onClick={() => {
              setSelected(t);
              setMessage(null);
            }}
          >
            {actionLabel(fault.status, t.to)}
          </button>
        ))}
      </div>

      {selected && (
        <form className="action-form" onSubmit={submit}>
          <label htmlFor="action-text">
            {selected.requiresReason ? 'Reason (required)' : 'Note (optional)'}
          </label>
          <textarea
            id="action-text"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={selected.requiresReason && Boolean(message)}
          />
          <div className="action-buttons">
            <button className="primary" type="submit" disabled={change.isPending}>
              {change.isPending ? 'Saving…' : `Confirm: ${actionLabel(fault.status, selected.to)}`}
            </button>
            <button type="button" onClick={reset} disabled={change.isPending}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {message && (
        <p className="field-error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
