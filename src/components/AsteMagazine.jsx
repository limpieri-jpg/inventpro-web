// Pubblicazione di un avviso di vendita su astemagazine.com (solo amministratori).
// Tutti i dati della gara arrivano dall'avviso salvato in Aste; avviso in PDF e report fotografici restano nell'archivio privato.
// Il caricamento avviene nella scheda di astemagazine, con public/astemagazine.js.
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { firmaFoto } from '../lib/foto'
import { useStore } from '../store/useStore'
import { Modal } from './layout'
import { fmtTipo } from '../lib/tipo'

const SITI = ['https://astemagazine.com', 'https://www.astemagazine.com']
const MAX = 8 * 1024 * 1024
const K_URL = 'ip_amag_pannello', BUCKET = 'documenti-aste'

export const numIt = (n) => {
  const s = (n ?? '').toString().replace(/[€%\s]/g, '')
  if (!s) return NaN
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'))
  return /^\d+\.\d{1,2}$/.test(s) ? parseFloat(s) : parseFloat(s.replace(/\./g, ''))
}
const it = (n) => Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })
const pct = (n) => String(n).replace('.', ',')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]))
const locale = (d) => { const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }
export const unisci = (data, ora) => data ? `${String(data).slice(0, 10)}T${(ora || '12:00').slice(0, 5)}` : ''

