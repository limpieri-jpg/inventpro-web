import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore'
import { Topbar, Spinner, Modal, Empty } from '../components/layout'
import { supabase } from '../lib/supabase'
import { callAI } from '../lib/ai'
import { normProc } from '../lib/tipo'
import { terminiProc } from '../lib/genere'
import { ArrowLeft, Edit, MapPin, Package, Layers, FileText, Plus, Trash2, Download, Archive, Image } from 'lucide-react'
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, AlignmentType, BorderStyle, WidthType, ShadingType, LevelFormat, ImageRun, Header, Footer } from 'docx'
import { firmaFoto, urlFirmato } from '../lib/foto'

function fmtDate(d) { if (!d) return '—'; return new Date(d).toLocaleDateString('it-IT') }
function fmtEur(n) {
  if (n === null || n === undefined || n === '') return '\u2014'
  const num = Number(n)
  if (isNaN(num)) return '\u2014'
  const [int, dec] = num.toFixed(2).split('.')
  const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return '\u20ac\u00a0' + intFmt + ',' + dec
}

const TIPI = ['Liquidazione Giudiziale', 'Liquidazione Controllata', 'Fallimento', 'Concordato Preventivo', 'Concordato in Continuità', 'Liquidazione Coatta', 'Amministrazione Straordinaria', 'Altro']
const STATUS_OPTIONS = ['attiva', 'chiusa', 'sospesa']
const TIPI_SEDE = ['legale', 'operativa', 'magazzino', 'altra']
const STATUS_BADGE = { attiva: { cls: 'badge-green', label: 'Attiva' }, chiusa: { cls: 'badge-gray', label: 'Chiusa' }, sospesa: { cls: 'badge-yellow', label: 'Sospesa' } }

function ProcForm({ proc, onSave, onClose }) {
  const { notify } = useStore()
  const [form, setForm] = useState({ ...proc })
  const [loading, setLoading] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const inp = (k, type = 'text') => ({ value: form[k] || '', type, onChange: e => set(k, e.target.value), className: 'form-input' })
  const handleSave = async () => {
    if (!form.nome) { notify('Inserisci il nome', 'warn'); return }
    setLoading(true)
    try {
      // Rimuove campi relazionali non colonne della tabella
      const { sedi: _, lotti_articoli: __, ...formClean } = form
      const { data, error } = await supabase.from('procedure').update(formClean).eq('id', proc.id).select('*, sedi(*)').single()
      if (error) throw error
      notify('Procedura aggiornata', 'ok')
      onSave(data)
    } catch (e) { notify('Errore: ' + e.message, 'err') }
    finally { setLoading(false) }
  }
  return (
    <>
      <div className="form-grid">
        <div className="form-section">Dati principali</div>
        <div className="form-col-full form-group"><label className="form-label">Denominazione *</label><input {...inp('nome')} /></div>
        <div className="form-group"><label className="form-label">Tipo procedura</label><select {...inp('tipo')}>{TIPI.map(t => <option key={t}>{t}</option>)}</select></div>
        <div className="form-group"><label className="form-label">Stato</label><select {...inp('status')}>{STATUS_OPTIONS.map(s => <option key={s}>{s}</option>)}</select></div>
        <div className="form-group"><label className="form-label">N. R.G.</label><input {...inp('num')} /></div>
        <div className="form-group"><label className="form-label">Anno</label><input {...inp('anno')} /></div>
        <div className="form-group"><label className="form-label">Tribunale</label><input {...inp('tribunale')} /></div>
        <div className="form-group"><label className="form-label">Giudice Delegato</label><input {...inp('giudice')} /></div>
        <div className="form-group"><label className="form-label">Professionista</label><input {...inp('curatore')} placeholder="Es. Dott. Mario Rossi" /></div>
        <div className="form-group"><label className="form-label">Commissionario</label><input {...inp('commissionario')} /></div>
        <div className="form-section">Date e sentenza</div>
        <div className="form-group"><label className="form-label">Data apertura</label><input {...inp('data_apertura', 'date')} /></div>
        <div className="form-group"><label className="form-label">N. sentenza/decreto</label><input {...inp('sentenza_num')} /></div>
        <div className="form-section">Dati fiscali</div>
        <div className="form-group"><label className="form-label">Codice Fiscale</label><input {...inp('cf')} /></div>
        <div className="form-group"><label className="form-label">P.IVA</label><input {...inp('piva')} /></div>
        <div className="form-col-full form-group"><label className="form-label">PEC procedura</label><input {...inp('pec', 'email')} /></div>

        {/* Conti correnti procedura */}
        <div className="form-section">Conti correnti procedura</div>
        <div className="form-col-full" style={{display:'flex',flexDirection:'column',gap:10}}>
          {(form.conti_cc || []).map((cc, i) => (
            <div key={i} style={{display:'grid',gridTemplateColumns:'2fr 1fr 1fr auto',gap:8,alignItems:'end',background:'var(--bg2)',borderRadius:8,padding:'10px 12px'}}>
              <div className="form-group" style={{margin:0}}>
                <label className="form-label" style={{fontSize:11}}>IBAN</label>
                <input className="form-input" value={cc.iban||''} style={{fontFamily:'monospace'}}
                  onChange={e => set('conti_cc', form.conti_cc.map((x,j)=>j===i?{...x,iban:e.target.value}:x))}
                  placeholder="IT00 X000 0000 0000 0000 0000 000"/>
              </div>
              <div className="form-group" style={{margin:0}}>
                <label className="form-label" style={{fontSize:11}}>Banca</label>
                <input className="form-input" value={cc.banca||''}
                  onChange={e => set('conti_cc', form.conti_cc.map((x,j)=>j===i?{...x,banca:e.target.value}:x))}
                  placeholder="Es. Deutsche Bank"/>
              </div>
              <div className="form-group" style={{margin:0}}>
                <label className="form-label" style={{fontSize:11}}>Intestazione</label>
                <input className="form-input" value={cc.intestazione||''}
                  onChange={e => set('conti_cc', form.conti_cc.map((x,j)=>j===i?{...x,intestazione:e.target.value}:x))}
                  placeholder="Es. Liquidazione Rossi S.r.l."/>
              </div>
              <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-r)',alignSelf:'flex-end'}}
                onClick={()=>set('conti_cc',(form.conti_cc||[]).filter((_,j)=>j!==i))}>
                <Trash2 size={13}/>
              </button>
            </div>
          ))}
          <button className="btn btn-ghost btn-sm" style={{alignSelf:'flex-start'}}
            onClick={()=>set('conti_cc',[...(form.conti_cc||[]),{iban:'',banca:'',intestazione:''}])}>
            <Plus size={13}/> Aggiungi conto corrente
          </button>
          <div style={{fontSize:11,color:'var(--text3)'}}>
            I conti correnti della procedura saranno selezionabili negli avvisi di vendita per il saldo prezzo.
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
        <button className="btn btn-ghost" onClick={onClose}>Annulla</button>
        <button className="btn btn-primary" onClick={handleSave} disabled={loading}>{loading ? 'Salvataggio…' : 'Salva modifiche'}</button>
      </div>
    </>
  )
}

