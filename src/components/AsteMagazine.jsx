// Preparazione dei lotti per astemagazine.com (solo amministratori).
// Il caricamento vero avviene nella scheda di astemagazine, con public/astemagazine.js avviato dai preferiti.
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { firmaFoto } from '../lib/foto'
import { useStore } from '../store/useStore'
import { Modal } from './layout'
import { fmtTipo } from '../lib/tipo'

const SITI = ['https://astemagazine.com', 'https://www.astemagazine.com']
const MAX = 8 * 1024 * 1024
const K_URL = 'ip_amag_pannello', K_FATTI = 'ip_amag_caricati'

export const numIt = (n) => {
  const s = (n ?? '').toString().replace(/[€%\s]/g, '')
  if (!s) return NaN
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'))
  return /^\d+\.\d{1,2}$/.test(s) ? parseFloat(s) : parseFloat(s.replace(/\./g, ''))
}
const it = (n) => Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })
const pct = (n) => String(n).replace('.', ',')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]))
const leggi = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
const locale = (d) => { const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }
const unisci = (data, ora) => data ? `${String(data).slice(0, 10)}T${(ora || '12:00').slice(0, 5)}` : ''
// Un file scelto dal disco non può essere inviato da un altro sito: se ne passa una copia in memoria
const inMemoria = async (f) => { try { return new File([await f.arrayBuffer()], f.name, { type: 'application/pdf' }) } catch { throw new Error(`"${f.name}" non è più leggibile: sceglilo di nuovo`) } }
const segnalibro = `javascript:(function(){var s=document.createElement('script');s.src='https://limpieri-jpg.github.io/inventpro-web/astemagazine.js?'+Date.now();s.onerror=function(){alert('InventPro non raggiungibile: riprova.')};document.body.appendChild(s)})()`

