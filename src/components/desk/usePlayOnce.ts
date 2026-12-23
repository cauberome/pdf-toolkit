import { RefObject, useCallback, useEffect, useRef, useState } from 'react';

const STAGGER_MS = 250;
let nextStartTime = 0;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Plays once when `ref` is first 60% visible. Objects that come into view
 * together stagger 250 ms apart via a shared `nextStartTime`; objects scrolled
 * into view later start right away.
 * `play` replays; it is ignored while already playing or under reduced motion.
 */
export function usePlayOnce(
  ref: RefObject<Element | null>,
): { playing: boolean; play: () => void; done: () => void } {
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const seenRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = useCallback(() => {
    if (prefersReducedMotion() || playingRef.current) return;
    playingRef.current = true;
    setPlaying(true);
  }, []);

  const done = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const node = ref.current;
    if (!node || seenRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6 && !seenRef.current) {
            seenRef.current = true;
            observer.disconnect();
            const now = Date.now();
            const startAt = Math.max(now, nextStartTime);
            nextStartTime = startAt + STAGGER_MS;
            const wait = startAt - now;
            if (wait > 0) {
              timerRef.current = setTimeout(() => {
                timerRef.current = null;
                start();
              }, wait);
            } else {
              start();
            }
            break;
          }
        }
      },
      { threshold: 0.6 },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [ref, start]);

  return { playing, play: start, done };
}