function TabAnagrafica({ proc, onEdit, isAdmin }) {
  const { notify } = useStore()
  const [exporting, setExporting] = useState(false)
  const [exportingFoto, setExportingFoto] = useState(false)
  const [fotoProgress, setFotoProgress] = useState('')

  const qualProf = terminiProc(proc).qualita(proc.tipo || '')
  const fields = [
    ['Tipo procedura', proc.tipo], ['N. R.G.', proc.num && proc.anno ? proc.num+'/'+proc.anno : proc.num],
    ['Tribunale', proc.tribunale], ['Giudice Delegato', proc.giudice], [qualProf, proc.curatore],
    ['Commissionario', proc.commissionario], ['Data apertura', fmtDate(proc.data_apertura)],
    ['N. sentenza', proc.sentenza_num], ['Codice Fiscale', proc.cf], ['P.IVA', proc.piva], ['Stato', proc.status],
    ['PEC', proc.pec],
  ]

  // ── Backup JSON completo ─────────────────────────────────────────────────
  const esportaBackup = async () => {
    setExporting(true)
    try {
      const [{ data: articoli }, { data: lotti }, { data: avvisi }, { data: sedi }] = await Promise.all([
        supabase.from('v_articoli_con_foto').select('*').eq('proc_id', proc.id).order('sort_order'),
        supabase.from('lotti').select('*, lotti_articoli(articolo_id)').eq('proc_id', proc.id).order('numero'),
        supabase.from('avvisi').select('*').eq('proc_id', proc.id).order('created_at'),
        supabase.from('sedi').select('*').eq('proc_id', proc.id),
      ])
      const backup = {
        versione: '1.0',
        data_export: new Date().toISOString(),
        procedura: proc,
        sedi: sedi || [],
        articoli: articoli || [],
        lotti: lotti || [],
        avvisi: avvisi || [],
      }
      const json = JSON.stringify(backup, null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      const nomePulito = (proc.nome || 'procedura').replace(/[^a-zA-Z0-9_]/g, '_')
      const data = new Date().toISOString().slice(0,10)
      const fileName = `backup_${nomePulito}_${data}.json`

      if (window.showSaveFilePicker) {
        try {
          const fh = await window.showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }]
          })
          const w = await fh.createWritable(); await w.write(blob); await w.close()
        } catch(e) {
          if (e.name === 'AbortError') { setExporting(false); return }
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a'); a.href = url; a.download = fileName; a.click(); URL.revokeObjectURL(url)
        }
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = fileName; a.click(); URL.revokeObjectURL(url)
      }
      notify('Backup esportato', 'ok')
    } catch(e) { notify('Errore: ' + e.message, 'err') }
    finally { setExporting(false) }
  }

  // ── Export foto in cartella scelta ───────────────────────────────────────
  const esportaFoto = async () => {
    // Verifica supporto File System Access API
    if (!window.showDirectoryPicker) {
      notify('Il tuo browser non supporta la selezione cartella. Usa Chrome o Edge.', 'warn', 6000); return
    }
    setExportingFoto(true)
    setFotoProgress('Caricamento lista foto…')
    try {
      // Legge le foto dalla tabella foto tramite proc_id
      const { data: fotoRows } = await supabase
        .from('foto')
        .select('id, url, storage_path, sort_order')
        .eq('proc_id', proc.id)
        .order('sort_order')

      const tutte = (await firmaFoto(fotoRows || [])).filter(f => f.url)

      if (tutte.length === 0) { 
        notify('Nessuna foto trovata per questa procedura', 'warn')
        setExportingFoto(false); return 
      }

      // Selezione cartella
      setFotoProgress('Selezione cartella…')
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' })

      // Scarica ogni foto
      let ok = 0, err = 0
      for (let i = 0; i < tutte.length; i++) {
        const f = tutte[i]
        setFotoProgress(`Download foto ${i+1}/${tutte.length}…`)
        try {
          const res = await fetch(f.url)
          const blob = await res.blob()
          const ext = blob.type.split('/')[1] || 'jpg'
          // Usa storage_path come nome file se disponibile, altrimenti id
          const baseName = f.storage_path ? f.storage_path.split('/').pop() : f.id
          const fileName = `${String(i+1).padStart(3,'0')}_${baseName}`
          const fileHandle = await dirHandle.getFileHandle(fileName, { create: true })
          const writable = await fileHandle.createWritable()
          await writable.write(blob)
          await writable.close()
          ok++
        } catch { err++ }
      }
      notify(`Export completato: ${ok} foto salvate${err>0?' ('+err+' errori)':''}`, ok>0?'ok':'warn', 6000)
    } catch(e) {
      if (e.name !== 'AbortError') notify('Errore: ' + e.message, 'err')
    } finally { setExportingFoto(false); setFotoProgress('') }
  }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>
    <div className="card">
      <div className="card-header">
        <div className="card-title">Dati procedura</div>
        <div style={{display:'flex',gap:8}}>
          {isAdmin && <button className="btn btn-ghost btn-sm" onClick={onEdit}><Edit size={13} /> Modifica</button>}
        </div>
      </div>
      <div className="card-body">
        <div className="detail-grid">
          {fields.map(([label, value]) => (
            <div key={label} className="detail-row"
              style={label === 'PEC' || label === qualProf || label === 'Commissionario' ? {gridColumn:'1 / -1'} : {}}>
              <div className="detail-label">{label}</div>
              <div className="detail-value" style={{wordBreak:'break-word'}}>{value || '—'}</div>
            </div>
          ))}
        </div>
        {(proc.conti_cc || []).length > 0 && (
          <div style={{marginTop:16}}>
            <div style={{fontWeight:600,fontSize:12,color:'var(--text3)',textTransform:'uppercase',letterSpacing:1,marginBottom:8}}>Conti correnti procedura</div>
            {(proc.conti_cc || []).map((cc, i) => (
              <div key={i} style={{display:'flex',gap:16,padding:'8px 0',borderBottom:'1px solid var(--border)',fontSize:13,flexWrap:'wrap'}}>
                <span style={{fontFamily:'monospace',fontWeight:600}}>{cc.iban || '—'}</span>
                {cc.banca && <span style={{color:'var(--text2)'}}>{cc.banca}</span>}
                {cc.intestazione && <span style={{color:'var(--text3)'}}>{cc.intestazione}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>

    {/* Card Export */}
    <div className="card">
      <div className="card-header"><div className="card-title">📦 Esporta dati procedura</div></div>
      <div className="card-body">
        <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center'}}>
          <button className="btn btn-ghost" onClick={esportaBackup} disabled={exporting}>
            <Download size={14}/> {exporting ? 'Esportazione…' : 'Backup JSON completo'}
          </button>
          <button className="btn btn-ghost" onClick={esportaFoto} disabled={exportingFoto}>
            <Image size={14}/> {exportingFoto ? (fotoProgress || 'Export in corso…') : 'Esporta foto in cartella'}
          </button>
        </div>
        {exportingFoto && fotoProgress && (
          <div style={{marginTop:10,fontSize:12,color:'var(--text3)'}}>{fotoProgress}</div>
        )}
        <div style={{marginTop:10,fontSize:11,color:'var(--text3)'}}>
          <strong>Backup JSON</strong>: include anagrafica, sedi, articoli, lotti e avvisi in un unico file.<br/>
          <strong>Esporta foto</strong>: scarica tutte le foto della procedura in una cartella a tua scelta (Chrome/Edge).
        </div>
      </div>
    </div>
    </div>
  )
}

function TabSedi({ procId }) {
  const { notify } = useStore()
  const [sedi, setSedi] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editSede, setEditSede] = useState(null)
  const [form, setForm] = useState({ tipo: 'legale', indirizzo: '', civico: '', cap: '', comune: '', provincia: '', note: '', beni_presenti: false })
  const s = (k) => ({ value: form[k] || '', onChange: e => setForm(f => ({ ...f, [k]: e.target.value })), className: 'form-input' })

  useEffect(() => { loadSedi() }, [procId])
  const loadSedi = async () => { const { data } = await supabase.from('sedi').select('*').eq('proc_id', procId).order('sort_order'); setSedi(data || []); setLoading(false) }
  const saveSede = async () => {
    try {
      if (editSede?.id) await supabase.from('sedi').update(form).eq('id', editSede.id)
      else await supabase.from('sedi').insert({ ...form, proc_id: procId })
      notify('Sede salvata', 'ok'); setShowForm(false); setEditSede(null); loadSedi()
    } catch (e) { notify('Errore: ' + e.message, 'err') }
  }
  const deleteSede = async (id) => { if (!confirm('Eliminare questa sede?')) return; await supabase.from('sedi').delete().eq('id', id); loadSedi() }
  const openForm = (sede = null) => { setEditSede(sede); setForm(sede || { tipo: 'legale', indirizzo: '', civico: '', cap: '', comune: '', provincia: '', note: '', beni_presenti: false }); setShowForm(true) }

  if (loading) return <Spinner />
  return (
    <>
      <div className="section-header">
        <div className="section-title">Sedi</div>
        <button className="btn btn-primary btn-sm" onClick={() => openForm()}><Plus size={13} /> Aggiungi sede</button>
      </div>
      {sedi.length === 0 ? <Empty icon="📍" title="Nessuna sede" sub="Aggiungi la sede legale della procedura" /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {sedi.map(s2 => (
            <div key={s2.id} className="card">
              <div className="card-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><MapPin size={14} color="var(--accent)" /><span className="card-title" style={{ textTransform: 'capitalize' }}>{s2.tipo}</span></div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => openForm(s2)}><Edit size={13} /></button>
                  <button className="btn btn-ghost btn-sm" style={{ color: 'var(--accent-r)' }} onClick={() => deleteSede(s2.id)}><Trash2 size={13} /></button>
                </div>
              </div>
              <div className="card-body">
                <div style={{ fontSize: 13, display:'flex', alignItems:'center', gap:8 }}>
                  <span>{[s2.indirizzo, s2.civico].filter(Boolean).join(' ')}{s2.comune && ` — ${[s2.cap, s2.comune, s2.provincia ? '('+s2.provincia+')' : ''].filter(Boolean).join(' ')}`}</span>
                  {s2.beni_presenti && <span style={{fontSize:11,background:'rgba(59,111,255,0.12)',color:'var(--accent)',padding:'2px 8px',borderRadius:6,fontWeight:600}}>📦 Beni presenti</span>}
                </div>
                {s2.note && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{s2.note}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editSede ? 'Modifica sede' : 'Nuova sede'} footer={<><button className="btn btn-ghost" onClick={() => setShowForm(false)}>Annulla</button><button className="btn btn-primary" onClick={saveSede}>Salva</button></>}>
        <div className="form-grid">
          <div className="form-group"><label className="form-label">Tipo sede</label><select className="form-input" value={form.tipo} onChange={e => setForm(f => ({ ...f, tipo: e.target.value }))}>{TIPI_SEDE.map(t => <option key={t}>{t}</option>)}</select></div>
          <div className="form-group"><label className="form-label">Provincia</label><input className="form-input" value={form.provincia || ''} onChange={e => setForm(f => ({ ...f, provincia: e.target.value }))} maxLength={2} /></div>
          <div className="form-group"><label className="form-label">Indirizzo</label><input className="form-input" value={form.indirizzo || ''} onChange={e => setForm(f => ({ ...f, indirizzo: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">N. civico</label><input className="form-input" value={form.civico || ''} onChange={e => setForm(f => ({ ...f, civico: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">CAP</label><input className="form-input" value={form.cap || ''} onChange={e => setForm(f => ({ ...f, cap: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Comune</label><input className="form-input" value={form.comune || ''} onChange={e => setForm(f => ({ ...f, comune: e.target.value }))} /></div>
          <div className="form-col-full form-group"><label className="form-label">Note</label><textarea className="form-input" value={form.note || ''} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} rows={2} /></div>
          <div className="form-col-full form-group" style={{display:'flex',alignItems:'center',gap:12}}>
            <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontSize:13}}>
              <input type="checkbox" checked={!!form.beni_presenti} onChange={e=>setForm(f=>({...f,beni_presenti:e.target.checked}))} style={{width:16,height:16,cursor:'pointer'}}/>
              <span>Beni presenti in questa sede <span style={{color:'var(--text3)',fontSize:12}}>(diventa sede predefinita nell'inventario)</span></span>
            </label>
          </div>
        </div>
      </Modal>
    </>
  )
}

function TabInventarioPreview({ procId }) {
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  useEffect(() => {
    supabase.from('articoli').select('id, val_giud, qta, categoria').eq('proc_id', procId).then(({ data }) => {
      if (!data) return
      const totVal = data.reduce((sum, a) => sum + (Number(a.val_giud) * Number(a.qta || 1)), 0)
      const categorie = [...new Set(data.map(a => a.categoria).filter(Boolean))]
      setStats({ count: data.length, totVal, categorie })
    })
  }, [procId])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {stats && (
        <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
          <div className="stat-card"><div className="stat-label">Articoli totali</div><div className="stat-value stat-blue">{stats.count}</div></div>
          <div className="stat-card"><div className="stat-label">Valore giudiziario</div><div className="stat-value stat-green" style={{ fontSize: 18 }}>{fmtEur(stats.totVal)}</div></div>
          <div className="stat-card"><div className="stat-label">Categorie</div><div className="stat-value">{stats.categorie.length}</div></div>
        </div>
      )}
      <div style={{ textAlign: 'center', padding: 24 }}>
        <button className="btn btn-primary" onClick={() => navigate('/inventario')}><Package size={14} /> Vai all'inventario completo</button>
      </div>
    </div>
  )
}


// ─── Helpers docx mandati ─────────────────────────────────────────────────
const _MW = 11906; const _MM = 1000; const _MCW = _MW - _MM * 2
const _BN = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const _BNS = { top: _BN, bottom: _BN, left: _BN, right: _BN }
const _BT = { style: BorderStyle.SINGLE, size: 1, color: 'AAAAAA' }
const _BTS = { top: _BT, bottom: _BT, left: _BT, right: _BT }
const _J = AlignmentType.JUSTIFIED
const _C = AlignmentType.CENTER
const _R = AlignmentType.RIGHT

function _p(ch, opts = {}) { return new Paragraph({ children: Array.isArray(ch) ? ch : [ch], alignment: _J, ...opts }) }
function _pc(ch, opts = {}) { return new Paragraph({ children: Array.isArray(ch) ? ch : [ch], alignment: _C, ...opts }) }
function _t(text, opts = {}) { return new TextRun({ text: String(text || ''), font: 'Gadugi', size: 22, ...opts }) }
function _b(text, size = 22) { return _t(text, { bold: true, size }) }
function _br() { return new Paragraph({ children: [new TextRun('')], spacing: { before: 60, after: 60 } }) }
function _cell(text, isBold, shade) {
  return new TableCell({ borders: _BNS, width: { size: _MCW / 2, type: WidthType.DXA },
    shading: shade ? { fill: shade, type: ShadingType.CLEAR } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [new Paragraph({ children: [isBold ? _b(text) : _t(text)], alignment: _J })] })
}
function _cellW(text, w, isBold, shade) {
  return new TableCell({ borders: _BNS, width: { size: w, type: WidthType.DXA },
    shading: shade ? { fill: shade, type: ShadingType.CLEAR } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [new Paragraph({ children: [isBold ? _b(text) : _t(text)], alignment: _J })] })
}
function _tblInfo(rows) {
  return new Table({ width: { size: _MCW, type: WidthType.DXA }, columnWidths: [_MCW/2, _MCW/2], borders: _BTS,
    rows: rows.map(([l, v]) => new TableRow({ children: [_cell(l, false, 'EEF2F7'), _cell(v || '')] })) })
}
function _fatt(proc) {
  const sede = (proc.sedi || []).find(s => s.tipo === 'legale') || {}
  const ind = [sede.indirizzo, sede.civico, sede.cap, sede.comune, sede.provincia ? '('+sede.provincia+')' : ''].filter(Boolean).join(' ')
  const w1 = Math.floor(_MCW * 0.4); const w2 = Math.floor(_MCW * 0.45); const w3 = Math.floor(_MCW * 0.15)
  return new Table({ width: { size: _MCW, type: WidthType.DXA }, columnWidths: [_MCW/2, _MCW/2], borders: _BTS, rows: [
    new TableRow({ children: [new TableCell({ borders: _BTS, columnSpan: 2, shading: { fill: '244061', type: ShadingType.CLEAR }, margins: { top: 80, bottom: 80, left: 120, right: 120 }, children: [_pc(_t('INTESTATARIO FATTURA:', { bold: true, color: 'FFFFFF' }))] })] }),
    new TableRow({ children: [_cell('RAGIONE SOCIALE', false, 'EEF2F7'), _cell(proc.nome || '')] }),
    new TableRow({ children: [_cellW('SEDE LEGALE / INDIRIZZO', w1, false, 'EEF2F7'), _cellW(ind || '—', w2), _cellW('COD. SDI', w3, false, 'EEF2F7')] }),
    new TableRow({ children: [_cell('C.F. / P.IVA', false, 'EEF2F7'), _cell([...new Set([proc.cf, proc.piva].filter(Boolean))].join(' / '))] }),
    new TableRow({ children: [_cell('P.E.C. (fatturazione elettronica)', false, 'EEF2F7'), _cell(proc.pec||'')] }),
  ]})
}
function _fmtD(d) { if (!d) return '______'; const dt = new Date(d); return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear() }
function _dl(blob, nome) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = nome
  document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(url), 3000)
}
function _numConf() {
  return { config: [{ reference: 'blt', levels: [{ level: 0, format: LevelFormat.BULLET, text: '-', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 360 } } } }] }] }
}
function _blt(ch) { return new Paragraph({ numbering: { reference: 'blt', level: 0 }, alignment: _J, children: Array.isArray(ch) ? ch : [ch] }) }
// Titolo di clausola numerato ("3. DURATA"): i numeri sono richiamati nel testo (art. 1341 c.c.)
function _secN(n, label) { return _p([_b(n + '.  ' + label)], { keepNext: true }) }
function _ruolo(proc) { return /controllata/i.test(proc.tipo || '') ? 'Liquidatore' : 'Curatore' }
function _hdr(logoB64) {
  const lr = logoB64 ? new ImageRun({ data: logoB64.split(',')[1], transformation: { width: 150, height: 50 }, type: 'png' }) : null
  return new Header({ children: [
    new Paragraph({ children: lr ? [lr] : [_b('PROCEDURE GESTITE E SERVIZI S.R.L.', 20)], alignment: AlignmentType.LEFT }),
    new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '244061', space: 1 } }, spacing: { after: 160 }, children: [] })
  ]})
}
function _ftr() {
  return new Footer({ children: [new Paragraph({
    alignment: _C,
    border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'AAAAAA', space: 1 } },
    children: [
      _b('Procedure Gestite e Servizi S.r.l.', 18),
      new TextRun({ text: '', break: 1 }),
      _t('Sede legale Via Giuseppe Parini, 29 - LECCO (LC) - 23900', { size: 16 }),
      new TextRun({ text: '', break: 1 }),
      _t('Codice Fiscale e Partita IVA 03546380134', { size: 16 }),
      new TextRun({ text: '', break: 1 }),
      _t('procedure@progess-italia.it | progess@arubapec.it', { size: 16 }),
    ]
  })]})}
// Firme affiancate: Cliente a sinistra, Pro.Ges.S. a destra (come nel mandato originale).
// Il blocco, data compresa, non viene mai spezzato fra due pagine.
function _firme(proc, dataC, soloCliente = false) {
  const nrg = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  const sede = (proc.sedi || []).find(s => s.tipo === 'legale') || {}
  const via  = [sede.indirizzo, sede.civico].filter(Boolean).join(' ')
  const citta = [sede.cap, sede.comune, sede.provincia ? '('+sede.provincia+')' : ''].filter(Boolean).join(' ')
  const riga = (ch, keepNext = true) => new Paragraph({ children: [ch], alignment: AlignmentType.LEFT, keepNext })
  const vuota = () => new Paragraph({ children: [_t('')], keepNext: true })
  const col = (children) => new TableCell({ borders: _BNS, width: { size: _MCW / 2, type: WidthType.DXA }, margins: { top: 0, bottom: 0, left: 0, right: 200 }, children })
  const linea = '______________________________'
  const cliente = [
    riga(_b('Il Cliente')),
    riga(_t(proc.nome || '')),
    riga(_t((proc.tipo || '') + ' n. ' + nrg)),
    ...(via ? [riga(_t(via))] : []),
    ...(citta ? [riga(_t(citta))] : []),
    vuota(),
    riga(_t('Il ' + _ruolo(proc))),
    riga(_b(proc.curatore || '')),
    vuota(), vuota(),
  ]
  const progess = soloCliente ? [vuota()] : [
    riga(_b('Pro.Ges.S. S.r.l.')),
    riga(_t("L'Amministratore Unico")),
    riga(_t('Luigi Impieri')),
  ]
  return [
    new Paragraph({ children: [_t('')], keepNext: true }),
    _p([_t('Lecco, '+_fmtD(dataC))], { keepNext: true }),
    new Paragraph({ children: [_t('')], keepNext: true }),
    new Table({ width: { size: _MCW, type: WidthType.DXA }, columnWidths: [_MCW/2, _MCW/2], borders: { ..._BNS, insideHorizontal: _BN, insideVertical: _BN }, rows: [
      new TableRow({ cantSplit: true, children: [col(cliente), col(progess)] }),
      new TableRow({ cantSplit: true, children: [col([riga(_t(linea), false)]), col([riga(_t(soloCliente ? '' : linea), false)])] }),
    ] }),
  ]
}

function _informativa(proc, dataC) {
  const nrg = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  return [
    new Paragraph({ children: [], pageBreakBefore: true }),
    _pc([_b('INFORMATIVA AI SENSI DEL REGOLAMENTO GENERALE '), new TextRun({ text: '', break: 1 }), _b('SULLA PROTEZIONE DEI DATI (Regolamento UE 2016/679)')]),
    _br(),
    _p(_t("Ai sensi degli Artt. 12 e 13 del Regolamento generale sulla protezione dei dati (GDPR - General Data Protection Regulation) approvato con Regolamento UE 2016/679 del Parlamento Europeo e del Consiglio del 27 aprile 2016 ed in relazione ai dati personali di cui Pro.Ges.S. entrerà in possesso con l'affidamento dell'incarico da Lei conferito, La informo di quanto segue:")),
    _br(),
    _secN(1, 'Finalità del trattamento dei dati'),
    _p(_t("Il trattamento è finalizzato unicamente alla corretta e completa esecuzione dell'incarico ricevuto.")),
    _br(),
    _secN(2, 'Modalità del trattamento dei dati'),
    _blt(_t('il trattamento può essere svolto con o senza l\'ausilio di strumenti elettronici o comunque automatizzati;')),
    _blt(_t('il trattamento è svolto dal titolare e/o dagli incaricati del trattamento.')),
    _br(),
    _secN(3, 'Conferimento dei dati'),
    _p(_t('Il conferimento di dati personali sensibili è strettamente necessario ai fini dello svolgimento delle attività di cui al punto 1.')),
    _br(),
    _secN(4, 'Rifiuto di conferimento dei dati'),
    _p(_t("L'eventuale rifiuto da parte dell'interessato di conferire dati personali comporta l'impossibilità di adempiere alle attività di cui al punto 1.")),
    _br(),
    _secN(5, 'Comunicazione dei dati'),
    _p(_t('I dati personali possono venire a conoscenza degli incaricati del trattamento e possono essere comunicati per le finalità di cui al punto 1 a collaboratori esterni, a soggetti operanti nel settore giudiziario e, in genere, a tutti quei soggetti pubblici e privati cui la comunicazione sia necessaria per il corretto adempimento delle finalità indicate al punto 1.')),
    _p(_t('Il trattamento dei dati avverrà anche per le finalità previste dalla normativa vigente in materia di antiriciclaggio.')),
    _br(),
    _secN(6, 'Diffusione dei dati'),
    _p(_t('I dati personali non sono soggetti a diffusione.')),
    _br(),
    _secN(7, "Trasferimento dei dati all'estero"),
    _p(_t("I dati personali possono essere trasferiti verso Paesi dell'Unione Europea e verso Paesi terzi nell'ambito delle finalità di cui al punto 1.")),
    _br(),
    _secN(8, "Diritti dell'interessato"),
    _p(_t("A norma degli Artt. 15 (Diritto di accesso), 16 (Diritto di rettifica), 17 (Diritto alla cancellazione), 18 (Diritto di limitazione di trattamento), 20 (Diritto alla portabilità dei dati) e 21 (Diritto di opposizione) del Regolamento UE 2016/679, l'interessato può in ogni momento richiedere l'accesso ai dati personali e la rettifica o la cancellazione degli stessi o la limitazione del trattamento che lo riguardano o di opporsi al loro trattamento, oltre al diritto alla portabilità dei dati, inoltrando comunicazione scritta al Titolare del Trattamento.")),
    _p(_t("L'interessato può proporre altresì reclamo all'Autorità di controllo dello stato in cui risiede o lavora.")),
    _p(_t("Anche ai fini della normativa in materia di antiriciclaggio, i dati relativi alle prestazioni rientranti nella predetta disciplina legislativa verranno conservati per dieci anni dall'ultimazione della prestazione.")),
    _br(),
    _secN(9, 'Consenso al trattamento dei dati'),
    _p(_t("Ai sensi dell'Art. 6, par. 1, lett. a) del Regolamento generale sulla protezione dei dati personali UE n. 2016/679, con l'apposizione della firma in calce al presente modulo, manifesta il consenso al trattamento dei dati nell'ambito delle finalità e modalità sopra richiamate. Tale consenso vale fino a revoca scritta da far pervenire tramite raccomandata con ricevuta di ritorno o a mezzo PEC.")),
    _br(),
    _secN(10, 'Titolare del trattamento'),
    _p(_t('Titolare del trattamento è il Signor Luigi Impieri, C.F. MPRLGU72S12D086V, con domicilio presso Pro.Ges.S. S.r.l., C.F. e P. IVA 03546380134, con sede in Lecco (LC), Via Giuseppe Parini 29, PEC progess@arubapec.it.')),
    _br(),
    _p(_t('Per ricevuta comunicazione e rilascio consenso'), { keepNext: true }),
    ..._firme(proc, dataC, true),
  ]
}

function _intro(proc, tipo) {
  const nrg = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  const sede = (proc.sedi||[]).find(s => s.tipo==='legale') || {}
  const ind = [sede.indirizzo, sede.civico, sede.cap, sede.comune, sede.provincia?'('+sede.provincia+')':''].filter(Boolean).join(' ')
  return [
    _br(),
    _p([_t('Con il presente contratto, da valersi ad ogni effetto di legge, tra:')]),
    _br(),
    _p([_t('la '), _b(proc.tipo||''), _t(' '), _b('R.G. '+nrg+' - '+(proc.nome||'')),
        _t((proc.piva && proc.piva !== proc.cf ? ', C.F. '+(proc.cf||'____________')+', P.IVA '+proc.piva : ', C.F. e P.IVA '+(proc.cf||'____________'))+', con sede legale in '+(ind||'____________________')+
        ', rappresentata in questa sede dal '+_ruolo(proc)+' '), _b(proc.curatore||''),
        _t(' con sentenza n. '+(proc.sentenza_num||'_______')+' dal Tribunale di '+(proc.tribunale||'')+
        ', PEC della procedura '+(proc.pec||'')+' (di seguito "'), _b('Cliente'), _t('") da una parte')]),
    _br(), _p(_b('e')), _br(),
    _p([_t('la società '), _b('"PROCEDURE GESTITE E SERVIZI S.R.L."'), _t(' - in forma abbreviata '), _b('"PRO.GES.S. S.R.L."'),
        _t(", n.ro di iscrizione al Registro delle Imprese e Codice Fiscale 03546380134, Partita IVA 03546380134, con sede legale in Lecco (LC), Via Giuseppe Parini n. 29, PEC progess@arubapec.it, in persona dell"),
        _t("'Amministratore Unico Sig. "), _b('Luigi IMPIERI'),
        _t(', C.F. MPRLGU72S12D086V, (di seguito "'), _b('Pro.Ges.S.'), _t('"), dall'), _t("'altra parte (il Cliente e Pro.Ges.S., insieme, \""), _b('Parti'), _t('")')]),
    _br(),
    _p(_b('PREMESSO CHE')),
    _blt([_t("il Cliente intende conferire a Pro.Ges.S. il mandato per la vendita dei "), _b('beni '+tipo), _t(" acquisiti all"), _t("'attivo della procedura, con autorizzazione alla vendita e nomina di Pro.Ges.S., quale commissionario alla Vendita")]),
    _blt([_t("Pro.Ges.S. ha le competenze e gli strumenti per adempiere il suddetto incarico, quale soggetto specializzato ai sensi dell"), _t("'Art. 216 CCII;")]),
    _br(), _p(_t('Tutto ciò premesso, tra le Parti')), _br(),
    _p(_b('SI STIPULA E CONVIENE QUANTO SEGUE')), _br(),
    _secN(1, 'PREMESSE'),
    _p(_t('Le premesse costituiscono parte integrante e sostanziale del presente contratto.')),
    _br(),
    _secN(2, "OGGETTO DELL'INCARICO"),
    _p(_t('Il Cliente conferisce incarico a Pro.Ges.S., la quale accetta di:')),
  ]
}

// Clausole 3-9, nell'ordine e con i numeri del mandato originale
// Clausola 6, parte facoltativa: si sceglie di volta in volta nella finestra del mandato
function _recessoAnticipato(tipo) {
  return [
    _br(),
    _p(_t("Qualora Pro.Ges.S. non abbia terminato l'attività di liquidazione dei beni "+tipo+" e il Cliente decidesse di recedere anticipatamente dal presente contratto, quest'ultimo si impegna fin da subito a corrispondere a Pro.Ges.S. una somma che verrà quantificata in base al lavoro effettivamente svolto sino al momento del recesso.")),
    _p(_t("Le anticipazioni e la somma concordata tra le parti saranno corrisposte dal Cliente entro 30 giorni dall'emissione della fattura.")),
  ]
}
const _STOP_PUBBL = "Pro.Ges.S. non effettuerà pubblicazioni relative alla procedura sopra indicata qualora, alla data della richiesta, sussistano crediti nei confronti dell'intestatario della fattura per precedenti pubblicazioni della stessa."

function _clausole(proc, dataC, servizi, compenso, stopPubbl) {
  const nrg = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  return [
    _br(),
    _secN(3, 'DURATA'),
    _p(_t("La durata del presente contratto decorre dalla data della sua sottoscrizione sino all'espletamento dell'incarico, come sopra descritto.")),
    _p(_t("Il Cliente ha diritto di recedere dal presente contratto, tramite comunicazione da inviarsi a mezzo PEC all'indirizzo progess@arubapec.it, solo per gravi e giustificati motivi, ovvero per gravi inadempienze da parte di Pro.Ges.S. in ordine all'espletamento del suo incarico.")),
    _p(_t("Pro.Ges.S. ha diritto di recedere dal presente contratto prima della scadenza tramite comunicazione da inviarsi a mezzo PEC all'indirizzo "+(proc.pec||'____________________')+", qualora il Cliente non trasmetta tutta la documentazione e/o le informazioni indicate nel seguente art. 4) del presente mandato.")),
    _br(),
    _secN(4, 'OBBLIGHI DEL CLIENTE'),
    _p(_t("Il Cliente si impegna a trasmettere a Pro.Ges.S. i documenti necessari per l'espletamento dell'incarico affidato, fra cui:")),
    _blt(_t('Conferimento di incarico a Pro.Ges.S., sottoscritto dal Curatore e autorizzazione dal Giudice;')),
    _blt([_t("Programma di Liquidazione predisposto dal Curatore e vistato/autorizzato dal Sig. Giudice Delegato ai sensi dell"), _t(/controllata/i.test(proc.tipo||'') ? "'art. 272 c.c.i.i.;" : "'art. 213 c.c.i.i.;")]),
    _blt([_t("Autorizzazione alla vendita emessa dal Sig. Giudice Delegato, "), _b("con annessa nomina di Pro.Ges.S. quale soggetto autorizzato alla vendita"), _t(" dei beni della Procedura;")]),
    _p(_t("Tutta la documentazione sopra richiesta è da trasmettersi al seguente indirizzo di posta elettronica: procedure@progess-italia.it")),
    _br(),
    _secN(5, 'OBBLIGHI DI PRO.GES.S.'),
    _p(_t("Così come previsto dall'art. 2) del presente mandato, Pro.Ges.S. si impegna a:")),
    ...servizi.map(x => _blt(_t(x))),
    _br(),
    _secN(6, 'COMPENSO'),
    ...compenso,
    _br(),
    _secN(7, 'MODIFICHE'),
    _p(_t("Ogni modifica al presente contratto dovrà essere fatta per iscritto tra le Parti, a pena di nullità.")),
    _br(),
    _secN(8, 'COMUNICAZIONI'),
    _p(_t("Tutte le comunicazioni da eseguirsi in riferimento al presente mandato dovranno essere fatte per iscritto, a mezzo di posta elettronica certificata agli indirizzi indicati nelle premesse.")),
    _br(),
    _secN(9, 'FORO COMPETENTE'),
    _p(_t("Per qualsiasi controversia connessa al presente mandato sarà esclusivamente competente il Foro di Lecco, con esclusione di qualsivoglia foro alternativo applicabile per legge.")),
    ..._firme(proc, dataC),
    _br(), _br(),
    _p(_t("Si precisa che il presente contratto è stato discusso in ogni suo contenuto tra le Parti."), { keepNext: true }),
    _p([_t("Ad ogni modo, ai sensi e per gli effetti di cui all"), _t("'art. 1341 c.c., si approvano espressamente le clausole 3), 4), 6) e 9)"+(stopPubbl ? ", nonché la condizione, riportata nella sezione \"Dati della procedura concorsuale\", in base alla quale Pro.Ges.S. non effettua pubblicazioni in presenza di crediti per precedenti pubblicazioni non pagate" : "")+".")], { keepNext: true }),
    ..._firme(proc, dataC),
    ..._informativa(proc, dataC),
  ]
}

const SMOB = [
  "Predisposizione della Relazione di stima e del Report Fotografico valorizzato dei beni mobili oggetto del presente incarico;",
  "Coadiuvare il Curatore nella predisposizione degli Avvisi di vendita e dei modelli utili agli utenti per formulare offerte irrevocabili di acquisto;",
  "Accompagnare gli utenti interessati alla visita dei beni mobili posti in vendita;",
  'Effettuare la Pubblicità Legale su "Progess Italia";',
  "Effettuare la Pubblicità Legale sul Portale delle Vendite Pubbliche, previa nomina in qualità di soggetto abilitato alla pubblicazione da parte della Cancelleria;",
  "Esperire i tentativi di vendita necessari per la liquidazione totale dei beni mobili acquisiti all'attivo della Procedura, mediante procedure competitive ai sensi dell'art. 216 c.c.i.i.;",
  "Comunicare gli esiti delle vendite al Curatore, fornendo a quest'ultimo il Verbale delle operazioni di vendita ed il Report rilasciato dalla piattaforma di proprietà di Progess Italia.",
]
const SIMM = [
  "Coadiuvare il Curatore nella predisposizione degli Avvisi di vendita e dei modelli per offerte irrevocabili di acquisto;",
  "Accompagnare gli utenti interessati alla visita dei beni immobili posti in vendita;",
  'Effettuare la Pubblicità Legale su "Progess Italia";',
  "Effettuare la Pubblicità Legale sul Portale delle Vendite Pubbliche (PVP), previa nomina in qualità di soggetto abilitato da parte della Cancelleria;",
  "Esperire i tentativi di vendita necessari per la liquidazione totale dei beni immobili mediante procedure competitive (art. 216 CCII);",
  "Comunicare gli esiti delle vendite al Curatore con Verbale delle operazioni di vendita e Report della piattaforma Progess Italia.",
]

async function _genMob(proc, opts, logoB64) {
  const { dataContratto, compenso, costoLotto, rt, servizi, recesso, stopPubbl } = opts
  const nrg = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  const hasRT = rt && rt.trim() !== ''
  const sp = servizi.map(s => _blt(_t(s)))
  const doc = new Document({ numbering: _numConf(), sections: [{ properties: { page: { size: { width: _MW, height: 16838 }, margin: { top: 1134, right: _MM, bottom: 1134, left: _MM } } }, headers: { default: _hdr(logoB64) }, footers: { default: _ftr() }, children: [
    _pc(_b('MANDATO PER LA VENDITA DI BENI MOBILI', 28), { spacing: { before: 240, after: 240 } }),
    ..._intro(proc, 'mobili'), ...sp,
    _br(),
    _p(_b('DATI DELLA PROCEDURA CONCORSUALE'), { alignment: _C, keepNext: true, spacing: { after: 160 } }),
    _p([_t("Indicare se la procedura dispone di liquidità per il pagamento delle somme che verranno anticipate:   "), _b("SÌ"), _t("          NO")]),
    _br(),
    _p(_b('Dati per fatturazione:'), { keepNext: true }),
    _fatt(proc),
    _br(),
    _p([_t('PAGAMENTO mediante bonifico bancario su conto corrente intestato a "'), _b('Pro.Ges.S. S.r.l.'), _t('"')]),
    _p(_t('Deutsche Bank filiale di Lecco agenzia di Castello')),
    _p(_t('IBAN IT63J 03104 22903 000000820981')),
    _br(),
    _p([_t("Il pagamento della fattura dovrà essere effettuato entro e non oltre il termine di "), _b("30 (trenta)"), _t(" giorni dalla data di emissione della stessa. Qualora il pagamento non venga effettuato entro il suddetto termine, saranno applicati gli interessi di mora al tasso stabilito dal D.Lgs. n. 231 del 9 ottobre 2002.")]),
    ...(stopPubbl ? [_p(_t(_STOP_PUBBL))] : []),
    ..._clausole(proc, dataContratto, servizi, [
      _p([_t("Per l"), _t("'espletamento dei servizi effettuati da Pro.Ges.S., quest"), _t("'ultima avrà diritto ad un compenso "), _b("pari "+compenso+"%"), _t(", oltre IVA, il quale andrà calcolato sul prezzo di aggiudicazione definitivo, per ogni lotto venduto e "), _b("sarà ad esclusivo carico dell"), _b("'aggiudicatario.")]),
      _br(),
      _p(_b('Costi a carico della Procedura:')),
      _p([_t("Per il servizio di caricamento dei Lotti posti in vendita sulla piattaforma PVP e Progess Italia, Pro.Ges.S. avrà diritto ad un compenso ad "), _b("Euro "+(costoLotto||'25,00')+" oltre IVA"), _t(", per ciascun Lotto pubblicato.")]),
      ...(hasRT ? [_p([_t("Acquisto della RT di pubblicazione "), _b("Euro "+rt), _t(" oltre commissioni bancarie per l"), _t("'acquisto (per i beni mobili registrati).")])] : []),
      ...(recesso ? _recessoAnticipato('mobili') : []),
    ], stopPubbl),
  ]}] })
  return Packer.toBlob(doc)
}

async function _genImm(proc, opts, logoB64) {
  const { dataContratto, scaglioni, costoLotto, iban, dataAut, servizi, recesso, stopPubbl } = opts
  const nrg = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  const sp = servizi.map(s => _blt(_t(s)))
  const tblS = new Table({ width: { size: _MCW, type: WidthType.DXA }, columnWidths: [_MCW/2, _MCW/2], borders: _BTS, rows: [
    new TableRow({ children: [_cell('Fino ad € 350.000', false, 'EEF2F7'), _cell((scaglioni[0]||'3')+'%', true)] }),
    new TableRow({ children: [_cell('Da € 350.001 a € 700.000', false, 'EEF2F7'), _cell((scaglioni[1]||'2.5')+'%', true)] }),
    new TableRow({ children: [_cell('Da € 700.001 a € 1.000.000', false, 'EEF2F7'), _cell((scaglioni[2]||'2')+'%', true)] }),
    new TableRow({ children: [_cell('Oltre € 1.000.000', false, 'EEF2F7'), _cell((scaglioni[3]||'1.5')+'%', true)] }),
  ]})
  const doc = new Document({ numbering: _numConf(), sections: [{ properties: { page: { size: { width: _MW, height: 16838 }, margin: { top: 1134, right: _MM, bottom: 1134, left: _MM } } }, headers: { default: _hdr(logoB64) }, footers: { default: _ftr() }, children: [
    _pc(_b('MANDATO PER LA VENDITA DI BENI IMMOBILI', 28), { spacing: { before: 240, after: 240 } }),
    ..._intro(proc, 'immobili'), ...sp,
    _br(),
    _p(_b('DATI DELLA PROCEDURA CONCORSUALE'), { alignment: _C, keepNext: true, spacing: { after: 160 } }),
    _p([_t("Indicare se la procedura dispone di liquidità per il pagamento delle somme che verranno anticipate:   "), _b("SÌ"), _t("          NO")]),
    _br(),
    _p(_b('Dati per fatturazione:'), { keepNext: true }),
    _fatt(proc),
    _br(),
    _p([_t('PAGAMENTO mediante bonifico bancario su conto corrente intestato a "'), _b('Pro.Ges.S. S.r.l.'), _t('"')]),
    _p(_t('Deutsche Bank filiale di Lecco agenzia di Castello')),
    _p(_t('IBAN IT63J 03104 22903 000000820981')),
    _br(),
    _p([_t("Il pagamento della fattura dovrà essere effettuato entro e non oltre il termine di "), _b("30 (trenta)"), _t(" giorni dalla data di emissione della stessa.")]),
    ...(stopPubbl ? [_p(_t(_STOP_PUBBL))] : []),
    _br(),
    ...(iban ? [_p([_t('IBAN procedura (per trasferimento somme): '), _b(iban)])] : []),
    ...(dataAut ? [_p([_t('Data autorizzazione Giudice Delegato: '), _b(_fmtD(dataAut))])] : []),
    ..._clausole(proc, dataContratto, servizi, [
      _p(_t("Per l'espletamento dei servizi, per ogni lotto venduto, Pro.Ges.S. avrà diritto ad un compenso calcolato a SCAGLIONI sul valore di aggiudicazione definitivo, OLTRE IVA, a esclusivo carico dell'aggiudicatario:")),
      _br(), tblS, _br(),
      _p(_b('Costi a carico della Procedura:')),
      _p([_t("Caricamento lotti su PVP e Progess Italia: "), _b("Euro "+(costoLotto||'25,00')+" oltre IVA"), _t(", per ciascun lotto.")]),
      ...(recesso ? _recessoAnticipato('immobili') : []),
    ], stopPubbl),
  ]}] })
  return Packer.toBlob(doc)
}

function WizardMandato({ tipo, proc, onClose }) {
  const { notify } = useStore()
  const isMob = tipo === 'mobili'
  const today = new Date().toISOString().slice(0, 10)
  const [dataC, setDataC] = useState(today)
  const [comp, setComp] = useState('10')
  const [recesso, setRecesso] = useState(true)
  const [stopPubbl, setStopPubbl] = useState(true)
  const [cLotto, setCLotto] = useState('25,00')
  const [rt, setRt] = useState('')
  const [iban, setIban] = useState('')
  const [dataAut, setDataAut] = useState('')
  const [scag, setScag] = useState(['3', '2.5', '2', '1.5'])
  const [servizi, setServizi] = useState(isMob ? [...SMOB] : [...SIMM])
  const [nuovoS, setNuovoS] = useState('')
  const [gen, setGen] = useState(false)

  const genera = async () => {
    setGen(true)
    try {
      const logo = localStorage.getItem('ip_logo') || null
      const blob = isMob
        ? await _genMob(proc, { dataContratto: dataC, compenso: comp, costoLotto: cLotto, rt, servizi, recesso, stopPubbl }, logo)
        : await _genImm(proc, { dataContratto: dataC, scaglioni: scag, costoLotto: cLotto, iban, dataAut, servizi, recesso, stopPubbl }, logo)
      _dl(blob, 'Mandato_Beni_'+(isMob?'Mobili':'Immobili')+'_'+(proc.nome||'').replace(/\s+/g,'_')+'.docx')
      notify('Mandato generato con successo', 'ok')
      onClose()
    } catch (e) { notify('Errore: ' + e.message, 'err') }
    finally { setGen(false) }
  }

  return (
    <div style={{ padding: '8px 0' }}>
      <div style={{ background: 'var(--bg2)', borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: 13 }}>
        <div style={{ fontWeight: 600, marginBottom: 8, color: 'var(--text2)', fontSize: 11, textTransform: 'uppercase' }}>Auto-popolato da InventPro</div>
        {[['Procedura', proc.nome], ['Tipo', proc.tipo], ['N. R.G.', (proc.num||'')+(proc.anno?'/'+proc.anno:'')], ['Tribunale', proc.tribunale], [terminiProc(proc).qualita(proc.tipo || ''), proc.curatore], ['PEC', proc.pec]].map(([l, v]) => (
          <div key={l} style={{ display: 'flex', gap: 12, marginBottom: 4 }}>
            <span style={{ color: 'var(--text3)', minWidth: 120 }}>{l}</span>
            <span style={{ fontWeight: 500 }}>{v || '—'}</span>
          </div>
        ))}
      </div>
      <div className="form-grid">
        <div className="form-col-full form-group">
          <label className="form-label">Data contratto</label>
          <input type="date" className="form-input" value={dataC} onChange={e => setDataC(e.target.value)} />
        </div>
        {isMob ? (<>
          <div className="form-group"><label className="form-label">Compenso % (su aggiudicazione)</label><input className="form-input" value={comp} onChange={e => setComp(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Costo caricamento lotto (€)</label><input className="form-input" value={cLotto} onChange={e => setCLotto(e.target.value)} /></div>
          <div className="form-col-full form-group">
            <label className="form-label">RT pubblicazione beni registrati (€) — lascia vuoto se non presenti</label>
            <input className="form-input" value={rt} onChange={e => setRt(e.target.value)} placeholder="Es. 100,00 — lascia vuoto se assente" />
          </div>
        </>) : (<>
          <div style={{ gridColumn: '1/-1', fontSize: 12, fontWeight: 600, color: 'var(--text2)', margin: '8px 0 4px' }}>Compenso a scaglioni (su valore aggiudicazione — a carico aggiudicatario)</div>
          {[['Fino a €350.000 (%)', 0], ['Da €350.001 a €700.000 (%)', 1], ['Da €700.001 a €1.000.000 (%)', 2], ['Oltre €1.000.000 (%)', 3]].map(([l, i]) => (
            <div key={i} className="form-group"><label className="form-label">{l}</label><input className="form-input" value={scag[i]} onChange={e => setScag(s => s.map((x, j) => j===i ? e.target.value : x))} /></div>
          ))}
          <div className="form-group"><label className="form-label">IBAN procedura (per trasferimento somme)</label><input className="form-input" value={iban} onChange={e => setIban(e.target.value)} placeholder="Es. IT60 X054 2811 1010 00" /></div>
          <div className="form-group"><label className="form-label">Costo caricamento lotto (€)</label><input className="form-input" value={cLotto} onChange={e => setCLotto(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Data autorizzazione Giudice Delegato</label><input type="date" className="form-input" value={dataAut} onChange={e => setDataAut(e.target.value)} /></div>
        </>)}
        <label className="form-col-full" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 13 }}>
          <input type="checkbox" checked={recesso} onChange={e => setRecesso(e.target.checked)} style={{ marginTop: 2 }} />
          <span>Clausola 6: includi la somma dovuta in caso di recesso anticipato del Cliente (pagamento entro 30 giorni)</span>
        </label>
        <label className="form-col-full" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 13 }}>
          <input type="checkbox" checked={stopPubbl} onChange={e => setStopPubbl(e.target.checked)} style={{ marginTop: 2 }} />
          <span>Stop pubblicazioni: nessuna nuova pubblicazione se ci sono fatture precedenti non pagate</span>
        </label>
      </div>
      <div style={{ marginTop: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>Servizi inclusi nel mandato</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {servizi.map((s, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 12px', background: 'var(--bg2)', borderRadius: 6, fontSize: 13 }}>
              <span style={{ color: 'var(--accent-g)', fontSize: 16, marginTop: 1 }}>✓</span>
              <span style={{ flex: 1 }}>{s}</span>
              <button onClick={() => setServizi(sv => sv.filter((_, j) => j!==i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text3)', fontSize: 16 }}>×</button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <input className="form-input" placeholder="Aggiungi servizio personalizzato..." value={nuovoS} onChange={e => setNuovoS(e.target.value)} onKeyDown={e => e.key==='Enter' && nuovoS.trim() && (setServizi(sv => [...sv, nuovoS.trim()]), setNuovoS(''))} style={{ flex: 1 }} />
            <button className="btn btn-ghost btn-sm" onClick={() => nuovoS.trim() && (setServizi(sv => [...sv, nuovoS.trim()]), setNuovoS(''))}>+ Aggiungi</button>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
        <button className="btn btn-ghost" onClick={onClose}>Chiudi</button>
        <button className="btn btn-primary" onClick={genera} disabled={gen}>
          <Download size={14} /> {gen ? 'Generazione…' : 'Genera Word su carta intestata'}
        </button>
      </div>
    </div>
  )
}

function TabContratti({ proc }) {
  const [showM, setShowM] = useState(null)
  const cards = [
    { tipo: 'mobili', titolo: 'Mandato vendita beni mobili', icon: '📦', desc: 'Genera il mandato per la vendita di beni mobili con compenso percentuale fisso.' },
    { tipo: 'immobili', titolo: 'Mandato vendita beni immobili', icon: '🏠', desc: 'Genera il mandato per la vendita di beni immobili con compenso a scaglioni.' },
  ]
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {cards.map(c => (
          <div key={c.tipo} className="card" style={{ cursor: 'pointer' }} onClick={() => setShowM(c.tipo)}>
            <div className="card-body" style={{ textAlign: 'center', padding: 28 }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>{c.icon}</div>
              <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>{c.titolo}</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 16 }}>{c.desc}</div>
              <button className="btn btn-primary btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
                <FileText size={13} /> Genera documento
              </button>
            </div>
          </div>
        ))}
      </div>
      {showM && (
        <Modal open={!!showM} onClose={() => setShowM(null)}
          title={showM==='mobili' ? 'Mandato vendita beni mobili' : 'Mandato vendita beni immobili'} wide>
          <WizardMandato tipo={showM} proc={proc} onClose={() => setShowM(null)} />
        </Modal>
      )}
    </>
  )
}


// ─── Tab Relazione di Stima ──────────────────────────────────────────────────

const CONTESTI_STIMA = [
  'Liquidazione giudiziale (valori liquidatori)',
  'Liquidazione volontaria',
  'Vendita a valore di mercato',
  'Vendita in blocco',
  'Vendita frazionata',
]

async function _genRelazioneStima(proc, opts, articoli, logoB64) {
  const { dataSopralluogo, sito, attivita, causeCrisi, decurtazione,
    contestoStima, noteCriteri, contestoMacro, codiceAteco,
    beniEsclusi, noteConclusive, testoAI } = opts
  const nrg = (proc.num||'') + (proc.anno ? '/'+proc.anno : '')
  const g = terminiProc(proc)
  const ruolo = g.qualita(proc.tipo)
  const contesto = (contestoStima || 'Liquidazione giudiziale').replace(/^./, c => c.toLowerCase())
  const eu = (n) => {
    const p = parseFloat(n||0).toFixed(2).split('.')
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    return '\u20ac\u00a0' + p[0] + ',' + p[1]
  }
  const fd = (d) => {
    if (!d) return '\u2014'
    const dt = new Date(d)
    return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear()
  }
  const totVG = articoli.reduce((s,a) => s + parseFloat(a.val_giud||0)*parseFloat(a.qta||1), 0)
  // La decurtazione prudenziale si applica a parte, sul totale dell'inventario
  const decPct = Math.max(0, parseFloat(String(decurtazione ?? '15').replace(',','.')) || 0)
  const decVal = Math.round(totVG * decPct) / 100
  const netVG  = totVG - decVal

  // Pulisce il testo AI: toglie il markdown e le sole frasi che citano il valore di mercato
  const cleanAI = (txt) => txt
    .replace(/^\s*(#{1,6}[^\n]*|-{3,})\s*$/gm, '')
    .replace(/\*\*/g, '')
    .split('\n').map(r => !/valore di mercato/i.test(r) ? r
      : r.split(/(?<=[.;:!?])\s+(?=[A-ZÀ-Ú])/).filter(f => !/valore di mercato/i.test(f)).join(' ')).join('\n')
  const aiRows = (txt) => cleanAI(txt).split('\n').filter(l => l.trim()).map(l =>
    new Paragraph({ children:[new TextRun({text:l.trim(),font:'Gadugi',size:22})], alignment:AlignmentType.JUSTIFIED, spacing:{before:60,after:60,line:276,lineRule:'auto'} })
  )

  // Sezioni dal testo AI
  const S = { intro:'', descr:'', beni:'', cause:'', macro:'', criteri:'', concl:'' }
  if (testoAI) {
    // Si cambia sezione solo sulle righe di titolo, in base al numero: parole come
    // "attività", "settore" o "crisi" dentro un paragrafo non devono spostare il testo
    const SEZ = { 2:'intro', 3:'descr', 4:'beni', 5:'cause', 6:'macro', 7:'criteri', 10:'concl' }
    let cur = 'intro'
    testoAI.split('\n').forEach(l => {
      const m = l.match(/^\s*(#{1,6})?\s*\**\s*(\d{1,2})\.\s*(.+)$/)
      if (m && SEZ[m[2]] && (m[1] || m[3] === m[3].toUpperCase())) { cur = SEZ[m[2]]; return }
      S[cur] += l + '\n'
    })
  }
  const has = (s) => s && s.replace(/\s/g,'').length > 20

  // Helpers docx
  const CW = _MCW
  const BN = { style:BorderStyle.NONE, size:0, color:'FFFFFF' }
  const BNS = { top:BN, bottom:BN, left:BN, right:BN }
  const BT = { style:BorderStyle.SINGLE, size:1, color:'AAAAAA' }
  const BTS = { top:BT, bottom:BT, left:BT, right:BT }
  const T = (text, o={}) => new TextRun({ text:String(text||''), font:'Gadugi', size:22, ...o })
  const B = (text, size=22) => T(text, { bold:true, size })
  const P = (ch, o={}) => new Paragraph({ children:Array.isArray(ch)?ch:[ch], alignment:AlignmentType.JUSTIFIED, spacing:{before:60,after:60,line:276,lineRule:'auto'}, ...o })
  const PC = (ch, o={}) => new Paragraph({ children:Array.isArray(ch)?ch:[ch], alignment:AlignmentType.CENTER, ...o })
  const BR = () => new Paragraph({ children:[], spacing:{before:40,after:40} })
  const H = (text) => new Paragraph({
    children:[B(text,24)], alignment:AlignmentType.LEFT, keepNext:true,
    spacing:{before:200,after:80},
    border:{ bottom:{ style:BorderStyle.SINGLE, size:4, color:'244061', space:4 } }
  })
  const mkCell = (ch, w, opts={}) => new TableCell({
    borders: opts.nb ? BNS : BTS,
    width:{ size:w, type:WidthType.DXA },
    shading: opts.fill ? { fill:opts.fill, type:ShadingType.CLEAR } : undefined,
    margins:{ top:80, bottom:80, left:120, right:120 },
    children:[ new Paragraph({ children:Array.isArray(ch)?ch:[ch], alignment:opts.align||AlignmentType.JUSTIFIED }) ],
    columnSpan: opts.span || undefined,
  })

  // Header / Footer
  const lr = logoB64 ? new ImageRun({ data:logoB64.split(',')[1], transformation:{width:150,height:50}, type:'png' }) : null
  const hdr = new Header({ children:[
    new Paragraph({ children: lr ? [lr] : [B('PROCEDURE GESTITE E SERVIZI S.R.L.',20)], alignment:AlignmentType.LEFT }),
    new Paragraph({ border:{ bottom:{ style:BorderStyle.SINGLE, size:6, color:'244061', space:1 } }, spacing:{ after:160 }, children:[] })
  ]})
  const ftr = new Footer({ children:[ new Paragraph({
    alignment:AlignmentType.CENTER,
    border:{ top:{ style:BorderStyle.SINGLE, size:4, color:'AAAAAA', space:1 } },
    children:[
      B('Procedure Gestite e Servizi S.r.l.',18),
      new TextRun({ text:'', break:1 }),
      T('Via Giuseppe Parini, 29 - LECCO (LC) - 23900', { size:16 }),
      new TextRun({ text:'', break:1 }),
      T('procedure@progess-italia.it | progess@arubapec.it | C.F. e P.IVA 03546380134', { size:16 }),
    ]
  })]})

  // Tabella dati procedura
  const HCW = Math.floor(CW/2)
  const tblProc = new Table({ width:{size:CW,type:WidthType.DXA}, columnWidths:[HCW,HCW], borders:BTS, rows:[
    ['Procedura', proc.nome||''],
    ['Tipo', proc.tipo||''],
    ['N. R.G.', nrg],
    ['Tribunale', proc.tribunale||''],
    ['Giudice Delegato', proc.giudice||''],
    [ruolo, proc.curatore||''],
    ['Commissionario', 'Pro.Ges.S. Srl'],
    ['Data sopralluogo', fd(dataSopralluogo)],
  ].map(([l,v]) => new TableRow({ children:[
    mkCell([T(l,{size:20})], HCW, { fill:'EEF2F7' }),
    mkCell([T(v,{size:20})], HCW),
  ]}))})

  // Tabella inventario analitico: Descrizione | U.M. | Q.ta | Valore unit. | Totale
  const CW0=Math.floor(CW*0.44), CW1=Math.floor(CW*0.08), CW2=Math.floor(CW*0.08), CW3=Math.floor(CW*0.19), CW4=CW-CW0-CW1-CW2-CW3
  const hdClr = { fill:'244061' }
  const tblInv = new Table({ width:{size:CW,type:WidthType.DXA}, columnWidths:[CW0,CW1,CW2,CW3,CW4], borders:BTS, rows:[
    new TableRow({ children:[
      mkCell([T('Descrizione',{bold:true,size:20,color:'FFFFFF'})], CW0, { fill:'244061', align:AlignmentType.LEFT }),
      mkCell([T('U.M.',{bold:true,size:20,color:'FFFFFF'})],        CW1, { fill:'244061', align:AlignmentType.CENTER }),
      mkCell([T('Q.t\u00e0',{bold:true,size:20,color:'FFFFFF'})],  CW2, { fill:'244061', align:AlignmentType.CENTER }),
      mkCell([T('Valore unit. (\u20ac)',{bold:true,size:20,color:'FFFFFF'})], CW3, { fill:'244061', align:AlignmentType.RIGHT }),
      mkCell([T('Totale (\u20ac)',{bold:true,size:20,color:'FFFFFF'})],       CW4, { fill:'244061', align:AlignmentType.RIGHT }),
    ]}),
    ...articoli.map((a,i) => {
      const vg = parseFloat(a.val_giud||0), qta = parseFloat(a.qta||1), tot = vg*qta
      const shade = i%2===0 ? 'F8F9FA' : 'FFFFFF'
      return new TableRow({ children:[
        mkCell([T(a.desc_breve||'\u2014',{size:20})], CW0, { fill:shade }),
        mkCell([T(a.unita_misura||'UN',{size:20})],    CW1, { fill:shade, align:AlignmentType.CENTER }),
        mkCell([T(String(qta),{size:20})],             CW2, { fill:shade, align:AlignmentType.CENTER }),
        mkCell([T(eu(vg),{size:20})],                  CW3, { fill:shade, align:AlignmentType.RIGHT }),
        mkCell([T(eu(tot),{size:20})],                 CW4, { fill:shade, align:AlignmentType.RIGHT }),
      ]})
    }),
    new TableRow({ children:[
      mkCell([T('TOTALE',{bold:true,size:20,color:'FFFFFF'})], CW0+CW1+CW2, { fill:'244061', span:3 }),
      mkCell([T(eu(totVG),{bold:true,size:22,color:'FFFFFF'})], CW3+CW4, { fill:'244061', align:AlignmentType.RIGHT, span:2 }),
    ]}),
  ]})

  // Tabella prospetto sintesi
  const S1=Math.floor(CW*0.7), S2=CW-S1
  const tblSint = new Table({ width:{size:CW,type:WidthType.DXA}, columnWidths:[S1,S2], borders:BTS, rows:[
    new TableRow({ children:[ mkCell([T('Descrizione',{bold:true,size:20,color:'FFFFFF'})],S1,{fill:'244061'}), mkCell([T('Valore stimato',{bold:true,size:20,color:'FFFFFF'})],S2,{fill:'244061',align:AlignmentType.RIGHT}) ] }),
    new TableRow({ children:[ mkCell([T('Beni mobili e attrezzature aziendali',{size:20})],S1), mkCell([T(eu(totVG),{size:20})],S2,{align:AlignmentType.RIGHT}) ] }),
    ...(decPct > 0 ? [new TableRow({ children:[ mkCell([T('Decurtazione del '+decPct.toString().replace('.',',')+'% per assenza di garanzia, trattandosi di vendita giudiziaria',{size:20})],S1), mkCell([T('\u2013 '+eu(decVal),{size:20})],S2,{align:AlignmentType.RIGHT}) ] })] : []),
    new TableRow({ children:[ mkCell([B('VALORE DI STIMA COMPLESSIVO',20)],S1,{fill:'EEF2F7'}), mkCell([B(eu(netVG),22)],S2,{fill:'EEF2F7',align:AlignmentType.RIGHT}) ] }),
  ]})

  // Testi fallback per ciascuna sezione (linguaggio forense)
  const nomeCuratore = proc.curatore ? 'di '+proc.curatore : g.delDella+' '+ruolo
  const fb_intro = [
    P([T('La presente perizia di stima \u00e8 stata redatta su incarico '),
       T(nomeCuratore+(proc.curatore ? ', nella sua qualit\u00e0 di '+ruolo+' della procedura ' : ' della procedura ')),
       T((proc.tipo||'')+' n. '+nrg+' \u2013 '+(proc.nome||'')+', con l\u2019obiettivo di determinare in maniera puntuale e trasparente il valore complessivo dei beni mobili, macchinari e attrezzature costituenti il patrimonio aziendale della debitrice'),
       T(attivita ? ', attiva nel settore di: '+attivita+'.' : '.'),
       T(' La valutazione \u00e8 stata condotta secondo criteri di stretta prudenzialit\u00e0 e con particolare riferimento al contesto della procedura, adottando parametri coerenti con le finalit\u00e0 della procedura concorsuale e con le aspettative di realizzo in sede di vendita forzata. Al fine di pervenire ad una stima quanto pi\u00f9 possibile aderente alla realt\u00e0 economica e di mercato, si \u00e8 proceduto attraverso le seguenti attivit\u00e0 tecniche:')]),
    new Paragraph({ numbering:{ reference:'blt', level:0 }, alignment:AlignmentType.JUSTIFIED, spacing:{before:60,after:60,line:276,lineRule:'auto'}, children:[T('rilevazione fisica diretta e documentazione fotografica dei beni presenti presso la sede aziendale;')] }),
    new Paragraph({ numbering:{ reference:'blt', level:0 }, alignment:AlignmentType.JUSTIFIED, spacing:{before:60,after:60,line:276,lineRule:'auto'}, children:[T('attribuzione del valore economico al cespite sulla base di parametri di mercato e dello stato conservativo rilevato;')] }),
    new Paragraph({ numbering:{ reference:'blt', level:0 }, alignment:AlignmentType.JUSTIFIED, spacing:{before:60,after:60,line:276,lineRule:'auto'}, children:[T('applicazione di abbattimenti prudenziali ove ritenuto necessario in funzione delle condizioni d\u2019uso e delle prospettive di realizzo.')] }),
  ]
  const fb_descr = [ P(T('La debitrice svolgeva l\u2019attivit\u00e0 di cui alla presente procedura concorsuale. La struttura aziendale risultava articolata in beni strumentali funzionali all\u2019esercizio dell\u2019impresa, oggetto della presente perizia di stima.')), ...(attivita ? [P([B('Attivit\u00e0 esercitata: '), T(attivita)])] : []) ]
  const fb_beni = [ P(T('Sono stati oggetto di ricognizione e valutazione i beni mobili, macchinari e attrezzature presenti nei locali aziendali alla data del sopralluogo. Il complesso dei beni inventariati risulta coerente con la tipologia di attivit\u00e0 esercitata dalla debitrice e si configura quale essenziale per lo svolgimento dell\u2019attivit\u00e0 commerciale nella configurazione ante procedura.')) ]
  const fb_cause = causeCrisi ? [P(T(causeCrisi))] : [ P(T('Le cause della crisi aziendale sono in corso di accertamento da parte degli organi della procedura sulla base della documentazione acquisita.')) ]
  const fb_macro = contestoMacro ? [P(T(contestoMacro))] : [ P(T('L\u2019analisi del contesto macroeconomico di riferimento \u00e8 stata condotta tenendo conto delle condizioni di mercato del settore di appartenenza dell\u2019azienda debitrice e delle dinamiche competitive che ne caratterizzano l\u2019operativit\u00e0.')) ]
  const fb_criteri = [
    P(T('La valutazione dei beni \u00e8 stata condotta secondo il metodo comparativo di mercato, integrato con il metodo del costo di riproduzione deprezzato, tenendo conto dello stato d\u2019uso effettivo, del grado di obsolescenza tecnica ed economica, nonch\u00e9 delle concrete possibilit\u00e0 di realizzo in sede di vendita giudiziale. Si \u00e8 altres\u00ec considerato il livello di specializzazione dei beni, la loro ricollocabilit\u00e0 sul mercato dell\u2019usato e la documentazione tecnica disponibile.')),
    P(T('Nel determinare i valori, si \u00e8 tenuto conto dei seguenti fattori: svalutazione fisiologica dovuta all\u2019utilizzo prolungato; limitata richiesta di mercato per beni destinati ad attivit\u00e0 settoriali specifiche; difficolt\u00e0 di ricollocazione in contesto liquidatorio, caratterizzato da tempi contingentati e limitate opportunit\u00e0 di valorizzazione; contesto di vendita forzata, che notoriamente deprime i valori di realizzo rispetto alle condizioni ordinarie di mercato.')),
    P([B('Contesto di stima: '), T(contestoStima||'Liquidazione giudiziale (valori liquidatori)')]),
    P([T('Al totale dei valori dell\u2019inventario \u00e8 applicata, a parte, una decurtazione del '), B(decPct.toString().replace('.',',')+'%'), T(' per assenza di garanzia, trattandosi di vendita giudiziaria, come riportato nel prospetto di sintesi.')]),
    ...(noteCriteri ? [P([B('Note aggiuntive: '), T(noteCriteri)])] : []),
  ]
  const fb_concl = [
    P([T('La presente perizia di stima, redatta in ottica di '), T(contesto), T(', rappresenta un quadro realistico e prudenziale del valore di realizzo dei beni appartenenti alla procedura '), B((proc.tipo||'')+' n. '+nrg+' \u2013 '+(proc.nome||'')), T((/\.$/.test(proc.nome||'') ? '' : '.')+' Si evidenzia che i valori indicati tengono debitamente conto delle attuali condizioni del mercato dell\u2019usato per beni strumentali, dello stato d\u2019uso effettivo degli stessi nonch\u00e9 delle concrete possibilit\u00e0 di alienazione in un contesto di vendita forzata.')]),
    P([T('\u00c8 stato inoltre considerato il carattere specifico e settoriale della dotazione inventariata, fattore che inevitabilmente incide sulle prospettive di collocamento sul mercato. Si precisa che eventuali variazioni delle condizioni di mercato, ovvero differenti modalit\u00e0 di vendita \u2013 sia in blocco che frazionata \u2013 potrebbero determinare oscillazioni rispetto ai valori qui determinati. Il valore complessivo stimato, al netto della decurtazione prudenziale, pari ad '), B(eu(netVG)), T(', costituisce quindi un riferimento attendibile e coerente per le finalit\u00e0 della procedura concorsuale.')]),
  ]

  const doc = new Document({ numbering:{ config:[{ reference:'blt', levels:[{ level:0, format:LevelFormat.BULLET, text:'-', alignment:AlignmentType.LEFT, style:{ paragraph:{ indent:{ left:360, hanging:360 } } } }] }] }, sections:[{
    properties:{ page:{ size:{ width:_MW, height:16838 }, margin:{ top:1200, right:_MM, bottom:1400, left:_MM } } },
    headers:{ default:hdr }, footers:{ default:ftr },
    children:[
      PC([B('RELAZIONE DI STIMA BENI MOBILI',30)], { spacing:{before:240,after:80} }),
      PC([T(proc.nome||'',{size:24})]),
      PC([T('Tribunale di '+(proc.tribunale||'')+' \u2014 '+(proc.tipo||'')+' N. R.G. '+nrg, {size:20,italics:true})]),
      BR(),
      H('1. DATI DELLA PROCEDURA'),
      BR(), tblProc, BR(),
      H('2. INTRODUZIONE ALLA PERIZIA DI STIMA'),
      ...(has(S.intro) ? aiRows(S.intro) : fb_intro),
      BR(),
      H('3. DESCRIZIONE DELL\u2019ATTIVIT\u00c0 E DELL\u2019IMPRESA'),
      ...(has(S.descr) ? aiRows(S.descr) : fb_descr),
      BR(),
      H('4. BENI AZIENDALI OGGETTO DI PERIZIA'),
      ...(has(S.beni) ? aiRows(S.beni) : fb_beni),
      BR(),
      H('5. CAUSE DELLA CRISI AZIENDALE'),
      ...(has(S.cause) ? aiRows(S.cause) : fb_cause),
      BR(),
      H('6. ANALISI MACROECONOMICA DEL SETTORE'),
      ...(has(S.macro) ? aiRows(S.macro) : fb_macro),
      ...(codiceAteco ? [P([B('Codice ATECO: '), T(codiceAteco)])] : []),
      BR(),
      H('7. CRITERI DI STIMA'),
      ...(has(S.criteri) ? aiRows(S.criteri) : fb_criteri),
      ...(beniEsclusi ? [P([B('Beni esclusi dalla stima: '), T(beniEsclusi)])] : []),
      BR(),
      H('8. INVENTARIO ANALITICO'),
      P(T('Si riporta di seguito l\u2019inventario analitico dei beni mobili rilevati, con l\u2019indicazione del valore unitario e totale ai fini della presente stima:')),
      BR(), tblInv, BR(),
      H('9. PROSPETTO DI SINTESI DELLA STIMA'),
      P(T('Si riporta di seguito il prospetto di sintesi del valore complessivo dei beni oggetto di perizia:')),
      BR(), tblSint, BR(),
      H('10. CONCLUSIONI'),
      ...(has(S.concl) ? aiRows(S.concl) : fb_concl),
      ...(noteConclusive ? [BR(), P(T(noteConclusive))] : []),
      BR(),
      P(T('Lecco, '+fd(dataSopralluogo||new Date().toISOString().slice(0,10))), { keepNext:true }),
      ...[B('Pro.Ges.S. S.r.l.'), T('L\u2019Amministratore Unico'), T('Luigi Impieri'), T(''), T('______________________________')]
        .map((r,i,a) => new Paragraph({ children:[r], alignment:AlignmentType.LEFT, indent:{ left:Math.floor(CW/2) }, keepNext:i < a.length-1 })),
    ]
  }]})
  return Packer.toBlob(doc)
}

function TabRelazioneStima({ proc }) {
  const { notify } = useStore()
  const [dataSopralluogo, setDataSopralluogo] = useState(new Date().toISOString().slice(0,10))
  const [sito, setSito] = useState('')
  const [attivita, setAttivita] = useState('')
  const [causeCrisi, setCauseCrisi] = useState('')
  const [decurtazione, setDecurtazione] = useState('15')
  const [contestoStima, setContestoStima] = useState(CONTESTI_STIMA[0])
  const [noteCriteri, setNoteCriteri] = useState('')
  const [contestoMacro, setContestoMacro] = useState('')
  const [codiceAteco, setCodiceAteco] = useState('')
  const [beniEsclusi, setBeniEsclusi] = useState('')
  const [noteConclusive, setNoteConclusive] = useState('')
  const [articoli, setArticoli] = useState([])
  const [generating, setGenerating] = useState(false)
  const [genStep, setGenStep] = useState('')

  useEffect(() => {
    if (proc?.id) {
      supabase.from('v_articoli_con_foto').select('*').eq('proc_id', proc.id).order('sort_order')
        .then(async ({ data }) => setArticoli(await firmaFoto(data || [])))
    }
  }, [proc?.id])

  const generaDocumento = async () => {
    setGenerating(true)
    let testoAI = ''
    try {
      try {
        setGenStep('ai')
        const nrg = (proc.num||'') + (proc.anno ? '/'+proc.anno : '')
        const totVG = articoli.reduce((s,a) => s + parseFloat(a.val_giud||0)*parseFloat(a.qta||1), 0)
        const eu2 = (n) => { const p = parseFloat(n||0).toFixed(2).split('.'); p[0]=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,'.'); return '\u20ac '+p[0]+','+p[1] }
        const elenco = articoli.slice(0,30).map((a,i) => (i+1)+'. '+(a.desc_breve||'—')+' (q.ta '+(a.qta||1)+', val. giud. '+eu2(a.val_giud||0)+')').join('\n')
        const prompt =
          'Sei un perito giudiziario esperto in valutazioni per procedure concorsuali italiane (D.Lgs. 14/2019 CCII).\n\n'
          + 'Redigi una RELAZIONE DI STIMA DETTAGLIATA per la procedura:\n'
          + '- '+(proc.tipo||'')+' n. '+nrg+' \u2013 '+(proc.nome||'')+'\n'
          + '- Tribunale di '+(proc.tribunale||'')+', GD: '+(proc.giudice||'')+'\n'
          + '- '+terminiProc(proc).qualita(proc.tipo)+': '+(proc.curatore||'')+'\n'
          + '- Sopralluogo: '+dataSopralluogo+'\n'
          + (sito ? '- Sito: '+sito+'\n' : '')
          + (attivita ? '- Attivita: '+attivita+'\n' : '')
          + (causeCrisi ? '- Cause crisi: '+causeCrisi+'\n' : '')
          + (contestoMacro ? '- Macro: '+contestoMacro+'\n' : '')
          + (codiceAteco ? '- ATECO: '+codiceAteco+'\n' : '')
          + '- Contesto stima: '+contestoStima+'\n'
          + '- Decurtazione del '+decurtazione+'% per assenza di garanzia (vendita giudiziaria), applicata A PARTE sul totale; valore di stima finale '+eu2(totVG*(1-(parseFloat(String(decurtazione).replace(',','.'))||0)/100))+' (cita solo questo come valore finale)\n'
          + (noteCriteri ? '- Note criteri: '+noteCriteri+'\n' : '')
          + (beniEsclusi ? '- Beni esclusi: '+beniEsclusi+'\n' : '')
          + (noteConclusive ? '- Note conclusive: '+noteConclusive+'\n' : '')
          + '\nInventario ('+articoli.length+' articoli, tot. giud. '+eu2(totVG)+'):\n'+elenco
          + (articoli.length>30 ? '\n...e altri '+(articoli.length-30)+' articoli' : '')
          + '\n\nREGOLE ASSOLUTE:\n'
          + '- Linguaggio tecnico-giuridico forense italiano\n'
          + '- Ogni sezione: almeno 3-4 paragrafi articolati\n'
          + '- NO valore di mercato. Solo valore giudiziario/liquidatorio\n'
          + '- Integra dati inventario nella narrativa\n'
          + '- NO tabelle (vengono aggiunte automaticamente)\n\n'
          + 'Redigi SOLO le sezioni seguenti, con esattamente questi titoli:\n'
        const parte1 = '## 2. INTRODUZIONE ALLA PERIZIA DI STIMA\n(Testo narrativo con: incarico del curatore con nome e qualifica, procedura, obiettivo, metodologia. Poi elenco puntato con: rilevazione fisica, attribuzione valore, abbattimenti prudenziali. NON ripetere i dati procedura già in tabella.)\n'
          + '## 3. DESCRIZIONE DELL ATTIVITA E DELL IMPRESA\n'
          + '## 4. BENI AZIENDALI OGGETTO DI PERIZIA\n'
          + '## 5. CAUSE DELLA CRISI AZIENDALE\n'
        const parte2 = '## 6. ANALISI MACROECONOMICA DEL SETTORE\n'
          + '## 7. CRITERI DI STIMA\n'
          + '## 10. CONCLUSIONI'
        // Due richieste: in una sola il testo superava il limite e le ultime sezioni restavano tronche
        const parti = await Promise.allSettled([parte1, parte2].map(x =>
          callAI({ messages:[{ role:'user', content:prompt+x }], max_tokens:3000 })))
        // Se una risposta si interrompe a metà frase, si scarta la frase incompleta
        testoAI = parti.map(r => r.status === 'fulfilled' ? r.value.trim().replace(/([.!?:;])[^.!?:;]*$/, '$1') : '').join('\n')
        if (parti.some(r => r.status === 'rejected') && testoAI.trim()) notify('AI: alcune sezioni usano il testo predefinito', 'warn', 4000)
        if (!testoAI.trim()) notify('AI non ha risposto — uso testo predefinito', 'warn', 3000)
      } catch {
        notify('AI non disponibile: documento con testo predefinito', 'warn', 4000)
      }
      setGenStep('docx')
      const logo = localStorage.getItem('ip_logo') || null
      const blob = await _genRelazioneStima(proc, {
        dataSopralluogo, sito, attivita, causeCrisi,
        decurtazione, contestoStima, noteCriteri,
        contestoMacro, codiceAteco, beniEsclusi, noteConclusive, testoAI
      }, articoli, logo)
      _dl(blob, 'Relazione_Stima_'+(proc.nome||'').replace(/\s+/g,'_')+'.docx')
      notify('Relazione di Stima generata', 'ok')
    } catch(e) { notify('Errore: '+e.message, 'err') }
    finally { setGenerating(false); setGenStep('') }
  }

  const TA = (label, val, set, ph) => (
    <div className="form-col-full form-group">
      {label && <label className="form-label">{label}</label>}
      <textarea className="form-input" value={val} onChange={e=>set(e.target.value)} placeholder={ph} rows={3} />
    </div>
  )

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {/* Dati procedura */}
      <div className="card">
        <div className="card-header"><div className="card-title">🏛 Dati procedura (da InventPro)</div></div>
        <div className="card-body">
          <div style={{ background:'var(--bg2)', borderRadius:8, padding:'12px 16px', fontSize:13 }}>
            {[['Procedura',proc.nome],['Tipo',proc.tipo],['N. R.G.',(proc.num||'')+(proc.anno?'/'+proc.anno:'')],
              ['Tribunale',proc.tribunale],['Giudice Delegato',proc.giudice],['Liquidatore/Curatore',proc.curatore],
              ['Commissionario','Pro.Ges.S. Srl']].map(([l,v])=>(
              <div key={l} style={{ display:'flex', gap:12, marginBottom:4 }}>
                <span style={{ color:'var(--text3)', minWidth:160 }}>{l}</span>
                <span style={{ fontWeight:500 }}>{v||'—'}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Info AI */}
      <div className="card">
        <div className="card-header"><div className="card-title">🌐 Informazioni azienda per l'AI</div></div>
        <div className="card-body">
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Sito internet (facoltativo)</label>
              <input className="form-input" value={sito} onChange={e=>setSito(e.target.value)} placeholder="https://www.esempio.it" />
            </div>
            <div className="form-group">
              <label className="form-label">Data sopralluogo / perizia</label>
              <input type="date" className="form-input" value={dataSopralluogo} onChange={e=>setDataSopralluogo(e.target.value)} />
            </div>
            {TA("Di cosa si occupa / occupava l'azienda", attivita, setAttivita, "Es: officina metalmeccanica specializzata in lavorazioni per conto terzi, tornitura e fresatura CNC...")}
          </div>
        </div>
      </div>
      {/* Cause crisi */}
      <div className="card">
        <div className="card-header"><div className="card-title">📉 Cause della crisi aziendale</div></div>
        <div className="card-body"><div className="form-grid">{TA('', causeCrisi, setCauseCrisi, 'Es: difficoltà finanziarie legate a calo ordini, perdita commesse principali, aumento costi energia...')}</div></div>
      </div>
      {/* Criteri */}
      <div className="card">
        <div className="card-header"><div className="card-title">⚖️ Criteri di valutazione applicati</div></div>
        <div className="card-body">
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Decurtazione per assenza di garanzia (%)</label>
              <input className="form-input" value={decurtazione} onChange={e=>setDecurtazione(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Contesto di stima</label>
              <select className="form-input" value={contestoStima} onChange={e=>setContestoStima(e.target.value)}>
                {CONTESTI_STIMA.map(cs => <option key={cs}>{cs}</option>)}
              </select>
            </div>
            {TA('Note aggiuntive sui criteri (facoltativo)', noteCriteri, setNoteCriteri, 'Es: macchinari privi di certificazione CE valorizzati come rottame, presenza di beni di proprietà di terzi esclusi...')}
          </div>
        </div>
      </div>
      {/* Macro */}
      <div className="card">
        <div className="card-header"><div className="card-title">📊 Contesto macroeconomico del settore</div></div>
        <div className="card-body">
          <div className="form-grid">
            {TA('', contestoMacro, setContestoMacro, 'Es: il settore manifatturiero ha subito pressioni da aumento costi energetici e delle materie prime...')}
            <div className="form-col-full form-group">
              <label className="form-label">Codice ATECO del settore (facoltativo)</label>
              <input className="form-input" value={codiceAteco} onChange={e=>setCodiceAteco(e.target.value)} placeholder="Es: 25.62 - Lavori di meccanica" />
            </div>
          </div>
        </div>
      </div>
      {/* Beni esclusi */}
      <div className="card">
        <div className="card-header"><div className="card-title">🚫 Beni esclusi dalla stima</div></div>
        <div className="card-body"><div className="form-grid">{TA('', beniEsclusi, setBeniEsclusi, 'Es: beni in leasing, beni di proprietà di terzi, assets immateriali (avviamento, marchi, licenze)...')}</div></div>
      </div>
      {/* Note conclusive */}
      <div className="card">
        <div className="card-header"><div className="card-title">📝 Note conclusive</div></div>
        <div className="card-body"><div className="form-grid">{TA('', noteConclusive, setNoteConclusive, 'Es: i valori riportati sono da ritenersi stime prudenziali in ottica liquidatoria, soggetti a variazioni...')}</div></div>
      </div>
      {/* Inventario */}
      <div className="card">
        <div className="card-header"><div className="card-title">📦 Inventario analitico</div></div>
        <div className="card-body">
          <p style={{ fontSize:13, color:'var(--text2)', margin:0 }}>
            {articoli.length > 0
              ? <>{articoli.length} articoli da InventPro verranno inclusi nel documento con U.M., quantità e valori.</>
              : 'Nessun articolo trovato per questa procedura.'}
          </p>
        </div>
      </div>
      {/* Pulsante unico */}
      <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:8, paddingBottom:24 }}>
        {generating && (
          <div style={{ fontSize:13, color:'var(--accent)', fontWeight:500 }}>
            {genStep==='ai' ? '✦ Generazione testo con AI…' : genStep==='docx' ? '📄 Creazione documento Word…' : ''}
          </div>
        )}
        <button className="btn btn-primary" onClick={generaDocumento}
          disabled={generating || articoli.length===0}
          style={{ minWidth:280, justifyContent:'center' }}>
          <Download size={14} />
          {generating ? 'In corso…' : '✦ Genera Relazione di Stima (.docx)'}
        </button>
        <div style={{ fontSize:11, color:'var(--text3)' }}>
          L'AI genererà automaticamente il testo forense prima di creare il documento.
        </div>
      </div>
    </div>
  )
}

const TABS_ALL = [
  { id: 'anagrafica', label: 'Anagrafica', icon: FileText },
  { id: 'sedi', label: 'Sedi', icon: MapPin },
  { id: 'inventario', label: 'Inventario', icon: Package },
  { id: 'lotti', label: 'Lotti', icon: Layers },
  { id: 'contratti', label: 'Contratti', icon: Download, adminOnly: true },
  { id: 'relazione', label: 'Rel. di Stima', icon: FileText, adminOnly: true },
]

export default function ProceduraDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { setCurrentProc, notify, profile } = useStore()
  const [proc, setProc] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('anagrafica')
  const [showEdit, setShowEdit] = useState(false)
  const isAdmin = profile?.is_admin
  const TABS = TABS_ALL.filter(t => !t.adminOnly || isAdmin)

  const cambiaStato = async (nuovoStato) => {
    if (!confirm(`Impostare la procedura come "${nuovoStato}"?`)) return
    const { data, error } = await supabase.from('procedure').update({ status: nuovoStato }).eq('id', id).select('*, sedi(*)').single()
    if (error) { notify('Errore: ' + error.message, 'err'); return }
    setProc(normProc(data)); setCurrentProc(normProc(data))
    notify('Stato aggiornato: ' + nuovoStato, 'ok')
  }

  const eliminaProcedura = async () => {
    if (!confirm('Eliminare definitivamente questa procedura? L\'operazione non è reversibile.')) return
    if (!confirm('Sei sicuro? Verranno eliminati anche tutti i dati collegati (inventario, lotti, avvisi).')) return
    const { error } = await supabase.from('procedure').delete().eq('id', id)
    if (error) { notify('Errore: ' + error.message, 'err'); return }
    notify('Procedura eliminata', 'ok')
    navigate('/procedure')
  }

  useEffect(() => {
    supabase.from('procedure').select('*, sedi(*)').eq('id', id).single().then(({ data, error }) => {
      if (error) { notify('Procedura non trovata', 'err'); navigate('/procedure'); return }
      setProc(normProc(data)); setCurrentProc(normProc(data)); setLoading(false)
    })
  }, [id])

  if (loading) return <><Topbar title="Caricamento…" /><div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="spinner" /></div></>
  if (!proc) return null
  const sb = STATUS_BADGE[proc.status] || { cls: 'badge-gray', label: proc.status }

  return (
    <>
      <Topbar
        title={proc.nome}
        subtitle={`${proc.tipo} · ${proc.tribunale || ''} · ${proc.num ? proc.num+(proc.anno?'/'+proc.anno:'') : ''}`}
        actions={<div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`badge ${sb.cls}`}>{sb.label}</span>
          {isAdmin && proc.status === 'attiva' && (
            <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-y)'}} onClick={()=>cambiaStato('sospesa')}>⏸ <span className="hide-mobile">Sospendi</span></button>
          )}
          {isAdmin && proc.status === 'sospesa' && (
            <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-g)'}} onClick={()=>cambiaStato('attiva')}>▶ <span className="hide-mobile">Riattiva</span></button>
          )}
          {isAdmin && proc.status !== 'chiusa' && (
            <button className="btn btn-ghost btn-sm" style={{color:'var(--text3)'}} onClick={()=>cambiaStato('chiusa')}>✓ <span className="hide-mobile">Chiudi</span></button>
          )}
          {isAdmin && proc.status === 'chiusa' && (
            <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-g)'}} onClick={()=>cambiaStato('attiva')}>▶ <span className="hide-mobile">Riapri</span></button>
          )}
          {isAdmin && <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-r)'}} onClick={eliminaProcedura}><Trash2 size={13}/></button>}
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/procedure')}><ArrowLeft size={13} /></button>
        </div>}
      />
      <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
        <div className="tabs">
          {TABS.map(t => <div key={t.id} className={`tab ${tab===t.id?'active':''}`} onClick={() => setTab(t.id)}><t.icon size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />{t.label}</div>)}
        </div>
        {tab === 'anagrafica' && <TabAnagrafica proc={proc} onEdit={() => setShowEdit(true)} isAdmin={isAdmin} />}
        {tab === 'sedi' && <TabSedi procId={proc.id} />}
        {tab === 'inventario' && <TabInventarioPreview procId={proc.id} />}
        {tab === 'lotti' && <Empty icon="📋" title="Lotti" sub="Vai alla sezione Lotti per gestire i lotti di vendita" />}
        {tab === 'contratti' && <TabContratti proc={proc} />}
        {tab === 'relazione' && <TabRelazioneStima proc={proc} />}
      </div>
      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Modifica procedura" wide>
        <ProcForm proc={proc} onClose={() => setShowEdit(false)} onSave={(p) => { setProc(p); setCurrentProc(p); setShowEdit(false) }} />
      </Modal>
    </>
  )
}