const codiceProc = (p) => [(fmtTipo(p.tipo).match(/\b[A-Za-z]/g) || ['P']).join('').toUpperCase() + (p.num || ''), (p.anno || '').toString().replace(/[^\d]+/g, '-'), (p.tribunale || '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()].filter(Boolean).join('-')

export function descrizioneLotto({ titolo, lotto, arts, e, base, minima }) {
  const voci = arts.map((a, i) => `${i + 1}. ${Number(a.qta) > 1 ? a.qta + ' x ' : ''}${esc([a.desc_breve, [a.marca, a.modello].filter(Boolean).join(' ')].filter(Boolean).join(' - '))}`)
  return `<p><strong>${esc(titolo)}</strong><br />${esc(lotto.descrizione || '').replace(/\n/g, '<br />')}${lotto.descrizione ? '<br />' : ''}I beni vengono venduti nello stato di fatto e di diritto in cui si trovano.<br /><br />`
    + (voci.length ? `Composizione del lotto: <br />${voci.join('<br />')}<br /><br />` : '')
    + `ESPERIMENTO DI VENDITA: ${e.esperimento}°<br />PREZZO BASE: Euro ${it(base)} OLTRE IVA SE DOVUTA E ONERI DI LEGGE <br />OFFERTA MINIMA AMMISSIBILE: Euro ${it(minima)} OLTRE IVA SE DOVUTA E ONERI DI LEGGE <br />`
    + `RILANCI MINIMI in caso di GARA: Euro ${it(numIt(e.rilancio))} <br />DEPOSITO CAUZIONALE: ${pct(numIt(e.cauzione))}% del prezzo offerto <br />DIRITTI D'ASTA: ${pct(numIt(e.commissione))}% oltre IVA al 22%, da calcolarsi sul prezzo di aggiudicazione</p>`
}

function Campo({ label, value, onChange, type = 'text', aiuto, full }) {
  return (
    <div className={full ? 'form-col-full form-group' : 'form-group'}>
      <label className="form-label">{label}</label>
      <input className="form-input" type={type} value={value} onChange={ev => onChange(ev.target.value)} aria-label={label} />
      {aiuto && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{aiuto}</div>}
    </div>
  )
}

export default function AsteMagazine({ open, onClose, proc, lotti, articoli }) {
  const { notify, profile } = useStore()
  const [e, setE] = useState(null)
  const [righe, setRighe] = useState({})
  const [avviso, setAvviso] = useState(null)          // file PDF firmato
  const [altri, setAltri] = useState([])
  const [conNote, setConNote] = useState(false)
  const [info, setInfo] = useState('')
  const [pannello, setPannello] = useState(() => localStorage.getItem(K_URL) || '')
  const [fatti, setFatti] = useState(() => leggi(K_FATTI, {}))
  const [stato, setStato] = useState('')
  const [anteprima, setAnteprima] = useState(null)
  const pronti = useRef(null), finestra = useRef(null), linkRef = useRef(null)
  const set = (k) => (v) => setE(x => ({ ...x, [k]: v }))

  // React non accetta indirizzi "javascript:": il segnalibro si imposta direttamente sull'elemento
  useEffect(() => { linkRef.current?.setAttribute('href', segnalibro) })

  useEffect(() => {
    if (!open || !proc) return
    let vivo = true
    setE(null); setAvviso(null); setAltri([]); setStato(''); setAnteprima(null); pronti.current = null
    supabase.from('avvisi').select('*').eq('proc_id', proc.id).order('updated_at', { ascending: false }).then(({ data }) => {
      if (!vivo) return
      const av = (data || []).find(a => a.modalita === 'asincrona_amag')
      let lm = {}; try { lm = JSON.parse(av?.lotti_manual || '[]')?.[0] || {} } catch { /* bozza vecchia senza dati aggiuntivi */ }
      const fine = av ? unisci(av.data_avviso, lm._oraTermine) : ''
      const cau = av && lm._termineOfferte ? unisci(lm._termineOfferte, lm._oraOfferte) : ''
      setInfo(av ? 'Dati presi dall\'ultimo avviso "Asincrona AsteMagazine" di questa procedura: controllali.'
        : (data || []).length ? 'Per questa procedura non c\'è un avviso "Asincrona AsteMagazine": inserisci qui i dati della gara.' : 'Nessun avviso salvato per questa procedura: inserisci qui i dati della gara.')
      setE({
        esperimento: String(parseInt(av?.n_esperimento) || 1), inizio: av ? unisci(av.data_asta, av.ora_asta) : '', fine,
        termineCauzione: cau && fine && cau <= fine ? cau : '', cauzione: String(av?.cauz_default ?? '10').replace('%', ''), commissione: String(av?.diritti_default ?? '10').replace('%', ''),
        rilancio: String(av?.rilancio_min ?? ''), prolungamento: '3', abbattimento: String(av?.abbattimento ?? ''),
      })
      const base = codiceProc(proc)
      setRighe(Object.fromEntries(lotti.map(l => {
        const b = numIt(l.prezzo_base), m = numIt(l.offerta_minima), ab = numIt(av?.abbattimento)
        return [l.id, {
          sel: av?.lotti_ids?.length ? av.lotti_ids.includes(l.id) : true, codice: `${base}-L${l.numero}`.slice(0, 32),
          titolo: `LOTTO ${l.numero}: ${(l.nome || articoli.find(a => l.articolo_ids?.includes(a.id))?.desc_breve || 'BENI MOBILI')}`.toUpperCase().slice(0, 120),
          base: isNaN(b) ? '' : it(b), minima: !isNaN(m) ? it(m) : isNaN(b) ? '' : it(ab > 0 ? b * (1 - ab / 100) : b),
        }]
      })))
    })
    return () => { vivo = false }
  }, [open, proc?.id])

  const scelti = useMemo(() => lotti.filter(l => righe[l.id]?.sel), [lotti, righe])

  const controlla = () => {
    const err = []
    if (!scelti.length) err.push('Seleziona almeno un lotto.')
    if (!(Number.isInteger(Number(e.esperimento)) && Number(e.esperimento) > 0)) err.push('Numero di esperimento non valido.')
    if (!e.inizio || !e.fine || !e.termineCauzione) err.push('Completa inizio gara, fine gara e termine di accredito della cauzione.')
    else {
      if (e.fine <= e.inizio) err.push('La fine della gara deve essere dopo l\'inizio.')
      if (e.fine <= locale(new Date())) err.push('La fine della gara è già passata.')
      if (e.termineCauzione > e.fine) err.push('Il termine della cauzione deve precedere la fine della gara.')
    }
    if (!(numIt(e.rilancio) > 0)) err.push('Inserisci il rilancio minimo.')
    for (const [k, n] of [['cauzione', 'Cauzione'], ['commissione', 'Diritti d\'asta']]) { const v = numIt(e[k]); if (!(v >= 0 && v <= 100)) err.push(n + ': percentuale non valida.') }
    if (!(numIt(e.prolungamento) >= 0)) err.push('Minuti di prolungamento non validi.')
    const cod = new Set()
    for (const l of scelti) {
      const r = righe[l.id], b = numIt(r.base), m = numIt(r.minima), n = 'Lotto ' + l.numero + ': '
      if (!r.titolo.trim() || !r.codice.trim()) err.push(n + 'titolo o codice mancante.')
      if (r.codice.length > 32) err.push(n + 'codice oltre 32 caratteri.')
      if (cod.has(r.codice.trim().toLowerCase())) err.push(n + 'codice ripetuto.'); cod.add(r.codice.trim().toLowerCase())
      if (!(b > 0)) err.push(n + 'prezzo base mancante.')
      else if (!(m > 0 && m <= b)) err.push(n + 'offerta minima mancante o superiore alla base.')
      if (!l.articolo_ids?.length) err.push(n + 'nessun articolo assegnato.')
    }
    if (!avviso) err.push('Scegli l\'avviso di vendita in PDF.')
    return err
  }

  const artDi = (l) => articoli.filter(a => l.articolo_ids?.includes(a.id))

  // Foto di un lotto: Map articolo -> file, più il conto di quelle non scaricate
  const scaricaFoto = async (l) => {
    const ids = l.articolo_ids || []
    const { data, error } = await supabase.from('foto').select('articolo_id, url, sort_order, created_at').in('articolo_id', ids).order('sort_order').order('created_at')
    if (error) throw error
    const righeFoto = await firmaFoto(data || []); const mappa = new Map(); let mancanti = 0
    const ordinate = artDi(l).flatMap(a => righeFoto.filter(f => f.articolo_id === a.id))
    for (let i = 0; i < ordinate.length; i += 6) {
      const ris = await Promise.all(ordinate.slice(i, i + 6).map(async (f, j) => {
        try { const r = await fetch(f.url); if (!r.ok) throw 0; const b = await r.blob(); const est = b.type === 'image/png' ? 'png' : 'jpg'; return new File([b], `foto-${i + j + 1}.${est}`, { type: b.type || 'image/jpeg' }) } catch { return null }
      }))
      ris.forEach((f, j) => { if (!f) { mancanti++; return } const id = ordinate[i + j].articolo_id; mappa.set(id, [...(mappa.get(id) || []), f]) })
    }
    return { mappa, mancanti }
  }
  const creaReport = async (l, mappa) => {
    const { reportFotograficoLotto } = await import('../lib/reportPdf')
    const b = await reportFotograficoLotto({
      proc, lotto: righe[l.id].titolo, esperimento: e.esperimento, articoli: artDi(l), fotoDi: id => mappa.get(id) || [], conNote,
      logo: localStorage.getItem('ip_logo') || '', studio: localStorage.getItem('ip_studio_nome') || 'Procedure Gestite e Servizi S.r.l.',
    })
    return new File([b], `Report fotografico - ${righe[l.id].codice.replace(/[^\w.-]+/g, '_')}.pdf`, { type: 'application/pdf' })
  }
  const vediReport = async (l) => {
    const w = window.open('', '_blank'); setStato(`Preparo il report del lotto ${l.numero}…`)
    try { const { mappa } = await scaricaFoto(l); const u = URL.createObjectURL(await creaReport(l, mappa)); if (w) w.location = u; else notify('Abilita i popup per vedere il report', 'warn') } catch (x) { w?.close(); notify('Errore: ' + x.message, 'err') }
    setStato('')
  }

  const dt = (s) => s.replace('T', ' ') + ':00'
  const numero = [proc?.num, proc?.anno].filter(Boolean).join('/')
  const sigla = /^liquidazione|^concordato|^fallimento/i.test(fmtTipo(proc?.tipo)) ? fmtTipo(proc.tipo).split(/\s+/).filter(w => w.length > 3).map(w => w[0].toUpperCase() + '.').join('') : ''
  const datiProc = { nome: [sigla, numero, proc?.nome].filter(Boolean).join(' ').slice(0, 120), soggetto: proc?.nome || '', numero, tribunale: proc?.tribunale || '', giudice: proc?.giudice || '', curatore: proc?.curatore || '' }
  const pacchetto = (nFoto) => scelti.map(l => {
    const r = righe[l.id], arts = artDi(l), base = numIt(r.base), minima = numIt(r.minima), titolo = r.titolo.trim()
    return {
      id: l.id, codice: r.codice.trim(), titolo, base, minima, esperimento: Number(e.esperimento), rilancio: numIt(e.rilancio), cauzione: numIt(e.cauzione), commissione: numIt(e.commissione),
      prolungamento: numIt(e.prolungamento), inizio: dt(e.inizio), fine: dt(e.fine), termineCauzione: dt(e.termineCauzione),
      immobile: arts.some(a => (a.tipologia_siecic || '').includes('IMMOBILE')), modello: arts.length === 1 ? arts[0].modello || '' : '', nFoto: nFoto[l.id] || 0,
      allegati: ['Avviso', 'Report', ...altri.map(f => f.name)], proc: datiProc, procedura: `${fmtTipo(proc.tipo)} ${[proc.num, proc.anno].filter(Boolean).join('/')} ${proc.nome || ''}`,
      descBreve: `<p><strong>${esc(titolo)}</strong><br />${e.esperimento}° esperimento di vendita</p>`, desc: descrizioneLotto({ titolo, lotto: l, arts, e, base, minima }),
    }
  })

  const apri = async () => {
    const err = controlla()
    let url; try { url = new URL(pannello.trim()); if (!SITI.includes(url.origin) || !/^\/admin[^/]+\//.test(url.pathname)) throw 0 } catch { err.push('Indirizzo del pannello non valido: copia quello che vedi quando amministri astemagazine.') }
    if (err.length) { setStato('Astemagazine non è stato aperto. Mancano:\n' + err.map(x => '• ' + x).join('\n')); return }
    const pulito = url.origin + url.pathname.replace(/[^/]*$/, '') + 'index.php'      // senza il codice di sessione
    localStorage.setItem(K_URL, pulito); setPannello(pulito)
    finestra.current = window.open(pulito, 'astemagazine')
    if (!finestra.current) { setStato('Il browser ha bloccato la nuova scheda: consenti i popup per InventPro e riprova.'); return }
    const { data } = await supabase.from('foto').select('articolo_id').in('articolo_id', scelti.flatMap(l => l.articolo_ids || []))
    const n = {}; scelti.forEach(l => { n[l.id] = (data || []).filter(f => l.articolo_ids.includes(f.articolo_id)).length })
    pronti.current = pacchetto(n)
    setStato('Ho aperto astemagazine in un\'altra scheda. Accedi se richiesto, poi premi "Carica da InventPro" nella barra dei preferiti. Lascia aperta questa finestra.')
  }

  // Dialogo con la scheda di astemagazine: si risponde solo a quel sito
  useEffect(() => {
    if (!open) return
    const ascolta = async (ev) => {
      if (!SITI.includes(ev.origin) || !ev.data || ev.source !== finestra.current || !pronti.current) return
      const rispondi = (m) => ev.source.postMessage(m, ev.origin)
      if (ev.data.tipo === 'ip-amag-pronto') { rispondi({ tipo: 'ip-amag-lotti', lotti: pronti.current }); setStato('Lotti inviati ad astemagazine: prosegui in quella scheda e lascia aperta questa finestra.') }
      if (ev.data.tipo === 'ip-amag-chiedi-foto') {
        const l = scelti.find(x => x.id === ev.data.id); if (!l) return
        try {
          const { mappa, mancanti } = await scaricaFoto(l)
          const allegati = [{ nome: `Avviso di vendita - ${e.esperimento}° esp.`, file: await inMemoria(avviso) }, { nome: `Report fotografico - ${e.esperimento}° esp.`.slice(0, 32), file: await creaReport(l, mappa) },
            ...await Promise.all(altri.map(async f => ({ nome: f.name.replace(/\.pdf$/i, '').replace(/[<>={}]/g, ' ').slice(0, 32).trim(), file: await inMemoria(f) })))]
          rispondi({ tipo: 'ip-amag-foto', id: l.id, foto: ev.data.foto ? [...mappa.values()].flat() : [], mancanti, allegati })
        } catch (x) { rispondi({ tipo: 'ip-amag-foto', id: l.id, errore: 'InventPro: ' + x.message, foto: [], allegati: [] }) }
      }
      if (ev.data.tipo === 'ip-amag-fatto') setFatti(f => { const n = { ...f, [ev.data.id]: { codice: ev.data.codice, articolo: ev.data.articolo, asta: ev.data.asta, esp: e.esperimento, quando: new Date().toISOString() } }; localStorage.setItem(K_FATTI, JSON.stringify(n)); return n })
    }
    window.addEventListener('message', ascolta); return () => window.removeEventListener('message', ascolta)
  })

  if (!open || !profile?.is_admin) return null
  // Dopo l'invio i dati non devono cambiare rispetto a quelli già mostrati su astemagazine
  const tocca = (fn) => (...a) => { if (pronti.current) { pronti.current = null; setStato('Hai modificato i dati: premi di nuovo "Apri astemagazine".') } fn(...a) }
  const pdf = (files, fn) => { const v = [...files]; const no = v.find(f => !/\.pdf$/i.test(f.name) || f.size > MAX); if (no) { notify(`${no.name}: serve un PDF fino a 8 MB`, 'warn'); return } fn(v) }

  return (
    <Modal open onClose={onClose} title="Prepara per AsteMagazine" wide
      footer={<>{stato && <div className="alert alert-warn" role="status" style={{ flex: 1, margin: 0, whiteSpace: 'pre-line', maxHeight: '30vh', overflowY: 'auto' }}>{stato}</div>}<button className="btn btn-ghost" onClick={onClose}>Chiudi</button><button className="btn btn-primary" onClick={apri} disabled={!e}>Apri astemagazine</button></>}>
      {!e ? <p>Caricamento…</p> : <>
        <div className="alert alert-warn" style={{ marginBottom: 16 }}>{info} Articoli e aste vengono creati non attivi: li controlli e li attivi tu su astemagazine.</div>
        <div className="form-grid">
          <div className="form-section">Gara (asta a tempo)</div>
          <Campo label="N° esperimento di vendita" value={e.esperimento} onChange={tocca(set('esperimento'))} />
          <Campo label="Rilancio minimo (€)" value={e.rilancio} onChange={tocca(set('rilancio'))} />
          <Campo label="Inizio gara" type="datetime-local" value={e.inizio} onChange={tocca(set('inizio'))} />
          <Campo label="Fine gara" type="datetime-local" value={e.fine} onChange={tocca(set('fine'))} />
          <Campo label="Termine accredito cauzione" type="datetime-local" value={e.termineCauzione} onChange={tocca(set('termineCauzione'))} />
          <Campo label="Prolungamento (minuti)" value={e.prolungamento} onChange={tocca(set('prolungamento'))} />
          <Campo label="Cauzione (%)" value={e.cauzione} onChange={tocca(set('cauzione'))} />
          <Campo label="Diritti d'asta (%)" value={e.commissione} onChange={tocca(set('commissione'))} />
          <div className="form-section">Allegati</div>
          <div className="form-group"><label className="form-label">Avviso di vendita (PDF) *</label>
            <input type="file" accept="application/pdf,.pdf" aria-label="Avviso di vendita in PDF" onChange={tocca(ev => pdf(ev.target.files, v => setAvviso(v[0] || null)))} />
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{avviso ? avviso.name : 'Scegli la versione definitiva, salvata in PDF.'}</div></div>
          <div className="form-group"><label className="form-label">Altri documenti (PDF, facoltativi)</label>
            <input type="file" multiple accept="application/pdf,.pdf" aria-label="Altri documenti in PDF" onChange={tocca(ev => pdf(ev.target.files, setAltri))} />
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{altri.length ? altri.map(f => f.name).join(', ') : 'Perizia, autorizzazione, libretto… Vengono allegati a tutti i lotti scelti.'}</div></div>
          <div className="form-col-full"><label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13 }}><input type="checkbox" checked={conNote} onChange={tocca(ev => setConNote(ev.target.checked))} />
            <span>Riporta le note degli articoli nel report fotografico. Il report viene creato da solo per ogni lotto, senza valori di stima. Il documento è pubblico: prima di includere le note, controlla che non ci siano appunti interni.</span></label></div>
          <div className="form-section">Lotti</div>
        </div>
        {lotti.map(l => { const r = righe[l.id]; if (!r) return null; const m = (k) => tocca(v => setRighe(x => ({ ...x, [l.id]: { ...x[l.id], [k]: v } }))); const f = fatti[l.id]
          return <div key={l.id} style={{ borderTop: '1px solid var(--border)', padding: '12px 0' }}>
            <label style={{ display: 'flex', gap: 8, fontWeight: 600, fontSize: 14, marginBottom: 8 }}><input type="checkbox" checked={r.sel} onChange={ev => m('sel')(ev.target.checked)} />Lotto {l.numero} · {l.articolo_ids?.length || 0} {l.articolo_ids?.length === 1 ? 'articolo' : 'articoli'}</label>
            {f && <div style={{ fontSize: 12, color: 'var(--accent-y)', marginBottom: 8 }}>Già caricato il {new Date(f.quando).toLocaleDateString('it-IT')} ({f.esp}° esperimento): articolo {f.articolo}, asta {f.asta}, codice {f.codice}.</div>}
            {r.sel && <><div className="form-grid">
              <Campo full label="Titolo" value={r.titolo} onChange={m('titolo')} />
              <Campo label="Prezzo base (€)" value={r.base} onChange={m('base')} />
              <Campo label="Offerta minima (€)" value={r.minima} onChange={m('minima')} />
              <Campo label="Codice" value={r.codice} onChange={m('codice')} aiuto="Per un nuovo esperimento lascia lo stesso codice: l'articolo viene aggiornato, non duplicato." />
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnteprima(a => a === l.id ? null : l.id)}>{anteprima === l.id ? 'Nascondi testo' : 'Vedi testo'}</button>{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => vediReport(l)}>Vedi report fotografico</button>
            {anteprima === l.id && <div style={{ background: '#fff', color: '#222', padding: 14, borderRadius: 8, marginTop: 8, fontSize: 13 }} dangerouslySetInnerHTML={{ __html: descrizioneLotto({ titolo: r.titolo, lotto: l, arts: artDi(l), e, base: numIt(r.base), minima: numIt(r.minima) }) }} />}</>}
          </div> })}
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="form-section">Collegamento</div>
          <Campo full label="Indirizzo del pannello di astemagazine" value={pannello} onChange={setPannello} aiuto="Si inserisce una volta sola e resta salvato solo su questo browser." />
          <div className="form-col-full" style={{ fontSize: 13 }}>Solo la prima volta: trascina questo pulsante nella barra dei preferiti (Ctrl+Maiusc+B per mostrarla).{' '}
            <a ref={linkRef} onClick={ev => ev.preventDefault()} draggable className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', cursor: 'grab' }}>Carica da InventPro</a></div>
        </div>
      </>}
    </Modal>
  )
}
