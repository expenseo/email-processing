import { useLayoutEffect, useRef } from "preact/hooks";

const DIGITS = Array.from({ length: 10 }, (_, digit) => <span key={digit}>{digit}</span>);

/** An amount whose digits roll to their new value. */
export function Roll({ text }: { text: string }) {
  const digits = text.replace(/\D/g, "").length;
  let index = 0;
  return (
    <span class="roll">
      <span class="hidden">{text}</span>
      <span aria-hidden="true">
        {[...text].map((char, place) => {
          // Counted from the end, so that a longer number keeps its places.
          const key = text.length - place;
          return /\d/.test(char)
            ? <span key={key} class="dig" style={`--d:${char};--i:${Math.min(index++, digits)}`}><i>0</i><b>{DIGITS}</b></span>
            : <span key={key}>{char}</span>;
        })}
      </span>
    </span>
  );
}

/** Marks the chosen button of its parent, and slides to the next one. */
export function Pill({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const place = () => {
    const pill = ref.current!;
    const chosen = pill.parentElement!.querySelector<HTMLElement>("[aria-current=page], [aria-pressed=true]");
    pill.style.opacity = chosen ? "1" : "0";
    if (!chosen) return;
    pill.style.width = `${chosen.offsetWidth}px`;
    pill.style.height = `${chosen.offsetHeight}px`;
    pill.style.transform = `translate(${chosen.offsetLeft}px, ${chosen.offsetTop}px)`;
  };
  useLayoutEffect(place, [value]);
  useLayoutEffect(() => {
    const pill = ref.current!;
    // Sizes that change by themselves, as when the phone turns, do not slide.
    const observer = new ResizeObserver(() => {
      pill.classList.add("still");
      place();
      void pill.offsetWidth;
      pill.classList.remove("still");
    });
    observer.observe(pill.parentElement!);
    return () => observer.disconnect();
  }, []);
  return <span ref={ref} class="pill still" aria-hidden="true" />;
}
