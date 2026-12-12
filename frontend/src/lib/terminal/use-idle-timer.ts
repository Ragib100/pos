"use client";

import { useEffect, useRef } from "react";

import { ACTIVITY_EVENTS } from "./screen-lock";

/** Calls `onIdle` after `ms` without keyboard, mouse or touch input, while `enabled`. */
export function useIdleTimer(ms: number, onIdle: () => void, enabled = true) {
  const onIdleRef = useRef(onIdle);
  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!enabled) return;
    let timer = window.setTimeout(() => onIdleRef.current(), ms);
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => onIdleRef.current(), ms);
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, restart, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, restart);
    };
  }, [ms, enabled]);
}
