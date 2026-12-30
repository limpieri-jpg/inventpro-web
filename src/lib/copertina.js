// Immagine di copertina dei report: una per procedura, nello stesso archivio privato delle foto
import { supabase } from './supabase'
import { urlFirmato } from './foto'

const BUCKET = 'foto-inventario'
const LATO_MAX = 1800

const elenco = async (procId) => {
  const { data, error } = await supabase.storage.from(BUCKET).list(`${procId}/copertina`)
  if (error) throw error
  return (data || []).filter(f => f.id !== null).map(f => f.name).sort()   // il nome inizia con la data: l'ultimo è il più recente
}

// { url, repertorio } oppure null
export async function leggiCopertina(procId) {
  const nome = (await elenco(procId)).pop()
  return nome ? { url: await urlFirmato(`${procId}/copertina/${nome}`), repertorio: nome.includes('_repertorio') } : null
}

const riduci = (file) => new Promise((ok, ko) => {
  const img = new Image(), src = URL.createObjectURL(file)
  img.onload = () => {
    URL.revokeObjectURL(src)
    const s = Math.min(1, LATO_MAX / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
    c.toBlob(b => b ? ok(b) : ko(new Error('immagine non leggibile')), 'image/jpeg', 0.88)
  }
  img.onerror = () => { URL.revokeObjectURL(src); ko(new Error('immagine non leggibile')) }
  img.src = src
})

export async function salvaCopertina(procId, file, repertorio) {
  const blob = await riduci(file)
  const vecchie = await elenco(procId)
  const nome = `${Date.now()}${repertorio ? '_repertorio' : ''}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(`${procId}/copertina/${nome}`, blob, { contentType: 'image/jpeg' })
  if (error) throw error
  if (vecchie.length) await supabase.storage.from(BUCKET).remove(vecchie.map(n => `${procId}/copertina/${n}`))
}

export async function togliCopertina(procId) {
  const nomi = await elenco(procId)
  if (!nomi.length) return
  const { error } = await supabase.storage.from(BUCKET).remove(nomi.map(n => `${procId}/copertina/${n}`))
  if (error) throw error
}
