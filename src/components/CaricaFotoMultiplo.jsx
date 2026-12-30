import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Modal } from './layout'
import { Camera } from 'lucide-react'
import { abbinaFoto } from '../lib/abbinaFoto'

const BUCKET = 'foto-inventario'
const IN_PARALLELO = 4

function Elenco({ titolo, righe }) {
  if (!righe.length) return null
  return (
    <details style={{ marginBottom: 12, fontSize: 12 }}>
      <summary style={{ cursor: 'pointer' }}>{titolo}: {righe.length}</summary>
      <div style={{ maxHeight: 160, overflowY: 'auto', marginTop: 6, color: 'var(--text3)' }}>
        {righe.map((r, i) => <div key={i} style={{ padding: '2px 0' }}>{r}</div>)}
      </div>
    </details>
  )
}

export default function CaricaFotoMultiplo({ procId, onClose, onFine, notify }) {
  const [piano, setPiano] = useState(null)
  const [fase, setFase] = useState('scelta')   // scelta | lettura | pronto | carica | finito
  const [fatti, setFatti] = useState(0)
  const [errori, setErrori] = useState([])

  const scegli = async (e) => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (!files.length) return
    setFase('lettura')
    try {
      const [a, f] = await Promise.all([
        supabase.from('articoli').select('id, desc_breve, note').eq('proc_id', procId),
        supabase.from('foto').select('articolo_id, storage_path').eq('proc_id', procId),
      ])
      if (a.error) throw a.error
      if (f.error) throw f.error
      const conteggio = {}
      for (const x of f.data) conteggio[x.articolo_id] = (conteggio[x.articolo_id] || 0) + 1
      setPiano({ ...abbinaFoto(files, a.data, f.data), conteggio })
      setErrori([]); setFatti(0); setFase('pronto')
    } catch (err) { notify('Errore: ' + err.message, 'err'); setFase('scelta') }
  }

  const carica = async () => {
    setFase('carica')
    const conteggio = { ...piano.conteggio }
    const coda = piano.daCaricare.map(x => {
      const ordine = conteggio[x.articolo.id] || 0
      conteggio[x.articolo.id] = ordine + 1
      return { ...x, ordine }
    })
    const falliti = []
    const lavora = async () => {
      for (let x = coda.shift(); x; x = coda.shift()) {
        const path = `${procId}/${x.articolo.id}/${Date.now()}_${Math.random().toString(36).slice(2)}__${x.nome}`
        try {
          const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, x.file)
          if (upErr) throw upErr
          const { error: dbErr } = await supabase.from('foto').insert({
            articolo_id: x.articolo.id, proc_id: procId, storage_path: path,
            url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, sort_order: x.ordine,
          })
          if (dbErr) { await supabase.storage.from(BUCKET).remove([path]); throw dbErr }
        } catch (err) { falliti.push(`${x.file.name}: ${err.message}`) }
        setFatti(n => n + 1)
      }
    }
    await Promise.all(Array.from({ length: IN_PARALLELO }, lavora))
    const ok = piano.daCaricare.length - falliti.length
    setErrori(falliti); setFase('finito')
    notify(falliti.length ? `Caricate ${ok} foto, ${falliti.length} non riuscite` : `Caricate ${ok} foto`, falliti.length ? 'warn' : 'ok', 5000)
    onFine()
  }

  const tot = piano?.daCaricare.length || 0
  const occupato = fase === 'carica' || fase === 'lettura'

  return (
    <Modal open onClose={() => { if (!occupato) onClose() }} title="Carica foto in blocco">
      <div style={{ padding: '8px 0' }}>
        <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>
          Seleziona tutte le foto insieme. Ogni file va all'articolo con lo stesso numero:
          <b> 012_…jpg</b> alla nota che inizia con "Foto n. 12", <b>IMM_03_…jpg</b> a "Immagine IMM_03".
          I dati degli articoli non vengono modificati.
        </p>
        {!occupato && (
          <label className="btn btn-ghost" style={{ cursor: 'pointer', marginBottom: 16 }}>
            <Camera size={14} /> {piano ? 'Scegli altre foto' : 'Scegli le foto'}
            <input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={scegli} />
          </label>
        )}
        {fase === 'lettura' && <p style={{ fontSize: 13 }}>Abbino le foto agli articoli…</p>}
        {piano && fase !== 'lettura' && (<>
          <div style={{ fontWeight: 600, marginBottom: 12 }}>
            {fase === 'pronto' && `${tot} foto da caricare su ${new Set(piano.daCaricare.map(x => x.articolo.id)).size} articoli`}
            {fase === 'carica' && `Caricamento: ${fatti} di ${tot}. Non chiudere la pagina.`}
            {fase === 'finito' && `Finito: ${tot - errori.length} foto caricate su ${tot}`}
          </div>
          {(fase === 'carica' || fase === 'finito') && <progress value={fatti} max={tot || 1} style={{ width: '100%', marginBottom: 12 }} />}
          {fase === 'pronto' && <Elenco titolo="Abbinamenti" righe={piano.daCaricare.map(x => `${x.file.name} → ${x.articolo.desc_breve}`)} />}
          <Elenco titolo="File non caricati" righe={piano.scartati.map(x => `${x.nome}: ${x.motivo}`)} />
          <Elenco titolo="Articoli che restano senza foto" righe={piano.senzaFoto.map(a => a.desc_breve || '—')} />
          <Elenco titolo="Errori (riseleziona le stesse foto per riprovare: quelle già caricate vengono saltate)" righe={errori} />
        </>)}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
          <button className="btn btn-ghost" onClick={onClose} disabled={occupato}>{fase === 'finito' ? 'Chiudi' : 'Annulla'}</button>
          {fase === 'pronto' && <button className="btn btn-primary" onClick={carica} disabled={!tot}>Carica {tot} foto</button>}
        </div>
      </div>
    </Modal>
  )
}
