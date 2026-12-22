// Esito dell'asta (aggiudicata o deserta, lotto per lotto) e nuovo esperimento per i lotti deserti
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { Modal } from './layout'
import { numIt, unisci } from './AsteMagazine'

const RIDUZIONE = '25'
const it = (n) => Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })
const cent = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const leggiLm = (av) => { try { return JSON.parse(av.lotti_manual || '[]') || [] } catch { return [] } }
export const asincrona = (m) => (m || '').startsWith('asincrona')

// Fine prevista della gara (per le sincrone, il giorno e l'ora dell'asta)
export const fineGara = (av) => asincrona(av.modalita) && av.data_avviso ? unisci(av.data_avviso, leggiLm(av)[0]?._oraTermine) : unisci(av.data_asta, av.ora_asta)

// Lotti di un avviso, presi dalla procedura o scritti a mano, con i prezzi di quell'esperimento
export function lottiAvviso(av, lotti) {
  const fissi = av.pubblicazione?.prezzi || {}, abb = numIt(av.abbattimento) || 0
  const db = (av.lotti_ids || []).length ? lotti.filter(l => av.lotti_ids.includes(l.id)) : null
  const grezzi = db ? db.map(l => ({ id: l.id, nome: `Lotto ${l.numero}${l.nome ? ' \u00b7 ' + l.nome : ''}`, base: l.prezzo_base, minima: l.offerta_minima, rilancio: l.rilancio_min, ...(fissi[l.id] || {}) }))
    : leggiLm(av).map((l, i) => ({ id: 'm' + i, nome: l.nome || l.desc || `Lotto ${i + 1}`, base: l.base, minima: l.offertaMinima, rilancio: l.rilancio, ...(fissi['m' + i] || {}) }))
  return grezzi.map(l => {
    const base = numIt(l.base || av.prezzo_base), m = numIt(l.minima || ((grezzi.length === 1 || !l.base) && av.offerta_minima) || '')
    return { ...l, daDb: !!db, base, minima: !isNaN(m) ? m : abb > 0 ? cent(base * (1 - abb / 100)) : base }
  })
}

export function riepilogoEsito(av) {
  const e = Object.values(av.pubblicazione?.esiti || {}); if (!e.length) return null
  const agg = e.filter(x => x.esito === 'aggiudicata'), des = e.length - agg.length
  if (e.length === 1) return { testo: agg.length ? `Aggiudicata${agg[0].importo ? ' \u20ac ' + it(agg[0].importo) : ''}` : 'Deserta', deserti: des }
  return { testo: [agg.length && `${agg.length} ${agg.length === 1 ? 'lotto aggiudicato' : 'lotti aggiudicati'}`, des && `${des} ${des === 1 ? 'deserto' : 'deserti'}`].filter(Boolean).join(', '), deserti: des }
}

const Riquadro = ({ children }) => <div className="alert alert-warn" style={{ marginBottom: 16, whiteSpace: 'pre-line' }}>{children}</div>
const Dato = ({ label, value, onChange, type = 'text', aiuto }) => (
  <div className="form-group"><label className="form-label">{label}</label>
    <input className="form-input" type={type} value={value} aria-label={label} onChange={ev => onChange(ev.target.value)} />
    {aiuto && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{aiuto}</div>}</div>)

