import { useState } from "react";

export function CopyList({ label, lines, disabled }: { label: string; lines: string[]; disabled: boolean }) {
  const text = lines.join("\n");
  const [result, setResult] = useState<{ text: string; copied: boolean }>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ text, copied: true });
    } catch {
      setResult({ text, copied: false });
    }
  }
  if (!text) return null;
  return (
    <div className="copy-list">
      <button className="secondary" type="button" disabled={disabled} onClick={() => void copy()}>
        {label}（{lines.length}）
      </button>
      {result?.text === text &&
        (result.copied ? (
          <small role="status">已复制 {lines.length} 项</small>
        ) : (
          <label>
            请手动复制
            <textarea readOnly rows={4} value={text} onFocus={(event) => event.target.select()} />
          </label>
        ))}
    </div>
  );
}
