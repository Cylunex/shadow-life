import { useMemo, useRef, useState } from "react";
import { literalMatches } from "./list-tools.js";

export function ReaderText({ text }: { text: string }) {
  const [query, setQuery] = useState(""),
    [index, setIndex] = useState(0);
  const target = useRef<HTMLElement>(null);
  const located = useRef(false);
  const matches = useMemo(() => literalMatches(text, query), [text, query]);
  const offset = matches[index];
  function jump(delta: number) {
    if (!matches.length) return;
    located.current = true;
    setIndex((index + matches.length + delta) % matches.length);
    requestAnimationFrame(() => target.current?.scrollIntoView({ block: "center" }));
  }
  return (
    <div className="reader-body">
      <div className="reader-find">
        <input
          type="search"
          aria-label="查找当前正文"
          placeholder="查找当前正文"
          maxLength={160}
          value={query}
          onChange={(e) => {
            located.current = false;
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              jump(e.shiftKey ? -1 : located.current ? 1 : 0);
            }
            if (e.key === "Escape") {
              setQuery("");
              setIndex(0);
            }
          }}
        />
        {query.trim() && (
          <>
            <small role="status">{matches.length ? `${index + 1} / ${matches.length}` : "未找到"}</small>
            {matches.length > 0 && (
              <>
                <button type="button" className="secondary" onClick={() => jump(-1)}>
                  上一处
                </button>
                <button type="button" className="secondary" onClick={() => jump(0)}>
                  定位
                </button>
                <button type="button" className="secondary" onClick={() => jump(1)}>
                  下一处
                </button>
              </>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setQuery("");
                setIndex(0);
              }}
            >
              清除查找
            </button>
          </>
        )}
      </div>
      <pre>
        {offset === undefined ? (
          text
        ) : (
          <>
            {text.slice(0, offset)}
            <mark ref={target}>{text.slice(offset, offset + query.trim().length)}</mark>
            {text.slice(offset + query.trim().length)}
          </>
        )}
      </pre>
    </div>
  );
}
