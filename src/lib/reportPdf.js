// Report fotografico di un lotto in PDF, per la pubblicazione: nessun valore di stima, note solo se richieste
import { jsPDF } from 'jspdf'
import { fmtTipo } from './tipo'

const LIMITE = 7.5 * 1024 * 1024     // astemagazine accetta allegati fino a 8 MB

// I caratteri standard del PDF coprono solo il latino: sostituisce virgolette e trattini tipografici
const txt = (s) => String(s ?? '').replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...')
  .replace(/\u20ac/g, 'Euro').replace(/[\u2022\u00a0]/g, ' ').replace(/[^\n\x20-\x7e\u00a1-\u00ff]/g, '')

const riduci = async (blob, lato, qualita) => {
  const img = await createImageBitmap(blob)
  const k = Math.min(1, lato / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); img.close?.()
  return { dati: c.toDataURL('image/jpeg', qualita), w: c.width, h: c.height }
}

const componi = async ({ proc, lotto, esperimento, articoli, fotoDi, logo, studio, conNote }, lato, qualita) => {
  const d = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const M = 15, L = 180, FONDO = 278
  let y = M
  const scrivi = (t, { size = 10, bold = false, center = false, gap = 1.5, color = 34 } = {}) => {
    if (!t) return
    d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(color)
    const h = size * 0.42
    for (const r of d.splitTextToSize(txt(t), L)) {
      if (y + h > FONDO) { d.addPage(); y = M; d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(color) }
      d.text(r, center ? 105 : M, y + h, center ? { align: 'center' } : undefined); y += h + 0.6
    }
    y += gap
  }
  if (logo) { try { const p = d.getImageProperties(logo), k = Math.min(55 / p.width, 20 / p.height); d.addImage(logo, 105 - p.width * k / 2, y, p.width * k, p.height * k); y += p.height * k + 6 } catch { /* logo non leggibile: si prosegue senza */ } }
  scrivi('REPORT FOTOGRAFICO', { size: 17, bold: true, center: true, gap: 2 })
  scrivi(`Tribunale di ${proc.tribunale || ''} - ${fmtTipo(proc.tipo)} n. ${[proc.num, proc.anno].filter(Boolean).join('/')}`, { center: true, gap: 1 })
  scrivi(proc.nome, { center: true, bold: true, gap: 2 })
  scrivi(lotto, { size: 13, bold: true, center: true, gap: 1 })
  scrivi(`${esperimento}° esperimento di vendita`, { center: true, gap: 5 })
  for (let i = 0; i < articoli.length; i++) {
    const a = articoli[i]
    if (y > 225) { d.addPage(); y = M }
    d.setDrawColor(160); d.line(M, y, M + L, y); y += 3
    scrivi(`${i + 1}. ${a.desc_breve || 'Bene ' + (i + 1)}`, { size: 11.5, bold: true, gap: 0.5 })
    scrivi([`Quantità: ${a.qta || 1}`, a.marca && 'Marca: ' + a.marca, a.modello && 'Modello: ' + a.modello, a.matricola && 'Matricola: ' + a.matricola, a.anno_prod && 'Anno: ' + a.anno_prod, a.stato && 'Stato: ' + a.stato].filter(Boolean).join('   '), { size: 9.5, color: 70 })
    if (a.desc_estesa) scrivi(a.desc_estesa, { size: 9.5 })
    if (conNote && a.note) scrivi('Note: ' + a.note, { size: 9.5 })
    const foto = fotoDi(a.id); const W = 87, H = 66
    for (let k = 0; k < foto.length; k += 2) {
      const coppia = await Promise.all(foto.slice(k, k + 2).map(f => riduci(f, lato, qualita)))
      const mis = coppia.map(f => { const s = Math.min(W / f.w, H / f.h); return { ...f, lw: f.w * s, lh: f.h * s } })
      const h = Math.max(...mis.map(m => m.lh))
      if (y + h > FONDO) { d.addPage(); y = M }
      mis.forEach((m, j) => d.addImage(m.dati, 'JPEG', M + j * (W + 6), y, m.lw, m.lh)); y += h + 4
    }
    if (!foto.length) scrivi('Fotografia non disponibile', { size: 9, color: 110 })
    y += 2
  }
  const n = d.getNumberOfPages()
  for (let p = 1; p <= n; p++) { d.setPage(p); d.setFont('helvetica', 'normal'); d.setFontSize(8); d.setTextColor(110); d.text(txt(studio), M, 289); d.text(`${p} di ${n}`, M + L, 289, { align: 'right' }) }
  return d.output('blob')
}

export async function reportFotograficoLotto(dati) {
  let b
  for (const [lato, q] of [[1000, 0.75], [760, 0.65], [560, 0.55], [420, 0.45]]) { b = await componi(dati, lato, q); if (b.size <= LIMITE) return b }
  throw new Error('report fotografico oltre 8 MB: dividi il lotto o riduci le foto')
}