const codiceProc = (p) => [(fmtTipo(p.tipo).match(/\b[A-Za-z]/g) || ['P']).join('').toUpperCase() + (p.num || ''), (p.anno || '').toString().replace(/[^\d]+/g, '-'), (p.tribunale || '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()].filter(Boolean).join('-')

// Parte descrittiva del lotto, in testo semplice: è quella che si può riscrivere a mano
export function corpoLotto({ lotto, arts }) {
  const voci = arts.map((a, i) => `${i + 1}. ${Number(a.qta) > 1 ? a.qta + ' x ' : ''}${[a.desc_breve, [a.marca, a.modello].filter(Boolean).join(' ')].filter(Boolean).join(' - ')}`)
  return [lotto.descrizione, 'I beni vengono venduti nello stato di fatto e di diritto in cui si trovano.', ...(voci.length ? ['', 'Composizione del lotto:', ...voci] : [])].filter(x => x != null && (x || voci.length)).join('\n').trim()
}
// Le condizioni di vendita seguono sempre i dati della gara, così non si discostano dall'avviso
export function descrizioneLotto({ titolo, corpo, e, base, minima }) {
  return `<p><strong>${esc(titolo)}</strong><br />${corpo.trim() ? esc(corpo.trim()).replace(/\r?\n/g, '<br />') + '<br /><br />' : ''}`
    + `ESPERIMENTO DI VENDITA: ${e.esperimento}°<br />PREZZO BASE: Euro ${it(base)} OLTRE IVA SE DOVUTA E ONERI DI LEGGE <br />OFFERTA MINIMA AMMISSIBILE: Euro ${it(minima)} OLTRE IVA SE DOVUTA E ONERI DI LEGGE <br />`
    + `RILANCI MINIMI in caso di GARA: Euro ${it(numIt(e.rilancio))} <br />DEPOSITO CAUZIONALE: ${pct(numIt(e.cauzione))}% del prezzo offerto <br />DIRITTI D'ASTA: ${pct(numIt(e.commissione))}% oltre IVA al 22%, da calcolarsi sul prezzo di aggiudicazione</p>`
}


// Titolo e descrizione per i motori di ricerca: Google mostra circa 70 e 160 caratteri
export const SEO_TITOLO = 70, SEO_DESC = 160
const pulisciSeo = (s) => String(s || '').replace(/[<>={}]/g, ' ').replace(/\s+/g, ' ').trim()      // caratteri rifiutati dal sito
const MINUSCOLE = /^(a|ad|al|alla|con|da|dal|dei|del|della|delle|di|e|ed|gli|i|il|in|la|le|lo|n|o|per|su|tra|un|una)$/i
const nomeSeo = (titolo) => {
  const t = pulisciSeo(titolo).replace(/^lotto\s+(unico|\d+\w?)\s*[:\-\u2013\u2014.]*\s*/i, '') || pulisciSeo(titolo)
  if (t !== t.toUpperCase()) return t[0].toUpperCase() + t.slice(1)
  return t.split(' ').map((w, i) => i && MINUSCOLE.test(w) ? w.toLowerCase() : /\d/.test(w) || (w.length <= 3 && !MINUSCOLE.test(w)) ? w : w.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())).join(' ')
}
const taglia = (s, n) => s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '\u2026'
export function testiSeo({ titolo, arts, base, e, proc }) {
  const nome = nomeSeo(titolo), trib = proc.tribunale ? `Tribunale di ${String(proc.tribunale).replace(/^tribunale\s+(di\s+)?/i, '')}` : ''
  const unisciFin = (inizio, pezzi, max) => pezzi.filter(Boolean).reduce((s, p) => (s + p).length <= max ? s + p : s, taglia(inizio, max))
  const beni = [...new Set(arts.map(a => pulisciSeo(a.desc_breve).toLowerCase()).filter(Boolean))].slice(0, 3)
  const testa = `${taglia(nome, 80)} all'asta`, prova = arts.length > 1 && beni.length > 1 ? `${testa}: ${beni.join(', ')}` : testa
  const coda = [` ${[[fmtTipo(proc.tipo), [proc.num, proc.anno].filter(Boolean).join('/')].filter(Boolean).join(' '), trib].filter(Boolean).join(', ')}.`,
    base > 0 && ` Prezzo base \u20ac ${it(base)}.`, e.termineCauzione && ` Offerte entro il ${e.termineCauzione.slice(0, 10).split('-').reverse().join('/')}.`, ' Foto e avviso di vendita online.']
  const essenziale = coda.slice(0, 3).filter(Boolean).join('').length
  return { titolo: unisciFin(taglia(`${nome} all'asta`, SEO_TITOLO), [trib && ` - ${trib}`, ' | AsteMagazine'], SEO_TITOLO), desc: unisciFin((prova.length + 1 + essenziale <= SEO_DESC ? prova : testa) + '.', coda, SEO_DESC) }
}

// Impronta breve di un contenuto: serve a capire se è cambiato dopo aver salvato un PDF
const impronta = (x) => { const t = JSON.stringify(x); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + '-' + t.length }

// Dati della gara e prezzi dei lotti, con le stesse regole usate per scrivere l'avviso in Word
export function datiGara(av, lotti, articoli) {
  let lm = {}; try { lm = JSON.parse(av.lotti_manual || '[]')?.[0] || {} } catch { /* bozza vecchia */ }
  // Su astemagazine la sincrona è un'asta a tempo che dura pochi minuti dall'ora fissata e si prolunga a ogni rilancio
  const sincrona = av.modalita === 'sincrona_amag', inizio = unisci(av.data_asta, av.ora_asta), durata = numIt(av.durata_rilancio || '1')
  const e = {
    sincrona, esperimento: String(parseInt(av.n_esperimento) || ''), inizio,
    fine: !sincrona ? unisci(av.data_avviso, lm._oraTermine) : inizio && durata > 0 ? locale(new Date(new Date(inizio).getTime() + durata * 60000)) : '',
    termineCauzione: unisci(lm._termineOfferte, sincrona ? lm._oraTermine : lm._oraOfferte), prolungamento: String(av.durata_rilancio || '1'),
    cauzione: String(av.cauz_default || '10'), commissione: String(av.diritti_default || '2'),
  }
  const abb = numIt(av.abbattimento) || 0
  // Per un esperimento concluso valgono i prezzi fissati con l'esito, non quelli aggiornati per il successivo
  const fissi = av.pubblicazione?.prezzi || {}
  const scelti = lotti.filter(l => (av.lotti_ids || []).includes(l.id)).map(l => fissi[l.id] ? { ...l, prezzo_base: fissi[l.id].base, offerta_minima: fissi[l.id].minima, rilancio_min: fissi[l.id].rilancio } : l)
  const righe = scelti.map(l => {
    const arts = articoli.filter(a => l.articolo_ids.includes(a.id)), base = numIt(l.prezzo_base || av.prezzo_base)
    const minima = numIt(l.offerta_minima || ((scelti.length === 1 || !l.prezzo_base) && av.offerta_minima) || '')
    return { l, arts, base, minima: !isNaN(minima) ? minima : abb > 0 ? Math.round(base * (100 - abb)) / 100 : base, rilancio: numIt(l.rilancio_min || av.rilancio_min) }
  })
  return { e, righe }
}
const chiaveAvviso = ({ e, righe }) => impronta([e, righe.map(r => [r.l.id, r.l.numero, r.l.nome, r.base, r.minima, r.rilancio, [...r.l.articolo_ids].sort()])])

function Campo({ label, value, onChange, type = 'text', aiuto, full }) {
  return (
    <div className={full ? 'form-col-full form-group' : 'form-group'}>
      <label className="form-label">{label}</label>
      <input className="form-input" type={type} value={value} onChange={ev => onChange(ev.target.value)} aria-label={label} />
      {aiuto && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{aiuto}</div>}
    </div>
  )
}


const quando = (s) => s ? new Date(s).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '\u2014'

export default function AsteMagazine({ avvisoId, proc, onClose, onModifica, onAggiornato }) {
  const { notify, profile } = useStore()
  const [d, setD] = useState(null)                    // { av, gara }
  const [errore, setErrore] = useState('')
  const [pub, setPubStato] = useState({})
  const [testi, setTesti] = useState({})
  const [bozza, setBozza] = useState(null)            // dati della gara in modifica da questa finestra
  const [sel, setSel] = useState({})                  // lotti da caricare questa volta
  const [occupato, setOccupato] = useState('')
  const [stato, setStato] = useState('')
  const [anteprima, setAnteprima] = useState(null)
  const [pannello, setPannello] = useState(() => localStorage.getItem(K_URL) || '')
  const pubRef = useRef({}), coda = useRef(Promise.resolve()), pronti = useRef(null), finestra = useRef(null)
  const giro = useRef(null)      // cambia a ogni "Apri": il riquadro chiuso si ripresenta solo per un nuovo giro

  // Salva nel database lo stato della pubblicazione; le scritture vanno in fila per non sovrascriversi
  const salva = (fn) => {
    const p = coda.current.then(async () => {
      const n = fn(structuredClone(pubRef.current))
      const { data, error } = await supabase.from('avvisi').update({ pubblicazione: n }).eq('id', avvisoId).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('avviso non aggiornato: potrebbe essere stato eliminato')
      pubRef.current = n; setPubStato(n)
    })
    coda.current = p.catch(() => {}); return p
  }


  useEffect(() => {
    let vivo = true
    const carica = async () => {
      const [a, l, r, tutti] = await Promise.all([
        supabase.from('avvisi').select('*').eq('id', avvisoId).maybeSingle(),
        supabase.from('lotti').select('*, lotti_articoli(articolo_id)').eq('proc_id', proc.id).order('numero'),
        supabase.from('v_articoli_con_foto').select('*').eq('proc_id', proc.id).order('sort_order'),
        supabase.from('avvisi').select('id, pubblicazione').eq('proc_id', proc.id).order('updated_at', { ascending: false }),
      ])
      const err = a.error || l.error || r.error || tutti.error; if (err) throw err
      if (!a.data) throw new Error('avviso non trovato')
      if (!vivo) return
      const gara = datiGara(a.data, (l.data || []).map(x => ({ ...x, articolo_ids: (x.lotti_articoli || []).map(y => y.articolo_id) })), r.data || [])
      pubRef.current = a.data.pubblicazione || {}; setPubStato(pubRef.current)
      const base = codiceProc(proc)
      setTesti(Object.fromEntries(gara.righe.map(({ l: x, arts }) => {
        // Il codice identifica l'articolo sul sito: negli esperimenti successivi si riprende quello già usato
        const s = pubRef.current.testi?.[x.id] || (tutti.data || []).map(y => y.pubblicazione?.testi?.[x.id]).find(Boolean)
        return [x.id, { codice: s?.codice || `${base}-L${x.numero}`.slice(0, 32), titolo: s?.titolo || `LOTTO ${x.numero}: ${x.nome || arts[0]?.desc_breve || 'BENI MOBILI'}`.toUpperCase().slice(0, 120),
          // la descrizione riporta prezzo e scadenza: quella scritta a mano vale solo per questo esperimento
          ...(pubRef.current.testi?.[x.id]?.quantita !== undefined ? { quantita: pubRef.current.testi[x.id].quantita } : {}),
          ...(s?.descrizione !== undefined ? { descrizione: s.descrizione } : {}),
          ...(s?.seoTitolo !== undefined ? { seoTitolo: s.seoTitolo } : {}), ...(pubRef.current.testi?.[x.id]?.seoDesc !== undefined ? { seoDesc: pubRef.current.testi[x.id].seoDesc } : {}) }]
      })))
      setSel(Object.fromEntries(gara.righe.map(({ l: x }) => [x.id, !pubRef.current.caricati?.[x.id]])))      // i già caricati partono esclusi
      setD({ av: a.data, gara, lotti: (l.data || []).map(x => ({ ...x, articolo_ids: (x.lotti_articoli || []).map(y => y.articolo_id) })), articoli: r.data || [] })
      const g = gara.e; if (!g.esperimento || !g.inizio || !g.fine || !g.termineCauzione || g.fine <= g.inizio) setBozza(g)      // manca qualcosa: si completa subito qui
    }
    carica().catch(x => vivo && setErrore(x.message))
    return () => { vivo = false }
  }, [avvisoId])

  const e = d?.gara.e, righe = d?.gara.righe || []
  const scelti = righe.filter(r => sel[r.l.id])
  const chiave = d ? chiaveAvviso(d.gara) : ''
  const avvisoOk = pub.avviso && pub.avviso.chiave === chiave

  // Foto di un lotto: Map articolo -> file, più il conto di quelle non scaricate
  const scaricaFoto = async (l, arts, soloElenco) => {
    const ids = l.articolo_ids || []
    const { data, error } = await supabase.from('foto').select('articolo_id, url, sort_order, created_at').in('articolo_id', ids).order('sort_order').order('created_at')
    if (error) throw error
    if (soloElenco) return data || []
    const righeFoto = await firmaFoto(data || []); const mappa = new Map(); let mancanti = 0
    const ordinate = arts.flatMap(a => righeFoto.filter(f => f.articolo_id === a.id))
    for (let i = 0; i < ordinate.length; i += 6) {
      const ris = await Promise.all(ordinate.slice(i, i + 6).map(async (f, j) => {
        try { const r = await fetch(f.url); if (!r.ok) throw 0; const b = await r.blob(); const est = b.type === 'image/png' ? 'png' : 'jpg'; return new File([b], `foto-${i + j + 1}.${est}`, { type: b.type || 'image/jpeg' }) } catch { return null }
      }))
      ris.forEach((f, j) => { if (!f) { mancanti++; return } const id = ordinate[i + j].articolo_id; mappa.set(id, [...(mappa.get(id) || []), f]) })
    }
    return { mappa, mancanti }
  }
  const chiaveReport = (r, elenco) => impronta([proc.nome, proc.num, proc.anno, proc.tribunale, e.esperimento, testi[r.l.id].titolo, !!pub.note,
    r.arts.map(a => [a.id, a.desc_breve, a.desc_estesa, a.marca, a.modello, a.matricola, a.anno_prod, a.stato, a.qta, pub.note ? a.note : '']), elenco.map(f => [f.articolo_id, f.url])])

  // Crea e archivia i report mancanti o non più aggiornati; restituisce i percorsi per lotto
  const preparaReport = async (conNote = !!pub.note) => {
    const vecchi = pubRef.current.report || {}, fatti = {}
    for (const r of righe) {
      const id = r.l.id, elenco = await scaricaFoto(r.l, r.arts, true), k = chiaveReport(r, elenco)
      if (vecchi[id]?.chiave === k && !vecchi[id].mancanti) { fatti[id] = vecchi[id]; continue }
      setOccupato(`Creo il report fotografico del lotto ${r.l.numero}…`)
      const { mappa, mancanti } = await scaricaFoto(r.l, r.arts)
      const { reportFotograficoLotto } = await import('../lib/reportPdf')
      const blob = await reportFotograficoLotto({
        proc, lotto: testi[id].titolo, esperimento: e.esperimento, articoli: r.arts, fotoDi: x => mappa.get(x) || [], conNote,
        logo: localStorage.getItem('ip_logo') || '', studio: localStorage.getItem('ip_studio_nome') || 'Procedure Gestite e Servizi S.r.l.',
      })
      const percorso = `${proc.id}/${avvisoId}/report-lotto-${id}.pdf`
      const { error } = await supabase.storage.from(BUCKET).upload(percorso, blob, { upsert: true, contentType: 'application/pdf' })
      if (error) throw error
      fatti[id] = { percorso, chiave: k, quando: new Date().toISOString(), foto: elenco.length, mancanti }
      await salva(p => ({ ...p, report: { ...(p.report || {}), [id]: fatti[id] } }))
    }
    return fatti
  }
  const conAttesa = (testo, fn) => async (...a) => { setOccupato(testo); setStato(''); try { await fn(...a) } catch (x) { setStato('Attenzione: ' + x.message) } setOccupato('') }

  // All'apertura i report si preparano da soli
  const avviato = useRef(false)
  useEffect(() => { if (d && !avviato.current && profile?.is_admin && righe.length && e.esperimento) { avviato.current = true; conAttesa('Controllo i report fotografici…', () => preparaReport())() } }, [d])

  const caricaPdf = async (file, percorso) => {
    if (!/\.pdf$/i.test(file.name) || file.size > MAX) throw new Error(`${file.name}: serve un PDF fino a 8 MB`)
    const { error } = await supabase.storage.from(BUCKET).upload(percorso, new Blob([await file.arrayBuffer()], { type: 'application/pdf' }), { upsert: true, contentType: 'application/pdf' })
    if (error) throw error
  }
  const scegliAvviso = conAttesa('Salvo l\'avviso…', async (files) => {
    const f = files[0]; if (!f) return
    const percorso = `${proc.id}/${avvisoId}/avviso.pdf`; await caricaPdf(f, percorso)
    await salva(p => ({ ...p, avviso: { percorso, nome: f.name, chiave, quando: new Date().toISOString() } })); pronti.current = null
  })
  const aggiungiAltri = conAttesa('Salvo i documenti…', async (files) => {
    for (const f of [...files]) {
      const percorso = `${proc.id}/${avvisoId}/altro-${crypto.randomUUID()}.pdf`; await caricaPdf(f, percorso)
      await salva(p => ({ ...p, altri: [...(p.altri || []), { percorso, nome: f.name }] })); pronti.current = null
    }
  })
  const togliAltro = conAttesa('Tolgo il documento…', async (x) => {
    await salva(p => ({ ...p, altri: (p.altri || []).filter(y => y.percorso !== x.percorso) })); pronti.current = null
    await supabase.storage.from(BUCKET).remove([x.percorso])
  })
  const cambiaNote = conAttesa('Aggiorno i report…', async (v) => { await salva(p => ({ ...p, note: v })); pronti.current = null; avviato.current = 'note' })
  useEffect(() => { if (avviato.current === 'note') { avviato.current = true; conAttesa('Aggiorno i report…', () => preparaReport(!!pub.note))() } }, [pub.note])
  const vedi = async (percorso) => {
    const w = window.open('', '_blank')
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(percorso, 600)
    if (error || !w) { w?.close(); notify(error ? 'Errore: ' + error.message : 'Abilita i popup per vedere il documento', 'warn') } else w.location = data.signedUrl
  }
  const daArchivio = async (percorso, nome) => {
    const { data, error } = await supabase.storage.from(BUCKET).download(percorso); if (error) throw new Error(nome + ' non leggibile dall\'archivio')
    return new File([await data.arrayBuffer()], nome, { type: 'application/pdf' })
  }

  const dt = (s) => s.replace('T', ' ') + ':00'
  const numero = [proc.num, proc.anno].filter(Boolean).join('/')
  const sigla = /^liquidazione|^concordato|^fallimento/i.test(fmtTipo(proc.tipo)) ? fmtTipo(proc.tipo).split(/\s+/).filter(w => w.length > 3).map(w => w[0].toUpperCase() + '.').join('') : ''
  const datiProc = { nome: [sigla, numero, proc.nome].filter(Boolean).join(' ').slice(0, 120), soggetto: proc.nome || '', numero, tribunale: proc.tribunale || '', giudice: proc.giudice || '', curatore: proc.curatore || '' }
  // Completa o corregge i dati della gara: si salvano nell'avviso, non solo qui
  const salvaGara = conAttesa('Salvo i dati della gara…', async () => {
    const b = bozza, sinc = e.sincrona, err = []
    if (!(Number.isInteger(Number(b.esperimento)) && Number(b.esperimento) > 0)) err.push('numero di esperimento')
    if (!b.inizio) err.push('inizio'); if (!sinc && !b.fine) err.push('fine'); if (!b.termineCauzione) err.push('termine per le offerte')
    if (!(numIt(b.prolungamento) >= 0)) err.push(sinc ? 'durata' : 'extra time')
    if (err.length) throw new Error('completa ' + err.join(', ') + '.')
    if (!sinc && b.fine <= b.inizio) throw new Error('la fine della gara deve essere dopo l\'inizio.')
    if (b.termineCauzione > (sinc ? b.inizio : b.fine)) throw new Error(sinc ? 'il termine per le offerte deve precedere l\'asta.' : 'il termine per le offerte deve precedere la fine della gara.')
    let lm = []; try { lm = JSON.parse(d.av.lotti_manual || '[]') || [] } catch { /* bozza vecchia */ }
    const [gt, ot] = b.termineCauzione.split('T'), [gi, oi] = b.inizio.split('T'), [gf, of] = (b.fine || '').split('T')
    lm[0] = { desc: '', ...(lm[0] || {}), _termineOfferte: gt, ...(sinc ? { _oraTermine: ot } : { _oraOfferte: ot, _oraTermine: of }) }
    const campi = { n_esperimento: String(Number(b.esperimento)), data_asta: gi, ora_asta: oi, durata_rilancio: String(numIt(b.prolungamento)), lotti_manual: JSON.stringify(lm), ...(sinc ? {} : { data_avviso: gf }) }
    const av = { ...d.av, ...campi }, gara = datiGara(av, d.lotti, d.articoli), nuova = chiaveAvviso(gara)
    const stessoPdf = pub.avviso && nuova !== pub.avviso.chiave && confirm(`Il PDF già caricato ("${pub.avviso.nome}") riporta esattamente questi dati?\n\nOK: tengo il PDF.\nAnnulla: dovrai caricare l'avviso aggiornato.`)
    const { data: ok, error } = await supabase.from('avvisi').update(campi).eq('id', avvisoId).select('id')
    if (error) throw error
    if (!ok?.length) throw new Error('avviso non aggiornato: potrebbe essere stato eliminato')
    if (stessoPdf) await salva(p => ({ ...p, avviso: { ...p.avviso, chiave: nuova } }))
    pronti.current = null; setD(x => ({ ...x, av, gara })); setBozza(null); onAggiornato?.()
  })
  // Quantità del lotto: somma delle quantità degli articoli in inventario, salvo correzione a mano
  const qtaLotto = (r) => testi[r.l.id].quantita ?? String(Math.max(1, Math.round(r.arts.reduce((s, a) => s + (Number(a.qta) || 1), 0))))
  // Proposta automatica, sostituita da ciò che si scrive a mano
  const seoLotto = (r) => { const t = testi[r.l.id], a = testiSeo({ titolo: t.titolo, arts: r.arts, base: r.base, e, proc }); return { titolo: t.seoTitolo ?? a.titolo, desc: t.seoDesc ?? a.desc } }
  const corpoDi = (r) => testi[r.l.id].descrizione ?? corpoLotto({ lotto: r.l, arts: r.arts })
  const testoLotto = (r) => descrizioneLotto({ titolo: testi[r.l.id].titolo.trim(), corpo: corpoDi(r), e: { ...e, rilancio: r.rilancio }, base: r.base, minima: r.minima })

  // Cosa manca nell'avviso (si corregge lì) e cosa manca qui
  const mancaAvviso = () => {
    if (!d) return []
    const m = []
    if (!['asincrona_amag', 'sincrona_amag'].includes(d.av.modalita)) m.push('La modalità deve essere "Sincrona" o "Asincrona telematica — AsteMagazine".')
    if (!righe.length) m.push('Scegli i lotti con "Da procedura": quelli scritti a mano non hanno foto né articoli.')
    if (!e.esperimento) m.push('Numero di esperimento.')
    if (!e.inizio) m.push(e.sincrona ? 'Giorno e ora dell\'asta.' : 'Data di inizio gara.')
    if (!e.fine && !e.sincrona) m.push('Data di fine gara.')
    if (!e.termineCauzione) m.push('Termine per la presentazione delle offerte.')
    if (e.inizio && e.fine) {
      if (e.fine <= e.inizio) m.push(e.fine === e.inizio ? 'Inizio e fine gara coincidono: correggi la data di fine.' : 'La fine della gara deve essere dopo l\'inizio.')
      if (e.fine <= locale(new Date())) m.push('La fine della gara è già passata.')
      if (e.termineCauzione && e.sincrona && e.termineCauzione > e.inizio) m.push('Il termine per le offerte deve precedere l\'inizio dell\'asta.')
      else if (e.termineCauzione && e.termineCauzione > e.fine) m.push('Il termine per le offerte deve precedere la fine della gara.')
    }
    for (const [k, n] of [['cauzione', 'Cauzione'], ['commissione', 'Diritti d\'asta']]) { const v = numIt(e[k]); if (!(v >= 0 && v <= 100)) m.push(n + ': percentuale non valida.') }
    if (e.sincrona ? !(Number.isInteger(numIt(e.prolungamento)) && numIt(e.prolungamento) > 0) : !(numIt(e.prolungamento) >= 0)) m.push(e.sincrona ? 'Durata rilanci: minuti interi, per esempio 1, 2 o 3.' : 'Extra time non valido.')
    for (const r of scelti) {
      const n = `Lotto ${r.l.numero}: `
      if (!(r.base > 0)) m.push(n + 'prezzo base.')
      else if (!(r.minima > 0 && r.minima <= r.base)) m.push(n + 'offerta minima mancante o superiore alla base.')
      if (!(r.rilancio > 0)) m.push(n + 'rilancio minimo.')
      if (!r.arts.length) m.push(n + 'nessun articolo assegnato.')
    }
    return m
  }
  const mancanti = mancaAvviso()

  const pubblica = conAttesa('Preparo la pubblicazione…', async () => {
    const err = mancanti.map(x => 'Nell\'avviso: ' + x)
    if (bozza) err.push('Salva o annulla le modifiche ai dati della gara.')
    if (righe.length && !scelti.length) err.push('Seleziona almeno un lotto.')
    const cod = scelti.map(r => testi[r.l.id].codice.trim().toLowerCase())
    if (!avvisoOk) err.push(pub.avviso ? 'I dati della gara sono cambiati dopo il PDF: carica l\'avviso definitivo aggiornato.' : 'Carica l\'avviso definitivo in PDF.')
    if (scelti.some(r => !testi[r.l.id].titolo.trim() || !testi[r.l.id].codice.trim() || testi[r.l.id].codice.trim().length > 32)) err.push('Titolo e codice di ogni lotto (codice fino a 32 caratteri).')
    if (scelti.some(r => !/^[1-9]\d*$/.test(qtaLotto(r).trim()))) err.push('Quantità di ogni lotto: un numero intero, almeno 1.')
    if (new Set(cod).size !== cod.length) err.push('Due lotti hanno lo stesso codice.')
    let url; try { url = new URL(pannello.trim()); if (!SITI.includes(url.origin) || !/^\/admin[^/]+\//.test(url.pathname)) throw 0 } catch { err.push('Indirizzo del pannello di astemagazine, in fondo: copia quello che vedi quando amministri il sito.') }
    if (err.length) { setStato('Non posso ancora aprire astemagazine. Manca:\n' + err.map(x => '\u2022 ' + x).join('\n')); return }
    const pulito = url.origin + url.pathname.replace(/[^/]*$/, '') + 'index.php'      // senza il codice di sessione
    localStorage.setItem(K_URL, pulito); setPannello(pulito); pronti.current = null; giro.current = Date.now()
    finestra.current = window.open(pulito, 'astemagazine')
    if (!finestra.current) { setStato('Il browser ha bloccato la nuova scheda: consenti i popup per InventPro e riprova.'); return }
    await salva(p => ({ ...p, testi }))
    const report = await preparaReport()
    pronti.current = scelti.map(r => {
      const t = testi[r.l.id], titolo = t.titolo.trim()
      return {
        id: r.l.id, codice: t.codice.trim(), titolo, quantita: Number(qtaLotto(r)), base: r.base, minima: r.minima, esperimento: Number(e.esperimento), rilancio: r.rilancio, cauzione: numIt(e.cauzione), commissione: numIt(e.commissione),
        prolungamento: numIt(e.prolungamento), inizio: dt(e.inizio), fine: dt(e.fine), termineCauzione: dt(e.termineCauzione),
        immobile: d.av.tipo_bene === 'immobile' || r.arts.some(a => (a.tipologia_siecic || '').includes('IMMOBILE')), modello: r.arts.length === 1 ? r.arts[0].modello || '' : '', nFoto: report[r.l.id].foto,
        allegati: ['Avviso', 'Report', ...(pub.altri || []).map(f => f.nome)], proc: datiProc, procedura: `${fmtTipo(proc.tipo)} ${numero} ${proc.nome || ''}`,
        descBreve: `<p><strong>${esc(titolo)}</strong><br />${e.esperimento}° esperimento di vendita</p>`, desc: testoLotto(r), seoTitolo: (seo => pulisciSeo(seo.titolo).slice(0, 128))(seoLotto(r)), seoDesc: (seo => pulisciSeo(seo.desc).slice(0, 255))(seoLotto(r)),
      }
    })
    finestra.current.postMessage({ tipo: 'ip-amag-lotti', giro: giro.current, lotti: pronti.current }, url.origin)      // se il riquadro era già in attesa
    setStato('Ho aperto astemagazine in un\'altra scheda. Accedi se richiesto: i lotti compaiono da soli. Lascia aperta questa finestra.')
  })

  // Dialogo con la scheda di astemagazine: si risponde solo a quel sito
  useEffect(() => {
    const ascolta = async (ev) => {
      if (!SITI.includes(ev.origin) || !ev.data || !finestra.current || ev.source !== finestra.current) return
      // Testi cambiati dopo l'invio: meglio dirlo subito che caricare dati vecchi
      if (!pronti.current) { if (ev.data.tipo === 'ip-amag-chiedi-foto') ev.source.postMessage({ tipo: 'ip-amag-foto', id: ev.data.id, errore: 'hai modificato i dati in InventPro dopo l\'invio: torna lì e premi di nuovo "Carica su AsteMagazine"', foto: [], allegati: [] }, ev.origin); if (ev.data.tipo !== 'ip-amag-fatto') return }
      const rispondi = (m) => ev.source.postMessage(m, ev.origin), m = ev.data
      if (m.tipo === 'ip-amag-pronto') { rispondi({ tipo: 'ip-amag-lotti', giro: giro.current, lotti: pronti.current }); setStato('Lotti inviati ad astemagazine: prosegui in quella scheda e lascia aperta questa finestra.') }
      if (m.tipo === 'ip-amag-chiedi-foto') {
        const r = righe.find(x => x.l.id === m.id); if (!r) return
        try {
          const { mappa, mancanti: perse } = m.foto ? await scaricaFoto(r.l, r.arts) : { mappa: new Map(), mancanti: 0 }
          const allegati = [
            { nome: `Avviso di vendita - ${e.esperimento}° esp.`, file: await daArchivio(pubRef.current.avviso.percorso, 'avviso di vendita.pdf') },
            { nome: `Report fotografico - ${e.esperimento}° esp.`.slice(0, 32), file: await daArchivio(pubRef.current.report[m.id].percorso, 'report fotografico.pdf') },
            ...await Promise.all((pubRef.current.altri || []).map(async f => ({ nome: f.nome.replace(/\.pdf$/i, '').replace(/[<>={}]/g, ' ').slice(0, 32).trim(), file: await daArchivio(f.percorso, f.nome) })))]
          rispondi({ tipo: 'ip-amag-foto', id: m.id, foto: [...mappa.values()].flat(), mancanti: perse, allegati })
        } catch (x) { rispondi({ tipo: 'ip-amag-foto', id: m.id, errore: 'InventPro: ' + x.message, foto: [], allegati: [] }) }
      }
      const registra = (fn) => salva(fn).catch(x => setStato('Il caricamento è riuscito ma non sono riuscito a registrarlo in InventPro: ' + x.message))
      if (m.tipo === 'ip-amag-fatto') registra(p => ({ ...p, caricati: { ...(p.caricati || {}), [m.id]: { codice: m.codice, articolo: m.articolo, asta: m.asta, quando: new Date().toISOString() } } }))
      // Lotti che sul sito non ci sono (più) per questo esperimento
      if (m.tipo === 'ip-amag-assenti' && Array.isArray(m.ids) && m.ids.some(i => pubRef.current.caricati?.[i])) registra(p => { m.ids.forEach(i => { delete p.caricati?.[i] }); return p })
    }
    window.addEventListener('message', ascolta); return () => window.removeEventListener('message', ascolta)
  })

  if (!profile?.is_admin) return null
  const scegli = (fn) => { pronti.current = null; setStato(''); setSel(s => Object.fromEntries(righe.map(r => [r.l.id, fn(r.l.id, !!s[r.l.id])]))) }
  const cambiaTesto = (id, k) => (v) => { pronti.current = null; setTesti(t => ({ ...t, [id]: { ...t[id], [k]: v } })) }
  const Riga = ({ t, children }) => <div style={{ display: 'flex', gap: 8, fontSize: 13 }}><span style={{ color: 'var(--text2)', minWidth: 170 }}>{t}</span><span style={{ fontWeight: 500 }}>{children}</span></div>
  const data = (s) => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) + ' ore ' + s.slice(11) : '\u2014'
  const link = { background: 'none', border: 0, padding: 0, color: 'var(--accent)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }

  return (
    <Modal open onClose={onClose} title="Pubblica su AsteMagazine" wide
      footer={<>{(occupato || stato) && <div className="alert alert-warn" role="status" style={{ flex: 1, margin: 0, whiteSpace: 'pre-line', maxHeight: '30vh', overflowY: 'auto' }}>{occupato || stato}</div>}
        <button className="btn btn-ghost" onClick={onClose}>Chiudi</button><button className="btn btn-primary" onClick={pubblica} disabled={!d || !!occupato}>{scelti.length ? `Carica ${scelti.length} ${scelti.length === 1 ? 'lotto' : 'lotti'} su AsteMagazine` : 'Carica su AsteMagazine'}</button></>}>
      {errore ? <div className="alert alert-warn">Non riesco ad aprire l'avviso: {errore}</div> : !d ? <p>Caricamento…</p> : <>
        {mancanti.length > 0 && <div className="alert alert-warn" style={{ marginBottom: 16, whiteSpace: 'pre-line' }}>{'Da completare nell\'avviso:\n' + mancanti.map(x => '\u2022 ' + x).join('\n')}</div>}
        <div className="form-grid">
          <div className="form-section">Gara, dall'avviso di vendita</div>
          <div className="form-col-full" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: '6px 24px' }}>
            <Riga t="Esperimento">{e.esperimento ? e.esperimento + '°' : '\u2014'}</Riga><Riga t="Tipo di gara">{e.sincrona ? 'Sincrona' : 'Asincrona, a tempo'}</Riga><Riga t="Inizio gara">{data(e.inizio)}</Riga>
            <Riga t="Termine offerte e cauzione">{data(e.termineCauzione)}</Riga><Riga t={e.sincrona ? 'Chiusura senza rilanci' : 'Fine gara'}>{data(e.fine)}</Riga>
            <Riga t="Cauzione">{pct(numIt(e.cauzione))}%</Riga><Riga t="Diritti d'asta">{pct(numIt(e.commissione))}%</Riga>
            <Riga t={e.sincrona ? 'Durata e prolungamento' : 'Extra time'}>{e.prolungamento} min</Riga>
          </div>
          {bozza ? <>
            <Campo label="N° esperimento" value={bozza.esperimento} onChange={v => setBozza(b => ({ ...b, esperimento: v }))} />
            <Campo label={e.sincrona ? 'Durata e prolungamento (minuti)' : 'Extra time (minuti)'} value={bozza.prolungamento} onChange={v => setBozza(b => ({ ...b, prolungamento: v }))} />
            <Campo label={e.sincrona ? 'Giorno e ora dell\'asta' : 'Inizio gara'} type="datetime-local" value={bozza.inizio} onChange={v => setBozza(b => ({ ...b, inizio: v }))} />
            {!e.sincrona && <Campo label="Fine gara" type="datetime-local" value={bozza.fine} onChange={v => setBozza(b => ({ ...b, fine: v }))} />}
            <Campo label="Termine offerte e cauzione" type="datetime-local" value={bozza.termineCauzione} onChange={v => setBozza(b => ({ ...b, termineCauzione: v }))} />
            <div className="form-col-full" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={!!occupato} onClick={salvaGara}>Salva nell'avviso</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBozza(null)}>Annulla</button>
              <span style={{ fontSize: 12, color: 'var(--text2)' }}>I dati devono coincidere con l'avviso firmato.</span></div>
          </> : <div className="form-col-full" style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBozza({ ...e })}>Modifica date ed esperimento</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onModifica}>Apri l'avviso completo</button></div>}
          <div className="form-section">Documenti archiviati</div>
          <div className="form-group"><label className="form-label">Avviso definitivo (PDF) *</label>
            {pub.avviso && <div style={{ fontSize: 13, marginBottom: 6 }}><button type="button" style={link} onClick={() => vedi(pub.avviso.percorso)}>{pub.avviso.nome}</button>, salvato il {quando(pub.avviso.quando)}</div>}
            {pub.avviso && !avvisoOk && <div style={{ fontSize: 13, color: 'var(--accent-y)', marginBottom: 6 }}>I dati della gara sono cambiati dopo questo PDF: carica la versione aggiornata.</div>}
            <input type="file" accept="application/pdf,.pdf" disabled={!!occupato} aria-label="Avviso definitivo in PDF" onChange={ev => { scegliAvviso([...ev.target.files]); ev.target.value = '' }} />
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>La versione controllata e firmata, non la bozza in Word.</div></div>
          <div className="form-group"><label className="form-label">Altri documenti (PDF, facoltativi)</label>
            {(pub.altri || []).map(x => <div key={x.percorso} style={{ fontSize: 13, marginBottom: 6 }}><button type="button" style={link} onClick={() => vedi(x.percorso)}>{x.nome}</button> <button type="button" style={{ ...link, color: 'var(--text2)' }} disabled={!!occupato} onClick={() => togliAltro(x)}>togli</button></div>)}
            <input type="file" multiple accept="application/pdf,.pdf" disabled={!!occupato} aria-label="Altri documenti in PDF" onChange={ev => { aggiungiAltri([...ev.target.files]); ev.target.value = '' }} />
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>Perizia, autorizzazione, libretto… Vengono allegati a tutti i lotti.</div></div>
          <div className="form-col-full"><label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13 }}><input type="checkbox" checked={!!pub.note} disabled={!!occupato} onChange={ev => cambiaNote(ev.target.checked)} />
            <span>Riporta le note degli articoli nei report fotografici. I report sono pubblici: prima controlla che non ci siano appunti interni.</span></label></div>
          <div className="form-section">Lotti da caricare: {scelti.length} di {righe.length}</div>
          {righe.length > 1 && <div className="form-col-full" style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => scegli(() => true)}>Seleziona tutti</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => scegli(() => false)}>Deseleziona tutti</button></div>}
        </div>
        {righe.map(r => { const id = r.l.id, t = testi[id], f = pub.caricati?.[id], rep = pub.report?.[id]
          return <div key={id} style={{ borderTop: '1px solid var(--border)', padding: '12px 0' }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 600, fontSize: 14, marginBottom: 6, cursor: 'pointer' }}><input type="checkbox" checked={!!sel[id]} onChange={ev => { const v = ev.target.checked; scegli((x, era) => x === id ? v : era) }} style={{ marginTop: 3 }} /><span>Lotto {r.l.numero}{r.l.nome ? ' · ' + r.l.nome : ''} · base € {isNaN(r.base) ? '\u2014' : it(r.base)} · minima € {isNaN(r.minima) ? '\u2014' : it(r.minima)} · rilancio € {isNaN(r.rilancio) ? '\u2014' : it(r.rilancio)}</span></label>
            <div style={{ fontSize: 13, color: f ? 'var(--accent-g)' : 'var(--text2)', marginBottom: 8 }}>{f ? `Caricato il ${quando(f.quando)}: articolo ${f.articolo}, asta ${f.asta}. Attivali su astemagazine dopo il controllo.` : 'Da caricare su astemagazine.'}</div>
            {sel[id] && <><div className="form-grid"><Campo full label={`Titolo lotto ${r.l.numero}`} value={t.titolo} onChange={cambiaTesto(id, 'titolo')} />
              <Campo label={`Codice lotto ${r.l.numero}`} value={t.codice} onChange={cambiaTesto(id, 'codice')} aiuto="Per un nuovo esperimento lascia lo stesso codice: l'articolo viene aggiornato, non duplicato." />
              <Campo label={`Quantità lotto ${r.l.numero}`} type="number" value={qtaLotto(r)} onChange={cambiaTesto(id, 'quantita')} aiuto="Somma delle quantità degli articoli del lotto." />
              <div className="form-col-full form-group"><label className="form-label">Descrizione lotto {r.l.numero}</label>
                <textarea className="form-input" style={{ resize: 'vertical', lineHeight: 1.45 }} rows={Math.min(14, Math.max(5, corpoDi(r).split('\n').length + 1))} aria-label={`Descrizione lotto ${r.l.numero}`} value={corpoDi(r)} onChange={ev => cambiaTesto(id, 'descrizione')(ev.target.value)} />
                <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>Vale solo per AsteMagazine, l'avviso in Word non cambia. Esperimento, prezzi, rilancio, cauzione e diritti d'asta si aggiungono da soli sotto.</div>
                {t.descrizione !== undefined && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => { pronti.current = null; setTesti(x => { const { descrizione: _d, ...y } = x[id]; return { ...x, [id]: y } }) }}>Ripristina la descrizione automatica</button>}</div>
              <Campo full label={`Titolo per Google lotto ${r.l.numero}`} value={seoLotto(r).titolo} onChange={cambiaTesto(id, 'seoTitolo')} aiuto={`${seoLotto(r).titolo.length} caratteri, consigliati fino a ${SEO_TITOLO}`} />
              <Campo full label={`Descrizione per Google lotto ${r.l.numero}`} value={seoLotto(r).desc} onChange={cambiaTesto(id, 'seoDesc')} aiuto={`${seoLotto(r).desc.length} caratteri, consigliati fino a ${SEO_DESC}`} /></div>
            {(t.seoTitolo !== undefined || t.seoDesc !== undefined) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { pronti.current = null; setTesti(x => { const { seoTitolo: _a, seoDesc: _b, ...y } = x[id]; return { ...x, [id]: y } }) }}>Ripristina i testi proposti per Google</button>}{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnteprima(a => a === id ? null : id)}>{anteprima === id ? 'Nascondi anteprima' : 'Vedi anteprima del testo completo'}</button>{' '}
            {rep && <button type="button" className="btn btn-ghost btn-sm" onClick={() => vedi(rep.percorso)}>Vedi report fotografico ({rep.foto} foto)</button>}
            {rep?.mancanti > 0 && <div style={{ fontSize: 13, color: 'var(--accent-y)', marginTop: 6 }}>{rep.mancanti} foto non lette: riapri questa finestra per riprovare.</div>}
            {anteprima === id && <div style={{ background: '#fff', color: '#222', padding: 14, borderRadius: 8, marginTop: 8, fontSize: 13 }} dangerouslySetInnerHTML={{ __html: testoLotto(r) }} />}</>}
          </div> })}
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="form-section">Collegamento</div>
          <Campo full label="Indirizzo del pannello di astemagazine" value={pannello} onChange={setPannello} aiuto="Si inserisce una volta sola e resta salvato solo su questo browser." />
        </div>
      </>}
    </Modal>
  )
}
