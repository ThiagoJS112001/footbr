import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import market from './Market.module.css';

export function MarketDrawer({ title, subtitle, icon, closeLabel = 'Fechar detalhes', onClose, children }: {
  title: string; subtitle?: string; icon?: ReactNode; closeLabel?: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      if (element.open) element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog ref={dialog} className={`${views.clubDialog} ${views.marketDetails} ${market.drawer}`} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header className={views.clubDialogHeader}>
      <div className={views.marketIdentity}>{icon}<div><h2 id={titleId}>{title}</h2>{subtitle && <small>{subtitle}</small>}</div></div>
      <button type="button" className={styles.secondaryButton} aria-label={closeLabel} onClick={onClose}><Icon name="close" size={18} /></button>
    </header>
    {children}
  </dialog>;
}
