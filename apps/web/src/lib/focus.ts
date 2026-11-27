import { useEffect, useRef } from "react";

/** Moves keyboard/screen-reader focus to the element when a screen mounts. */
export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