export default function EsitoAsta({ avvisoId, proc, passo: passoIniziale = 'esito', onClose, onCreato }) {
  const { notify } = useStore()
  const [d, setD] = useState(null)
  const [passo, setPasso] = useState(passoIniziale)
  const [esiti, setEsiti] = useState({})
  const [errore, setErrore] = useState('')
  const [salvo, setSalvo] = useState(false)
  // Nuovo esperimento
  const [modo, setModo] = useState('pct')            // 'pct' = percentuale uguale per tutti, 'fisso' = importo per lotto
  const [rid, setRid] = useState(RIDUZIONE)
  const [prezzi, setPrezzi] = useState({})
  const [date, setDate] = useState({ inizio: '', fine: '', termine: '' })

  const carica = async () => {
    const [a, l, t] = await Promise.all([
      supabase.from('avvisi').select('*').eq('id', avvisoId).maybeSingle(),
      supabase.from('lotti').select('*').eq('proc_id', proc.id).order('numero'),
      supabase.from('avvisi').select('id,n_esperimento,lotti_ids').eq('proc_id', proc.id),
    ])
    if (a.error || l.error || t.error) throw a.error || l.error || t.error
    if (!a.data) throw new Error('avviso non trovato')
    const righe = lottiAvviso(a.data, l.data || [])
    setD({ av: a.data, lotti: l.data || [], righe, tutti: t.data || [] })
    setEsiti(Object.fromEntries(righe.map(r => { const s = a.data.pubblicazione?.esiti?.[r.id]; return [r.id, { esito: s?.esito || '', importo: s?.importo ? it(s.importo) : '' }] })))
  }
  useEffect(() => { let vivo = true; carica().catch(x => vivo && setErrore(x.message)); return () => { vivo = false } }, [avvisoId])

  const av = d?.av, righe = d?.righe || []
  const deserti = righe.filter(r => esiti[r.id]?.esito === 'deserta')
  const asin = asincrona(av?.modalita)
  const nEsp = (parseInt(av?.n_esperimento) || 1) + 1

  const salvaEsiti = async () => {
    setErrore('')
    const manca = righe.filter(r => !esiti[r.id].esito)
    if (manca.length === righe.length) { setErrore('Indica l\'esito di almeno un lotto.'); return }
    const senza = righe.filter(r => esiti[r.id].esito === 'aggiudicata' && !(numIt(esiti[r.id].importo) > 0))
    if (senza.length) { setErrore('Inserisci l\'importo di aggiudicazione: ' + senza.map(r => r.nome).join(', ') + '.'); return }
    const sotto = righe.filter(r => esiti[r.id].esito === 'aggiudicata' && numIt(esiti[r.id].importo) < r.minima)
    if (sotto.length && !confirm('Importo inferiore all\'offerta minima per ' + sotto.map(r => r.nome).join(', ') + '. Confermi?')) return
    setSalvo(true)
    try {
      const { data: ora, error: e1 } = await supabase.from('avvisi').select('pubblicazione').eq('id', avvisoId).maybeSingle(); if (e1) throw e1
      const quando = new Date().toISOString()
      const nuovi = Object.fromEntries(righe.filter(r => esiti[r.id].esito).map(r => [r.id, { esito: esiti[r.id].esito, ...(esiti[r.id].esito === 'aggiudicata' ? { importo: cent(numIt(esiti[r.id].importo)) } : {}), quando }]))
      // I prezzi di questo esperimento si fissano qui: se poi il lotto cambia prezzo, l'avviso concluso resta com'era
      const prezziFissi = ora?.pubblicazione?.prezzi || Object.fromEntries(righe.map(r => [r.id, { base: it(r.base), minima: it(r.minima), rilancio: r.rilancio || '' }]).filter(([, p]) => !/NaN/.test(p.base)))
      const { data, error } = await supabase.from('avvisi').update({ pubblicazione: { ...(ora?.pubblicazione || {}), esiti: nuovi, prezzi: prezziFissi } }).eq('id', avvisoId).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('avviso non aggiornato')
      notify('Esito salvato', 'ok')
      if (deserti.length) { await carica(); setPasso('nuovo') } else onClose()
    } catch (x) { setErrore('Esito non salvato: ' + x.message) }
    setSalvo(false)
  }

  // ── Nuovo esperimento ────────────────────────────────────────────────
  const calcola = (r) => {
    const rapporto = r.base > 0 ? r.minima / r.base : 1            // l'offerta minima mantiene la stessa proporzione sulla base
    const p = prezzi[r.id] || {}
    const base = modo === 'pct' ? cent(r.base * (1 - numIt(rid) / 100)) : numIt(p.base)
    const minima = p.minima !== undefined && p.minima !== '' ? numIt(p.minima) : cent(base * rapporto)
    return { base, minima }
  }
  const cambiaModo = (m) => { if (m === 'fisso') setPrezzi(Object.fromEntries(deserti.map(r => { const c = calcola(r); return [r.id, { base: isNaN(c.base) ? '' : it(c.base) }] }))); else setPrezzi({}); setModo(m) }
  const setPrezzo = (id, k, v) => setPrezzi(p => ({ ...p, [id]: { ...(p[id] || {}), [k]: v, ...(k === 'base' ? { minima: undefined } : {}) } }))

  const crea = async () => {
    setErrore('')
    const err = []
    if (modo === 'pct' && !(numIt(rid) >= 0 && numIt(rid) < 100)) err.push('riduzione tra 0 e 100%')
    for (const r of deserti) { const c = calcola(r); if (!(c.base > 0)) err.push(r.nome + ': prezzo base'); else if (!(c.minima > 0 && c.minima <= c.base)) err.push(r.nome + ': offerta minima, non superiore alla base') }
    if (!date.inizio) err.push(asin ? 'inizio gara' : 'giorno e ora dell\'asta')
    if (asin && !date.fine) err.push('fine gara')
    if (!date.termine) err.push('termine per le offerte')
    if (asin && date.inizio && date.fine && date.fine <= date.inizio) err.push('la fine deve essere dopo l\'inizio')
    if (date.termine && (asin ? date.fine && date.termine > date.fine : date.inizio && date.termine > date.inizio)) err.push('il termine per le offerte deve precedere ' + (asin ? 'la fine della gara' : 'l\'asta'))
    if (date.inizio && new Date(asin ? date.fine || date.inizio : date.inizio) <= new Date()) err.push('le date sono già passate')
    if (err.length) { setErrore('Da sistemare:\n' + err.map(x => '\u2022 ' + x).join('\n')); return }
    const idsDb = deserti.filter(r => r.daDb).map(r => r.id)
    if (d.tutti.some(a => a.id !== avvisoId && parseInt(a.n_esperimento) === nEsp && (a.lotti_ids || []).some(i => idsDb.includes(i))) && !confirm(`Esiste già un avviso del ${nEsp}° esperimento con questi lotti. Ne creo un altro?`)) return
    const diversi = deserti.filter(r => r.daDb && !(numIt(d.lotti.find(l => l.id === r.id)?.prezzo_base || av.prezzo_base) === r.base))
    if (diversi.length && !confirm('Il prezzo salvato in ' + diversi.map(r => r.nome).join(', ') + ' è diverso da quello di questo esperimento: verrà sostituito con il nuovo. Continuo?')) return

    setSalvo(true)
    const fatti = []
    try {
      const nuovi = Object.fromEntries(deserti.map(r => [r.id, calcola(r)]))
      // Percentuale di abbattimento se vale per tutti, altrimenti offerta minima scritta su ciascun lotto
      const abbVecchio = numIt(av.abbattimento) || 0
      const pctComune = [abbVecchio, ...deserti.map(r => cent((1 - nuovi[r.id].minima / nuovi[r.id].base) * 100))].find(p => deserti.every(r => cent(nuovi[r.id].base * (1 - p / 100)) === nuovi[r.id].minima))
      const [gi, oi] = date.inizio.split('T'), [gf, of] = date.fine.split('T'), [gt, ot] = date.termine.split('T')
      const vecchi = leggiLm(av), { id: _i, created_at: _c, updated_at: _u, ...resto } = av
      const conti = Object.fromEntries(Object.entries(vecchi[0] || {}).filter(([k]) => k.startsWith('_')))
      const manuali = d.righe[0]?.daDb ? [{ desc: '', qta: 1, base: '', offertaMinima: '', rilancio: '' }] : vecchi.filter((_, i) => nuovi['m' + i]).map(l => ({ ...l }))
      if (!d.righe[0]?.daDb) deserti.forEach((r, k) => { manuali[k].base = it(nuovi[r.id].base); manuali[k].offertaMinima = pctComune === undefined ? it(nuovi[r.id].minima) : '' })
      manuali[0] = { ...manuali[0], ...conti, _termineOfferte: gt, ...(asin ? { _oraOfferte: ot, _oraTermine: of } : { _oraTermine: ot }) }
      const somma = (k) => it(deserti.reduce((s, r) => s + nuovi[r.id][k], 0))
      // 1. i lotti prendono il nuovo prezzo; se qualcosa non riesce si torna indietro
      for (const r of deserti.filter(x => x.daDb)) {
        const l = d.lotti.find(x => x.id === r.id)
        const { data, error } = await supabase.from('lotti').update({ prezzo_base: it(nuovi[r.id].base), offerta_minima: pctComune === undefined ? it(nuovi[r.id].minima) : null }).eq('id', r.id).select('id')
        if (error) throw error
        if (!data?.length) throw new Error(r.nome + ' non aggiornato')
        fatti.push(l)
      }
      // 2. nuovo avviso: stesse condizioni, solo i lotti deserti
      const { data: creato, error } = await supabase.from('avvisi').insert({
        ...resto, n_esperimento: String(nEsp), data_asta: gi, ora_asta: oi, data_avviso: asin ? gf : null, lotti_ids: idsDb, lotti_manual: JSON.stringify(manuali),
        prezzo_base: somma('base'), offerta_minima: somma('minima'), abbattimento: pctComune ? String(pctComune) : null,
        offerta_irrev: false, offerta_irrev_data: null, offerta_irrev_importo: null, testo_avvisa: null, status: 'bozza', pubblicazione: null,
      }).select('id').single()
      if (error) throw error
      notify(`Avviso del ${nEsp}° esperimento creato: controllalo e premi "Genera"`, 'ok', 6000)
      onCreato(creato.id)
    } catch (x) {
      const persi = []
      for (const l of fatti) { const { error } = await supabase.from('lotti').update({ prezzo_base: l.prezzo_base, offerta_minima: l.offerta_minima }).eq('id', l.id); if (error) persi.push(l.numero) }
      setErrore('Nuovo avviso non creato: ' + x.message + (persi.length ? `. Attenzione: ricontrolla il prezzo dei lotti ${persi.join(', ')}.` : fatti.length ? '. I prezzi dei lotti sono tornati come prima.' : ''))
      setSalvo(false)
    }
  }

  const titolo = passo === 'esito' ? `Esito dell'asta${av?.n_esperimento ? ' \u00b7 ' + parseInt(av.n_esperimento) + '° esperimento' : ''}` : `Nuovo avviso \u00b7 ${nEsp}° esperimento`
  return (
    <Modal open onClose={onClose} title={titolo} wide footer={<>
      {errore && <div className="alert alert-warn" role="status" style={{ flex: 1, margin: 0, whiteSpace: 'pre-line', maxHeight: '30vh', overflowY: 'auto' }}>{errore}</div>}
      <button className="btn btn-ghost" onClick={onClose}>{passo === 'nuovo' ? 'Più tardi' : 'Annulla'}</button>
      {d && (passo === 'esito'
        ? <button className="btn btn-primary" onClick={salvaEsiti} disabled={salvo}>{salvo ? 'Salvataggio…' : 'Salva esito'}</button>
        : <button className="btn btn-primary" onClick={crea} disabled={salvo || !deserti.length}>{salvo ? 'Creazione…' : 'Crea nuovo avviso'}</button>)}</>}>
      {!d ? <p>{errore ? 'Non riesco ad aprire l\'avviso.' : 'Caricamento…'}</p> : passo === 'esito' ? <>
        {!righe.length && <Riquadro>Questo avviso non ha lotti.</Riquadro>}
        {righe.length > 1 && <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEsiti(Object.fromEntries(righe.map(r => [r.id, { esito: 'deserta', importo: '' }])))}>Tutti deserti</button></div>}
        {righe.map(r => { const s = esiti[r.id], set = (x) => setEsiti(v => ({ ...v, [r.id]: { ...v[r.id], ...x } }))
          return <div key={r.id} style={{ borderTop: '1px solid var(--border)', padding: '12px 0' }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{r.nome}</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', margin: '2px 0 8px' }}>Base € {isNaN(r.base) ? '\u2014' : it(r.base)} · offerta minima € {isNaN(r.minima) ? '\u2014' : it(r.minima)}</div>
            <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
              {[['deserta', 'Deserta'], ['aggiudicata', 'Aggiudicata']].map(([v, t]) => <label key={v} style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="radio" name={'esito-' + r.id} checked={s.esito === v} onChange={() => set({ esito: v })} />{t}</label>)}
              {s.esito === 'aggiudicata' && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>a €<input className="form-input" style={{ width: 150 }} value={s.importo} placeholder="Es: 1.200,00" aria-label={'Importo di aggiudicazione ' + r.nome} onChange={ev => set({ importo: ev.target.value })} /></label>}
            </div></div> })}
      </> : <>
        <Riquadro>Condizioni, conti e testi si riprendono dall'avviso precedente. Controlla che riduzione, numero di esperimenti e date siano quelli autorizzati.</Riquadro>
        <div className="form-grid">
          <div className="form-section">Nuovo prezzo</div>
          <div className="form-col-full" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, alignItems: 'center' }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="radio" name="modo" checked={modo === 'pct'} onChange={() => cambiaModo('pct')} />Riduzione del</label>
            <input className="form-input" style={{ width: 80 }} value={rid} disabled={modo !== 'pct'} aria-label="Riduzione in percentuale" onChange={ev => { setRid(ev.target.value); setPrezzi({}) }} /> %
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="radio" name="modo" checked={modo === 'fisso'} onChange={() => cambiaModo('fisso')} />Importo fisso</label>
          </div>
          <div className="form-col-full">
            {deserti.map(r => { const c = calcola(r), p = prezzi[r.id] || {}
              return <div key={r.id} style={{ borderTop: '1px solid var(--border)', padding: '10px 0', display: 'grid', gridTemplateColumns: 'minmax(180px,1fr) 170px 170px', gap: 12, alignItems: 'end' }}>
                <div><div style={{ fontWeight: 600, fontSize: 14 }}>{r.nome}</div><div style={{ fontSize: 13, color: 'var(--text2)' }}>Prima: base € {it(r.base)}, minima € {it(r.minima)}</div></div>
                <label style={{ fontSize: 12, color: 'var(--text2)' }}>Nuova base €<input className="form-input" aria-label={'Nuova base ' + r.nome} readOnly={modo === 'pct'} value={modo === 'pct' ? (isNaN(c.base) ? '' : it(c.base)) : p.base ?? ''} onChange={ev => setPrezzo(r.id, 'base', ev.target.value)} /></label>
                <label style={{ fontSize: 12, color: 'var(--text2)' }}>Offerta minima €<input className="form-input" aria-label={'Nuova minima ' + r.nome} value={p.minima ?? (isNaN(c.minima) ? '' : it(c.minima))} onChange={ev => setPrezzo(r.id, 'minima', ev.target.value)} /></label>
              </div> })}
            {!deserti.length && <p style={{ fontSize: 13 }}>Nessun lotto deserto in questo avviso.</p>}
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>L'offerta minima mantiene la stessa proporzione di prima, ma puoi cambiarla.</div>
          </div>
          <div className="form-section">Nuove date</div>
          <Dato label={asin ? 'Inizio gara' : 'Giorno e ora dell\'asta'} type="datetime-local" value={date.inizio} onChange={v => setDate(x => ({ ...x, inizio: v }))} />
          {asin && <Dato label="Fine gara" type="datetime-local" value={date.fine} onChange={v => setDate(x => ({ ...x, fine: v }))} />}
          <Dato label="Termine presentazione offerte" type="datetime-local" value={date.termine} onChange={v => setDate(x => ({ ...x, termine: v }))} />
        </div>
      </>}
    </Modal>
  )
}
