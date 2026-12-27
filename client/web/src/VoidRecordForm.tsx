import { useState, type FormEvent } from "react";

export function VoidRecordForm({
  label,
  onVoid,
}: {
  label: string;
  onVoid: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !reason.trim()) return;
    setPending(true);
    setError(undefined);
    try {
      await onVoid(reason.trim());
      setReason("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "作废失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <details>
      <summary>{label}</summary>
      <form className="compact-form" aria-label={label} onSubmit={submit}>
        <label>
          作废原因
          <input
            required
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="inline-error">
            {error}
          </p>
        )}
        <button type="submit" className="secondary" disabled={pending || !reason.trim()}>
          {pending ? "正在作废…" : "确认作废"}
        </button>
      </form>
    </details>
  );
}
