import { useEffect, useRef } from 'react';
import MemberProfile from './MemberProfile';
import type { GroupData } from '../lib/store';
import type { Member } from '../types';

type Props = {
  member: Member;
  data: GroupData;
  meId: string;
  onClose: () => void;
};

/** Profil public d'un membre, en plein écran par-dessus l'écran en cours. */
export default function MemberSheet({ member, data, meId, onClose }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  // Le focus entre dans la fiche, Tab y reste, Échap ferme, et le focus revient au bouton d'origine.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    backRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = sheetRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => !el.hasAttribute('disabled'));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const inside = active !== null && root.contains(active);
      if (event.shiftKey) {
        if (active === first || !inside) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !inside) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      className="member-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Profil de ${member.name}`}
      ref={sheetRef}
      onTouchStart={(event) => {
        const t = event.touches[0];
        if (t) touchRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(event) => {
        const start = touchRef.current;
        touchRef.current = null;
        const t = event.changedTouches[0];
        if (!start || !t) return;
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        // Glisser vers le bas ferme la fiche.
        if (dy > 80 && Math.abs(dy) > Math.abs(dx) * 1.5) onClose();
      }}
    >
      <div className="sheet">
        <header className="sheet-head">
          <button type="button" className="back" ref={backRef} onClick={onClose}>
            ← Retour
          </button>
          <strong className="sheet-title">Profil</strong>
          <span className="sheet-spacer" />
        </header>
        <div className="sheet-body">
          <MemberProfile member={member} data={data} meId={meId} />
        </div>
      </div>
    </div>
  );
}
