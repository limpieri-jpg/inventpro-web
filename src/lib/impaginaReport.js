// Impaginazione del report fotografico: foto sempre intere, più grandi quando sono poche
export const isImmobile = (a) => (a.tipologia_siecic || '').toUpperCase().includes('IMMOBILE')

// Colonne e altezza massima (mm) delle foto, secondo quante sono nella scheda
export const griglia = (n) => n <= 1 ? { col: 1, h: 62 } : n === 2 ? { col: 2, h: 62 } : n === 3 ? { col: 3, h: 56 }
  : n <= 6 ? { col: 2, h: n <= 4 ? 78 : 54 } : n <= 9 ? { col: 3, h: 52 } : { col: 4, h: 38 }

// Due beni per pagina; chi ha più di 3 foto ha una pagina tutta sua. Restituisce gli indici di ogni pagina.
export function pagine(numFoto) {
  const out = []
  let aperta = null
  numFoto.forEach((n, i) => {
    if (n > 3) { out.push([i]); aperta = null }
    else if (aperta) { aperta.push(i); aperta = null }
    else { aperta = [i]; out.push(aperta) }
  })
  return out
}
