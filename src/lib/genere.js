/**
 * Determina il genere grammaticale dal codice fiscale italiano.
 * I caratteri 9-10 (posizioni 9 e 10, base 0) rappresentano il giorno di nascita:
 * - Maschio: 01-31
 * - Femmina: 41-71 (giorno + 40)
 *
 * @param {string} cf - Codice fiscale (16 caratteri)
 * @returns {'M'|'F'} — 'M' maschile, 'F' femminile (default 'M' se CF assente/non valido)
 */
export function getCFGenere(cf) {
  if (!cf || cf.length < 11) return 'M'
  const giorno = parseInt(cf.substring(9, 11), 10)
  if (isNaN(giorno)) return 'M'
  return giorno > 40 ? 'F' : 'M'
}

/**
 * Restituisce le forme grammaticali accordate al genere del professionista.
 * Uso: const g = getGenereTermini(proc.cf_curatore)
 *      g.ilLa         → "Il" / "La"
 *      g.sottoscritto → "sottoscritto" / "sottoscritta"
 *      ecc.
 */
export function getGenereTermini(cf) {
  const sesso = getCFGenere(cf)
  const M = sesso === 'M'
  return {
    sesso,
    // articoli e pronomi
    ilLa:           M ? 'Il'            : 'La',
    ilLaArt:        M ? 'il'            : 'la',
    delDella:       M ? 'del'           : 'della',
    alAlla:         M ? 'al'            : 'alla',
    // aggettivi/participi
    sottoscritto:   M ? 'sottoscritto'  : 'sottoscritta',
    nominato:       M ? 'nominato'      : 'nominata',
    delegato:       M ? 'delegato'      : 'delegata',
    incaricato:     M ? 'incaricato'    : 'incaricata',
    autorizzato:    M ? 'autorizzato'   : 'autorizzata',
    // ruoli (accordati)
    curatore:       M ? 'Curatore'      : 'Curatrice',
    commissario:    M ? 'Commissario'   : 'Commissaria',
    liquidatore:    M ? 'Liquidatore'   : 'Liquidatrice',
    gestoreOCC:     M ? 'Gestore OCC'  : 'Gestrice OCC',
    // forme brevi
    ilCuratore:     M ? 'Il Curatore'   : 'La Curatrice',
    delCuratore:    M ? 'del Curatore'  : 'della Curatrice',
    // formula apertura documento
    apertura:       M ? 'Il sottoscritto' : 'La sottoscritta',
    // formula qualità — mappa tipo procedura → ruolo accordato al genere
    qualita: (tipo) => {
      const t = tipo ? tipo.toLowerCase() : ''
      // Liquidazione Giudiziale (fallimento CCII)
      if (t.includes('liquidazione giudiziale'))   return M ? 'Curatore'              : 'Curatrice'
      // Liquidazione Controllata (sovraindebitamento)
      if (t.includes('liquidazione controllata'))  return M ? 'Liquidatore Giudiziale': 'Liquidatrice Giudiziale'
      // Concordato preventivo
      if (t.includes('concordato'))                return M ? 'Commissario Giudiziale': 'Commissaria Giudiziale'
      // Amministrazione straordinaria
      if (t.includes('amministrazione straordinar'))return M ? 'Commissario Straordinario': 'Commissaria Straordinaria'
      // Piano di ristrutturazione / composizione negoziata
      if (t.includes('composizione negoziata'))    return M ? 'Esperto'               : 'Esperta'
      if (t.includes('ristrutturazione'))          return M ? 'Professionista Attestatore': 'Professionista Attestatrice'
      // OCC / sovraindebitamento generico
      if (t.includes('occ') || t.includes('sovraindebitamento')) return M ? 'Gestore OCC' : 'Gestrice OCC'
      // Commissario generico
      if (t.includes('commissar'))                 return M ? 'Commissario'           : 'Commissaria'
      // Liquidatore generico
      if (t.includes('liquid'))                    return M ? 'Liquidatore'           : 'Liquidatrice'
      // Default: Curatore
      return M ? 'Curatore' : 'Curatrice'
    }
  }
}

// Riconosce un nome proprio femminile (es. "Avv. Elena Ceserani") quando manca il CF e il titolo è neutro (Avv., Rag., Geom.)
const NOMI_M_IN_A = ['andrea','luca','nicola','mattia','elia','battista','gianluca','enea','tobia','zaccaria','geremia','isaia','giona','sasha','evangelista']
const NOMI_F = ['beatrice','alice','adele','irene','agnese','rachele','ester','simone','chiara','noemi','ines','iris','miriam','ruth','carmen','nives','matilde','clotilde','benedetta','lucrezia','ludovica','gabriella','federica']
function nomeFemminile(s) {
  const parole = String(s || '').replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean)
    .filter(p => !/^(dott|dottssa|dottor|avv|avvocato|rag|ragioniere|geom|ing|arch|prof|sig|sigra|occ|studio|the)$/i.test(p))
  const nome = (parole[0] || '').toLowerCase()
  if (!nome || nome.length < 3) return false
  if (NOMI_F.includes(nome)) return true
  return nome.endsWith('a') && !NOMI_M_IN_A.includes(nome)
}

/** Termini accordati al professionista della procedura: dal CF se c'è, altrimenti dal titolo (Dott.ssa) */
export function terminiProc(proc) {
  const cf = proc.cf_curatore || ''
  const F = cf ? getCFGenere(cf) === 'F' : (/ssa\b/i.test(proc.curatore || '') || nomeFemminile(proc.curatore))
  return getGenereTermini(F ? 'AAABBB85P65A123K' : 'AAABBB85L01A123K')
}
