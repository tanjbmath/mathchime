import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Settings2, X } from 'lucide-react';

type Props = { children: ReactNode; reducedMotion: boolean };

export function SettingsDrawer({ children, reducedMotion }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; y: number; offset: number } | null>(null);
  const slide = useRef<Animation | null>(null);
  const [expanded, setExpanded] = useState(false);

  function travel(el: HTMLDialogElement) {
    return Math.max(0, el.offsetHeight - (opener.current?.offsetHeight ?? 0));
  }

  function settle(open: boolean) {
    const el = sheet.current;
    if (!el) return;
    const visible = el.open || el.hasAttribute('data-preview');
    const current = visible ? getComputedStyle(el).transform : null;
    slide.current?.cancel();
    drag.current = null;
    if (open && !el.open) el.showModal();
    if (!open && !visible) return;
    const collapsed = `translateY(${travel(el)}px)`;
    const target = open ? 'translateY(0)' : collapsed;
    el.style.transform = target;
    setExpanded(open);
    el.toggleAttribute('data-closing', !open);
    const finish = () => {
      if (!open) el.close();
      el.removeAttribute('data-preview');
      el.removeAttribute('data-closing');
      el.style.transform = '';
      slide.current = null;
    };
    if (reducedMotion) {
      finish();
      return;
    }
    slide.current = el.animate(
      [{ transform: current ?? collapsed }, { transform: target }],
      { duration: open ? 280 : 210, easing: 'cubic-bezier(.2,.8,.25,1)' }
    );
    slide.current.onfinish = finish;
  }

  function endDrag(e: PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    const dy = e.clientY - gesture.y;
    if (e.type !== 'pointerup') settle(expanded);
    else if (Math.abs(dy) < 6) settle(!expanded);
    else settle(expanded ? dy < 36 : dy < -24);
  }

  const gripEvents = {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const el = sheet.current!;
      const offset = el.open ? el.getBoundingClientRect().bottom - window.innerHeight : 0;
      drag.current = { id: e.pointerId, y: e.clientY, offset };
    },
    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      const gesture = drag.current;
      const el = sheet.current;
      if (!el || !gesture || gesture.id !== e.pointerId) return;
      const dy = e.clientY - gesture.y;
      // Preview the closed dialog without making its opener inert mid-gesture.
      if (!el.open && !el.hasAttribute('data-preview')) {
        if (dy > -5) return;
        el.setAttribute('data-preview', '');
        gesture.offset = travel(el);
      }
      slide.current?.cancel();
      const offset = Math.min(travel(el), Math.max(0, gesture.offset + dy));
      el.style.transform = `translateY(${offset}px)`;
    },
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onLostPointerCapture(e: PointerEvent<HTMLButtonElement>) {
      if (e.target === e.currentTarget) endDrag(e);
    },
    // Pointer taps already settle on release. Keep keyboard and AT activation.
    onClick(e: React.MouseEvent<HTMLButtonElement>) {
      if (e.detail === 0) settle(!expanded);
    },
  };

  const grip = (
    <>
      <span className="home-handle" />
      <span><Settings2 size={16} aria-hidden="true" /> Settings</span>
    </>
  );

  return (
    <>
      <button ref={opener} type="button" className="home-grip home-opener"
        data-testid="settings-toggle" aria-expanded={expanded} aria-controls="game-settings"
        aria-haspopup="dialog" data-calm={reducedMotion} {...gripEvents}>
        {grip}
      </button>
      <dialog
        ref={sheet}
        id="game-settings"
        className="home-settings"
        aria-label="Settings"
        onCancel={e => { e.preventDefault(); settle(false); }}
        onClick={e => {
          if (e.target !== e.currentTarget) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (e.clientY < rect.top || e.clientX < rect.left || e.clientX > rect.right) settle(false);
        }}
      >
        <header>
          <button type="button" className="home-grip" aria-label="Collapse settings" {...gripEvents}>
            {grip}
          </button>
          <button type="button" className="home-close" aria-label="Close settings" onClick={() => settle(false)}>
            <X size={18} strokeWidth={3} aria-hidden="true" />
          </button>
        </header>
        {children}
      </dialog>
    </>
  );
}
