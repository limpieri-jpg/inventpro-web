/**
 * Alcune procedure importate hanno il tipo salvato come "liquidazione_giudiziale":
 * lo riporta alla forma usata nell'app e nei documenti ("Liquidazione Giudiziale").
 */
export const fmtTipo = (t) => (t || '').includes('_')
  ? t.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  : (t || '')

export const normProc = (p) => p ? { ...p, tipo: fmtTipo(p.tipo) } : p
