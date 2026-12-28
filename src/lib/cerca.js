// Ricerca delle procedure: tutte le parole scritte devono trovarsi nella procedura, in qualsiasi ordine
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function trovaProcedura(p, testo) {
  const num = norm(p.num).trim(), anno = norm(p.anno).trim()
  const campi = norm([p.nome, p.tribunale, String(p.tipo || '').replace(/_/g, ' '), p.giudice, p.curatore].filter(Boolean).join(' '))
  const parole = norm(testo).replace(/\s*\/\s*/g, '/').split(/\s+/).filter(x => x && !/^(n|nr|rg|r\.g|n°|n\.|nr\.|rg\.|r\.g\.)$/.test(x))
  return parole.every(x => {
    const m = x.match(/^(\d+)\/(\d*)$/)
    if (m) return num === m[1] && (!m[2] || anno.startsWith(m[2]) || anno.endsWith(m[2]))      // 36/2026, 36/26, oppure 36/ mentre si scrive
    if (/^\d+$/.test(x)) return num.startsWith(x) || anno === x || campi.includes(x)
    return campi.includes(x) || num.includes(x)
  })
}
