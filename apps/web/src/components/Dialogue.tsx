import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./ui.js";

/**
 * RPG-style dialogue box for STORY ONLY. Rules (CLAUDE.md §7):
 * - Proof (keys, hashes, ledger/chain responses, curve parameters) never goes in here;
 *   it lives in always-visible panels, so nothing provable is behind a click.
 * - "show all" reveals every line and is remembered for the rest of the visit.
 * - Keyboard: the next button (Enter/Space), or → anywhere on the page.
 * - Actions on the screen are never blocked by unread lines.
 */

const STORAGE_KEY = "qday.story.showAll";

interface StoryState {
  showAll: boolean;
  setShowAll: (v: boolean) => void;
}

const StoryCtx = createContext<StoryState>({ showAll: false, setShowAll: () => {} });

function readShowAll(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function StoryProvider({ children }: { children: ReactNode }) {
  const [showAll, setShowAllState] = useState(readShowAll);
  const setShowAll = (v: boolean) => {
    setShowAllState(v);
    try {
      sessionStorage.setItem(STORAGE_KEY, v ? "1" : "0");
    } catch {
      /* storage blocked: preference lasts for this page only */
    }
  };
  return <StoryCtx.Provider value={{ showAll, setShowAll }}>{children}</StoryCtx.Provider>;
}

/** Give it a `key` that changes per step so it restarts at line 1. */
export function Dialogue({ lines, speaker = "guide" }: { lines: ReactNode[]; speaker?: string }) {
  const { showAll, setShowAll } = useContext(StoryCtx);
  const [shown, setShown] = useState(showAll ? lines.length : 1);
  const visible = showAll ? lines.length : Math.min(shown, lines.length);
  const more = visible < lines.length;
  const boxRef = useRef<HTMLElement>(null);
  const focusBoxWhenDone = useRef(false);

  useEffect(() => {
    // The controls vanish after the last line; keep keyboard focus in the box instead of losing it.
    if (!more && focusBoxWhenDone.current) boxRef.current?.focus();
  }, [more]);

  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      setShown((s) => s + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);

  return (
    <section ref={boxRef} tabIndex={-1} className="dialogue box" aria-label={`${speaker} says`}>
      <span className="dialogue__speaker" aria-hidden="true">
        {speaker}
      </span>
      <ul className="dialogue__lines" aria-live="polite">
        {lines.slice(0, visible).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      {more && (
        <div className="dialogue__controls">
          <span className="dialogue__hint" aria-hidden="true">
            {visible}/{lines.length} · press →
          </span>
          <Button
            small
            onClick={() => {
              focusBoxWhenDone.current = true;
              setShowAll(true);
            }}
          >
            show all
          </Button>
          <Button small arrow="blink" onClick={() => {
              focusBoxWhenDone.current = true;
              setShown(visible + 1);
            }} aria-label="next line">
            next
          </Button>
        </div>
      )}
    </section>
  );
}
