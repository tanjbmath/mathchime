import { useLayoutEffect, useRef, type PointerEvent, type WheelEvent } from 'react';
import { GAME_MODES, type GameMode } from '../game/types';

type Drag = { id: number; x: number; y: number; dragging: boolean };

export function useModeCarousel(mode: GameMode, select: (mode: GameMode) => void, reduced: boolean) {
  const track = useRef<HTMLDivElement>(null);
  const previous = useRef(mode);
  const pointer = useRef<Drag | null>(null);
  const wheel = useRef({ time: 0, distance: 0, handled: false });
  const index = GAME_MODES.indexOf(mode);
  const prevMode = GAME_MODES[(index + GAME_MODES.length - 1) % GAME_MODES.length];
  const nextMode = GAME_MODES[(index + 1) % GAME_MODES.length];

  // Keep all mode canvases mounted. A rightward drag reveals the next mode
  // from the left, including Beat Tap as the neighbour of the last mode.
  const slideStyle = (slide: GameMode) => ({
    transform: `translateX(${slide === mode ? 0 : slide === nextMode ? -100 : 100}%)`,
    visibility:
      slide === mode || slide === prevMode || slide === nextMode
        ? ('visible' as const)
        : ('hidden' as const),
  });

  function settle(shift: number) {
    const el = track.current;
    if (!el) return;
    const offset = el.style.transform;
    el.style.transform = '';
    el.getAnimations().forEach(animation => animation.cancel());
    if (!reduced && (shift || offset)) {
      el.animate(
        [{ transform: `translateX(${shift}%) ${offset}` }, { transform: 'translateX(0)' }],
        { duration: 240, easing: 'cubic-bezier(.2,.8,.25,1)' }
      );
    }
  }

  // Recenter before paint, preserving the distance already dragged. This also
  // handles a selection made via keyboard, arrows, dots or the settings sheet.
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = mode;
    pointer.current = null;
    settle(from === mode ? 0 : from === prevMode ? -100 : 100);
  }, [mode, reduced]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.isPrimary && e.button === 0) {
      pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
    }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = pointer.current;
    const el = track.current;
    if (!drag || drag.id !== e.pointerId || !el) return;
    const dx = e.clientX - drag.x;
    if (!drag.dragging) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(e.clientY - drag.y) * 1.25) return;
      drag.dragging = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      el.getAnimations().forEach(animation => animation.cancel());
    }
    const width = el.clientWidth;
    el.style.transform = `translateX(${Math.max(-width, Math.min(width, dx))}px)`;
  }

  function finishSwipe(e: PointerEvent<HTMLDivElement>) {
    if (e.type === 'lostpointercapture' && e.target !== e.currentTarget) return;
    const drag = pointer.current;
    if (!drag || drag.id !== e.pointerId) return;
    pointer.current = null;
    const dx = e.clientX - drag.x;
    if (e.type === 'pointerup' && Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(e.clientY - drag.y)) {
      select(dx > 0 ? nextMode : prevMode);
    } else if (drag.dragging) {
      settle(0);
    }
  }

  // A trackpad flick can deliver many momentum events after the fingers lift.
  function onWheel(e: WheelEvent<HTMLDivElement>) {
    if (pointer.current || e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const gesture = wheel.current;
    if (e.timeStamp - gesture.time > 150 || gesture.distance * e.deltaX < 0) {
      gesture.distance = 0;
      gesture.handled = false;
    }
    gesture.time = e.timeStamp;
    gesture.distance += e.deltaX;
    if (!gesture.handled && Math.abs(gesture.distance) >= 40) {
      gesture.handled = true;
      select(gesture.distance > 0 ? nextMode : prevMode);
    }
  }

  return {
    track, slideStyle, prevMode, nextMode,
    events: {
      onPointerDown, onPointerMove, onPointerUp: finishSwipe,
      onPointerCancel: finishSwipe, onLostPointerCapture: finishSwipe, onWheel,
    },
  };
}
