import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { humanise } from '../api/format';
import { useAssets, useCreateFault, useStations } from '../api/queries';
import { SEVERITIES } from '../api/types';
import {
  DESCRIPTION_MAX,
  REPORT_FIELDS,
  reportFaultSchema,
  type ReportField,
} from './reportFault.schema';

type FieldErrors = Partial<Record<ReportField, string>>;

const isReportField = (path: string): path is ReportField =>
  (REPORT_FIELDS as readonly string[]).includes(path);

export function ReportFaultPage() {
  const navigate = useNavigate();
  const assets = useAssets();
  const stations = useStations();
  const createFault = useCreateFault();

  const [values, setValues] = useState({ assetId: '', severity: '', description: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const submitting = useRef(false); // blocks a second click before React re-renders

  const set = (field: ReportField, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  // Assets grouped by station, stations in name order.
  const groups = (stations.data ?? [])
    .map((s) => ({ station: s, assets: (assets.data ?? []).filter((a) => a.stationCode === s.code) }))
    .filter((g) => g.assets.length > 0)
    .sort((a, b) => a.station.name.localeCompare(b.station.name));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    setFormError(null);

    const parsed = reportFaultSchema.safeParse(values);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0]);
        if (isReportField(field) && !next[field]) next[field] = issue.message;
      }
      setErrors(next);
      return;
    }

    submitting.current = true;
    createFault.mutate(parsed.data, {
      onSuccess: (detail) => navigate(`/faults/${detail.fault.id}`),
      onError: (err) => {
        if (err instanceof ApiError && err.status === 400 && err.errors) {
          // Map server field errors back onto the fields.
          const next: FieldErrors = {};
          const other: string[] = [];
          for (const fe of err.errors) {
            if (isReportField(fe.path)) next[fe.path] = fe.message;
            else other.push(fe.message);
          }
          setErrors(next);
          if (other.length > 0) setFormError(other.join(' '));
        } else {
          setFormError(err.message);
        }
      },
      onSettled: () => {
        submitting.current = false;
      },
    });
  };

  const length = values.description.trim().length;

  return (
    <section>
      <div className="page-head">
        <h2>Report fault</h2>
        <Link to="/faults">Cancel</Link>
      </div>

      {(assets.isError || stations.isError) && (
        <p className="state error" role="alert">
          Could not load assets. Please refresh the page.
        </p>
      )}

      <form className="form" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="assetId">Asset</label>
          <select
            id="assetId"
            value={values.assetId}
            onChange={(e) => set('assetId', e.target.value)}
            aria-invalid={Boolean(errors.assetId)}
            disabled={assets.isPending || stations.isPending}
          >
            <option value="">{assets.isPending ? 'Loading assets…' : 'Select an asset'}</option>
            {groups.map((g) => (
              <optgroup key={g.station.code} label={g.station.name}>
                {g.assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — {a.description}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {errors.assetId && <p className="field-error">{errors.assetId}</p>}
        </div>

        <div className="field">
          <label htmlFor="severity">Severity</label>
          <select
            id="severity"
            value={values.severity}
            onChange={(e) => set('severity', e.target.value)}
            aria-invalid={Boolean(errors.severity)}
          >
            <option value="">Select a severity</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {humanise(s)}
              </option>
            ))}
          </select>
          {errors.severity && <p className="field-error">{errors.severity}</p>}
        </div>

        <div className="field">
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            rows={6}
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            aria-invalid={Boolean(errors.description)}
          />
          <div className="field-meta">
            {errors.description ? <p className="field-error">{errors.description}</p> : <span />}
            <span className={length > DESCRIPTION_MAX ? 'counter over' : 'counter'}>
              {length} / {DESCRIPTION_MAX}
            </span>
          </div>
        </div>

        {formError && (
          <p className="field-error" role="alert">
            {formError}
          </p>
        )}

        <button className="primary" type="submit" disabled={createFault.isPending}>
          {createFault.isPending ? 'Submitting…' : 'Submit report'}
        </button>
      </form>
    </section>
  );
}
