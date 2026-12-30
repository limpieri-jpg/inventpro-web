// Un codice è da generare se manca o se al suo posto c'è del testo: gli altri non si toccano mai
export const codiceDaGenerare = (cod) => !/^\d+(\.[A-Z]?\d+)?$/i.test(String(cod || '').trim())

// Codici ammessi, ricavati dalla tabella scritta nelle istruzioni all'AI ("101.999: Macchine … | 102.999: …")
export const codiciAmmessi = (istruzioni) =>
  new Set([...istruzioni.matchAll(/(?:^|\|)\s*(\d+(?:\.[A-Z]?\d+)?):/gm)].map(m => m[1]))

// Estrae il codice dalla risposta: vale solo se una riga è (o inizia con) un codice della tabella.
// Se l'AI risponde con una frase restituisce null, così la frase non finisce nel campo.
export function leggiCodice(testo, ammessi) {
  const righe = String(testo || '').split('\n').map(r => r.replace(/[*`]/g, '').trim()).filter(Boolean)
  for (const r of righe.reverse()) {
    const m = /^(\d+(?:\.[A-Z]?\d+)?)\s*(?:[:.\-–]\s*(?!\d).*)?$/i.exec(r)
    if (m && ammessi.has(m[1].toUpperCase())) return m[1].toUpperCase()
  }
  return null
}
