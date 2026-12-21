import { create } from 'zustand'

/**
 * Bozze degli articoli in compilazione.
 * I dati vivono qui (e in sessionStorage), non nella finestra dell'articolo:
 * cambiando pagina, chiudendo la finestra o ricaricando, non si perde nulla.
 */
const KEY = 'ip_bozze_articoli'
const leggi = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') } catch { return {} } }
const scrivi = (bozze) => {
  try {
    const out = {}
    for (const [k, b] of Object.entries(bozze)) {
      if (b.modificata) out[k] = { ...b, uploading: false, analyzing: false }
    }
    sessionStorage.setItem(KEY, JSON.stringify(out))
  } catch { /* spazio esaurito o storage non disponibile */ }
}

export const chiaveBozza = (procId, articoloId) => `${procId}:${articoloId || 'nuovo'}`

export const useBozze = create((set, get) => ({
  bozze: leggi(),

  // Crea la bozza se non esiste già
  apri: (k, iniziale) => {
    const v = get().bozze
    const bozze = { ...v, [k]: v[k]
      ? { ...v[k], aperta: true }
      : { ...iniziale, token: Date.now() + Math.random().toString(36), modificata: false, aperta: true } }
    set({ bozze }); scrivi(bozze)
  },

  // Il token evita che un caricamento foto o un'analisi AI in ritardo
  // finiscano in una bozza diversa da quella che li ha avviati
  aggiorna: (k, token, fn) => {
    const b = get().bozze[k]
    if (!b || b.token !== token) return
    const bozze = { ...get().bozze, [k]: { ...b, ...fn(b) } }
    set({ bozze }); scrivi(bozze)
  },

  // Chiusura con la X: la bozza resta solo se contiene modifiche
  chiudi: (k) => {
    const { [k]: b, ...resto } = get().bozze
    if (!b) return
    const bozze = b.modificata ? { ...resto, [k]: { ...b, aperta: false } } : resto
    set({ bozze }); scrivi(bozze)
  },

  elimina: (k) => {
    const { [k]: _, ...bozze } = get().bozze
    set({ bozze }); scrivi(bozze)
  },

  // Bozza rimasta aperta per questa procedura (dopo un cambio pagina)
  daRiaprire: (procId) => Object.entries(get().bozze)
    .find(([k, b]) => k.startsWith(procId + ':') && b.modificata && b.aperta)?.[1] || null,

  svuota: () => { set({ bozze: {} }); scrivi({}) },
}))
