import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { NOTE_MAX } from "../../shared/types";

type Props = { employee: string; saved: string; onSave: (text: string) => Promise<void> };

/**
 * Calibration notes for one person. Saves after a short pause in typing and on leaving the box, one
 * write at a time; text typed during a write is saved right after it. While the box has focus or unsaved
 * text, polling never overwrites it. Unsaved text is also saved when the box goes away (a date change).
 */
export function NoteBox({ employee, saved, onSave }: Props) {
  const [text, setText] = useState(saved);
  const ref = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(saved);
  const dirty = useRef(false);
  const focused = useRef(false);
  const busy = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(onSave);
  save.current = onSave;

  useEffect(() => {
    if (!dirty.current && !focused.current) {
      latest.current = saved;
      setText(saved);
    }
  }, [saved]);

  // Grow to fit the text.
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [text]);

  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    const t = latest.current;
    try {
      await save.current(t);
      if (latest.current === t) dirty.current = false;
    } catch {
      // The status line already says the save failed; the text stays unsaved and is retried on the next edit.
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void flush();
      }
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => void flushRef.current(), []);

  return (
    <textarea
      ref={ref}
      className="notebox"
      rows={1}
      maxLength={NOTE_MAX}
      value={text}
      placeholder={`Calibration notes for ${employee}`}
      aria-label={`Calibration notes for ${employee}`}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        void flush();
      }}
      onChange={(e) => {
        setText(e.target.value);
        latest.current = e.target.value;
        dirty.current = true;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), 800);
      }}
    />
  );
}
