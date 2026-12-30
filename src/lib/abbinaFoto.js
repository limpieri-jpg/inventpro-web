// Abbina i file di un caricamento multiplo agli articoli, tramite il numero:
//   file "012_Macchina.jpg"      -> articolo la cui nota inizia con "Foto n. 12"
//   file "IMM_03_Brivio.jpg"     -> articolo la cui nota inizia con "Immagine IMM_03"
// Conta solo l'inizio della nota: un richiamo a un'altra foto più avanti nel testo non abbina.

export const chiaveFile = (nome) => {
  const imm = /^IMM_(\d+)(?!\d)/i.exec(nome)
  if (imm) return 'IMM' + Number(imm[1])
  const num = /^(\d{1,4})(?=[_\-. ])/.exec(nome)
  return num ? 'N' + Number(num[1]) : null
}

export const chiaveNota = (nota) => {
  const imm = /^\s*Immagine\s+IMM_(\d+)/i.exec(nota || '')
  if (imm) return 'IMM' + Number(imm[1])
  const num = /^\s*Foto\s+n\.?\s*(\d+)/i.exec(nota || '')
  return num ? 'N' + Number(num[1]) : null
}

// Nome ripulito, usato in coda al percorso: permette di riconoscere un file già caricato
export const nomePulito = (nome) => nome.normalize('NFKD').replace(/[^\w.-]+/g, '_')

/**
 * @param {File[]} files
 * @param {{id, desc_breve, note}[]} articoli
 * @param {{articolo_id, storage_path}[]} fotoPresenti
 */
export function abbinaFoto(files, articoli, fotoPresenti = []) {
  const perChiave = {}
  for (const a of articoli) {
    const k = chiaveNota(a.note)
    if (k) (perChiave[k] = perChiave[k] || []).push(a)
  }
  const presenti = {}
  for (const f of fotoPresenti) (presenti[f.articolo_id] = presenti[f.articolo_id] || []).push(f.storage_path || '')

  const daCaricare = [], scartati = [], visti = new Set()
  for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }))) {
    const scarta = (motivo) => scartati.push({ nome: file.name, motivo })
    const k = chiaveFile(file.name)
    if (!k) { scarta('il nome non inizia con un numero'); continue }
    const trovati = perChiave[k] || []
    if (!trovati.length) { scarta('nessun articolo con questo numero nelle note'); continue }
    if (trovati.length > 1) { scarta('più articoli con lo stesso numero nelle note'); continue }
    const articolo = trovati[0]
    const nome = nomePulito(file.name)
    if ((presenti[articolo.id] || []).some(p => p.endsWith('__' + nome))) { scarta('già caricata'); continue }
    if (visti.has(articolo.id + nome)) { scarta('selezionata due volte'); continue }
    visti.add(articolo.id + nome)
    daCaricare.push({ file, articolo, nome })
  }
  const coperti = new Set([...daCaricare.map(x => x.articolo.id), ...Object.keys(presenti)])
  return { daCaricare, scartati, senzaFoto: articoli.filter(a => !coperti.has(a.id)) }
}
