// Foto private: nel database resta l'indirizzo pubblico storico (usato come identificativo),
// ma per mostrarle o scaricarle si usano indirizzi firmati e temporanei.
import { supabase } from './supabase'

const BUCKET = 'foto-inventario'
const MARK = '/storage/v1/object/public/' + BUCKET + '/'
const DURATA = 12 * 3600            // validità di un indirizzo firmato: 12 ore
const cache = new Map()             // percorso -> { url, scade }

const percorsoDa = (u) => {
  if (typeof u !== 'string') return null
  const i = u.indexOf(MARK)
  if (i < 0) return null
  try { return decodeURIComponent(u.slice(i + MARK.length).split('?')[0]) } catch { return null }
}

const pareJson = (s) => (s.startsWith('[') || s.startsWith('{')) && s.includes(MARK)

// Sostituisce, in qualsiasi struttura di dati, gli indirizzi pubblici delle foto con indirizzi firmati
export async function firmaFoto(dati) {
  const percorsi = new Set()
  const visita = (v) => {
    if (typeof v === 'string') {
      const p = percorsoDa(v)
      if (p) percorsi.add(p)
      else if (pareJson(v)) { try { visita(JSON.parse(v)) } catch {} }
    } else if (Array.isArray(v)) v.forEach(visita)
    else if (v && typeof v === 'object') Object.values(v).forEach(visita)
  }
  visita(dati)
  const ora = Date.now()
  const mancanti = [...percorsi].filter(p => !(cache.get(p)?.scade > ora + 10 * 60 * 1000))
  for (let i = 0; i < mancanti.length; i += 100) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(mancanti.slice(i, i + 100), DURATA)
    ;(data || []).forEach(d => { if (d?.signedUrl && d.path) cache.set(d.path, { url: d.signedUrl, scade: ora + DURATA * 1000 }) })
  }
  const sost = (v) => {
    if (typeof v === 'string') {
      const p = percorsoDa(v)
      if (p) return cache.get(p)?.url || v
      if (pareJson(v)) { try { return JSON.stringify(sost(JSON.parse(v))) } catch {} }
      return v
    }
    if (Array.isArray(v)) return v.map(sost)
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = sost(v[k]); return o }
    return v
  }
  return sost(dati)
}

// Indirizzo firmato di un singolo file, dal percorso nello storage
export async function urlFirmato(percorso) {
  const pub = supabase.storage.from(BUCKET).getPublicUrl(percorso).data.publicUrl
  return (await firmaFoto([pub]))[0]
}
