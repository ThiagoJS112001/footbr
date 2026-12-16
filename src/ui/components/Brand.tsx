import styles from '../App.module.css';

export function Brand() {
  return <div className={styles.brand} aria-label="FootBR · Manager de Futebol">
    <img className={styles.brandMark} src="/footbr-logo.png" width="53" height="58" alt="" />
    <span className={styles.brandCopy}><strong>Foot<span>BR</span></strong><small>Manager de Futebol</small></span>
  </div>;
}
