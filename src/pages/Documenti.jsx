import { useEffect, useState } from 'react'
import { callAI } from '../lib/ai'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore'
import { Topbar, Spinner, Modal, Empty } from '../components/layout'
import { supabase } from '../lib/supabase'
import { fmtTipo } from '../lib/tipo'
import { terminiProc } from '../lib/genere'
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, AlignmentType,
         BorderStyle, WidthType, ShadingType, Header, Footer, ImageRun, LevelFormat } from 'docx'
import { Plus, Edit, Trash2, FileText, Sparkles, Download } from 'lucide-react'

const TIPI_DOC = [
  { id: 'relazione',      label: 'Relazione particolareggiata', art: 'Art. 130 CCII', icon: '📋', sezioni: [
    { id: 'premessa',        label: 'Premessa e nomina',           hint: 'Descrivi la nomina del curatore, il decreto del Tribunale e le prime attività svolte.' },
    { id: 'cause',           label: 'Cause della crisi',           hint: 'Analizza le cause endogene ed esogene dell\'insolvenza e il momento di manifestazione.' },
    { id: 'diligenza',       label: 'Diligenza del debitore',      hint: 'Valuta le scelte gestionali, il rispetto degli obblighi contabili e i comportamenti pre-procedura.' },
    { id: 'responsabilita',  label: 'Responsabilità',              hint: 'Esamina eventuali responsabilità civili e penali di amministratori e organi di controllo.' },
    { id: 'attivo',          label: 'Consistenza dell\'attivo',    hint: 'Descrivi i beni dell\'attivo: immobili, mobili, crediti, partecipazioni.' },
    { id: 'passivo',         label: 'Consistenza del passivo',     hint: 'Descrivi il passivo: debiti verso banche, fornitori, Erario, dipendenti.' },
  ]},
  // Contenuto dell'art. 213, commi 3-5 e 8, CCII (per la controllata l'art. 272 vi rinvia in quanto compatibile)
  { id: 'programma_liq',  label: 'Programma di liquidazione',   art: 'Art. 213 CCII', icon: '📅', sezioni: [
    { id: 'premessa',     label: 'Premessa e attivo inventariato', hint: 'Riferimenti della procedura, inventario redatto e quadro sintetico dell\'attivo da liquidare, per categorie e con i valori di stima.' },
    { id: 'conservazione',label: 'Conservazione del valore dell\'impresa', hint: 'Opportunità di esercizio dell\'impresa, affitto dell\'azienda o di rami, cessione unitaria dell\'azienda, di rami o di beni e rapporti in blocco (art. 213, c. 4, e art. 214 CCII); se non praticabili, motivarlo.' },
    { id: 'immobili',     label: 'Liquidazione immobili',         hint: 'Modalità, criteri e tempi di vendita degli immobili, valori di stima, stima del realizzo; se non vi sono immobili, darne atto.' },
    { id: 'mobili',       label: 'Liquidazione degli altri beni', hint: 'Beni mobili, macchinari, attrezzature, rimanenze e beni registrati: modalità di vendita competitiva tramite soggetto specializzato (art. 216 CCII), lotti, valori di stima e tempi.' },
    { id: 'crediti',      label: 'Riscossione dei crediti',       hint: 'Crediti commerciali, tributari e altri: prospettive di riscossione, eventuale cessione o mandato a riscuotere (art. 215 CCII), costi e tempi.' },
    { id: 'azioni',       label: 'Azioni giudiziali',             hint: 'Azioni revocatorie, di responsabilità e risarcitorie in corso o da intraprendere, con i costi del primo grado di giudizio, e liti pendenti.' },
    { id: 'esiti',        label: 'Esiti delle liquidazioni già compiute', hint: 'Liquidazioni già effettuate prima del programma e loro esiti; se nessuna, darne atto.' },
    { id: 'costi',        label: 'Costi, tempi e termine della liquidazione', hint: 'Costi presumibili; cronoprogramma con primo esperimento di vendita e avvio del recupero crediti entro otto mesi dall\'apertura (art. 213, c. 5) e completamento entro cinque anni dal deposito della sentenza (art. 213, c. 8); eventuale rinuncia a liquidare beni non convenienti (art. 213, c. 2).' },
  ]},
  { id: 'rapporto',       label: 'Rapporto riepilogativo',       art: 'Art. 130 CCII', icon: '📊', sezioni: [
    { id: 'attivita',     label: 'Attività svolte',               hint: 'Descrivi le principali attività svolte nel periodo di riferimento.' },
    { id: 'stato_proc',   label: 'Stato della procedura',         hint: 'Aggiorna sullo stato attuale: liquidazione, creditori, incassi.' },
    { id: 'prospettive',  label: 'Prospettive',                   hint: 'Indica le prospettive di realizzo e i prossimi passi.' },
  ]},
]

const eur = (n) => { const p = Number(n || 0).toFixed(2).split('.'); return '€ ' + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + p[1] }

// Riepilogo dell'inventario e dei lotti, passato all'AI perché non inventi i beni
async function datiProcedura(procId) {
  const [{ data: arts }, { data: lotti }] = await Promise.all([
    supabase.from('v_articoli_con_foto').select('*').eq('proc_id', procId),
    supabase.from('lotti').select('*, lotti_articoli(articolo_id)').eq('proc_id', procId).order('numero'),
  ])
  const a = arts || []
  if (!a.length) return 'Nessun bene inventariato nell\'app.'
  const gruppi = {}
  for (const x of a) {
    const k = (x.tipologia_siecic || 'BENE MOBILE') + (x.sottocategoria ? ' — ' + x.sottocategoria : '')
    const v = Number(x.val_giud || 0) * Number(x.qta || 1)
    gruppi[k] = gruppi[k] || { n: 0, v: 0, es: [] }
    gruppi[k].n++; gruppi[k].v += v
    if (gruppi[k].es.length < 5) gruppi[k].es.push(x.desc_breve || '')
  }
  const tot = Object.values(gruppi).reduce((s, x) => s + x.v, 0)
  return [
    `Beni inventariati: ${a.length}, valore di stima complessivo ${eur(tot)}.`,
    ...Object.entries(gruppi).map(([k, x]) => `- ${k}: ${x.n} voci, ${eur(x.v)} (es. ${x.es.filter(Boolean).join('; ')})`),
    (lotti || []).length ? 'Lotti di vendita formati:\n' + lotti.map(l => `- Lotto ${l.numero || ''} ${l.nome || ''}: ${(l.lotti_articoli || []).length} beni, prezzo base ${l.prezzo_base ? eur(String(l.prezzo_base).includes(',') ? String(l.prezzo_base).replace(/\./g, '').replace(',', '.') : l.prezzo_base) : 'da definire'}`).join('\n') : 'Lotti di vendita: non ancora formati.',
  ].join('\n')
}

// ── Esportazione Word ────────────────────────────────────────────────
const W = 11906, M = 1134, CW = W - M * 2
async function scaricaWord(tipo, proc, sezioni, dataDoc) {
  const g = terminiProc(proc)
  const ruolo = g.qualita(fmtTipo(proc.tipo))
  const ctrl = /controllata/i.test(proc.tipo || '')
  const art = tipo.id === 'programma_liq' && ctrl ? 'Art. 272 CCII' : tipo.art
  const nrg = (proc.num || '') + (proc.anno ? '/' + proc.anno : '')
  const T = (t, o = {}) => new TextRun({ text: String(t ?? ''), font: 'Gadugi', size: 22, ...o })
  const P = (ch, o = {}) => new Paragraph({ children: Array.isArray(ch) ? ch : [ch], alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 300 }, ...o })
  const C = (ch, o = {}) => P(ch, { alignment: AlignmentType.CENTER, ...o })
  const H = (t) => new Paragraph({ children: [T(t, { bold: true, size: 24 })], keepNext: true, spacing: { before: 280, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '244061', space: 4 } } })
  const testo = (t) => String(t || '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '').split('\n').map(r => r.trim()).filter(Boolean)
    .map(r => /^[•\-]\s+/.test(r)
      ? new Paragraph({ numbering: { reference: 'blt', level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 80, line: 300 }, children: [T(r.replace(/^[•\-]\s+/, ''))] })
      : P(T(r)))
  const BT = { style: BorderStyle.SINGLE, size: 1, color: 'AAAAAA' }
  const cell = (t, w, sh) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders: { top: BT, bottom: BT, left: BT, right: BT },
    shading: sh ? { fill: sh, type: ShadingType.CLEAR } : undefined, margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ children: [T(t, { size: 20 })] })] })
  const righe = [['Procedura', proc.nome], ['Tipo', fmtTipo(proc.tipo) + ' n. ' + nrg], ['Tribunale', proc.tribunale],
    ['Giudice Delegato', proc.giudice], [ruolo, proc.curatore],
    ['Sentenza', [proc.sentenza_num && 'n. ' + proc.sentenza_num, proc.data_apertura && 'del ' + new Date(proc.data_apertura).toLocaleDateString('it-IT')].filter(Boolean).join(' ')]]
  const tbl = new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: [CW * 0.35, CW * 0.65],
    rows: righe.map(([l, v]) => new TableRow({ children: [cell(l, CW * 0.35, 'EEF2F7'), cell(v || '—', CW * 0.65)] })) })
  const logo = localStorage.getItem('ip_logo')
  const compilate = tipo.sezioni.filter(z => (sezioni[z.id] || '').trim())
  const doc = new Document({
    numbering: { config: [{ reference: 'blt', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 360 } } } }] }] },
    sections: [{
      properties: { page: { size: { width: W, height: 16838 }, margin: { top: 1300, bottom: 1300, left: M, right: M } } },
      headers: { default: new Header({ children: [new Paragraph({ children: logo ? [new ImageRun({ data: logo.split(',')[1], transformation: { width: 150, height: 50 }, type: 'png' })] : [] })] }) },
      footers: { default: new Footer({ children: [C(T(fmtTipo(proc.tipo) + ' n. ' + nrg + ' — ' + (proc.nome || ''), { size: 16 }))] }) },
      children: [
        C(T('TRIBUNALE DI ' + (proc.tribunale || '').toUpperCase(), { bold: true })),
        C(T(fmtTipo(proc.tipo).toUpperCase() + ' N. ' + nrg, { bold: true })),
        C(T('\u201c' + (proc.nome || '') + '\u201d', { bold: true })),
        C(T(tipo.label.toUpperCase(), { bold: true, size: 28 }), { spacing: { before: 360, after: 60 } }),
        C(T('(' + art.replace('Art.', 'art.') + ')', { italics: true })),
        new Paragraph({ children: [] }),
        P([T('Ill.mo Sig. Giudice Delegato' + (proc.giudice ? ' ' + proc.giudice : '') + ',')]),
        P(T(g.apertura + ' ' + (proc.curatore || '__________') + ', ' + g.nominato + ' ' + ruolo + ' della procedura in epigrafe, deposita ' + ({ relazione: 'la presente relazione particolareggiata', rapporto: 'il presente rapporto riepilogativo' }[tipo.id] || 'il presente programma di liquidazione') + '.')),
        tbl,
        ...compilate.flatMap((z, i) => [H((i + 1) + '. ' + z.label.toUpperCase()), ...testo(sezioni[z.id])]),
        new Paragraph({ children: [] }),
        P(T((proc.tribunale || 'Lecco') + ', ' + (dataDoc ? new Date(dataDoc).toLocaleDateString('it-IT') : '')), { keepNext: true }),
        ...[T(g.ilLa + ' ' + ruolo, { bold: true }), T(proc.curatore || ''), T(''), T('______________________________')]
          .map((r, i, a) => new Paragraph({ children: [r], indent: { left: Math.floor(CW / 2) }, keepNext: i < a.length - 1 })),
      ],
    }],
  })
  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob); const el = document.createElement('a')
  el.href = url; el.download = tipo.label.replace(/\s+/g, '_') + '_' + (proc.nome || '').replace(/[^\w]+/g, '_') + '.docx'
  document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000)
  return compilate.length
}

function fmtDate(d) { if (!d) return '—'; return new Date(d).toLocaleDateString('it-IT') }

// ── Form documento ───────────────────────────────────────────────────
function DocumentoForm({ tipo, procId, documento, onSave, onClose }) {
  const { notify, profile } = useStore()
  const [sezioni, setSezioni] = useState(documento?.sezioni || {})
  const [loading, setLoading] = useState({})
  const [saving, setSaving] = useState(false)
  const [dataDoc, setDataDoc] = useState(documento?.data_doc || new Date().toISOString().substr(0, 10))

  const generaSezione = async (sez) => {
    setLoading(l => ({ ...l, [sez.id]: true }))
    try {
      const proc = (await supabase.from('procedure').select('*').eq('id', procId).single()).data || {}
      const dati = await datiProcedura(procId)
      const g = terminiProc(proc)
      const prompt = `Sei un esperto di diritto concorsuale italiano con ventennale esperienza nella redazione di atti giudiziali.
${[
  'STILE OBBLIGATORIO: italiano forense formale e tecnico-giuridico.',
  'Usa: "si è proceduto a", "è stato accertato che", "si evidenzia che", "ai sensi di", "alla luce di".',
  'Frasi complete con subordinate. Niente telegrafismo.',
  'Cita norme pertinenti con articolo e fonte precisi (es. art. 130 CCII, art. 2392 c.c.).',
  'Usa "•" per elenchi puntati. Ogni voce termina con punto e virgola.',
  'Genera SOLO il corpo del testo, senza titoli o note. 300-600 parole.',
  'Ogni dato non presente qui sotto (crediti, azioni, contratti, costi, date) NON va inventato: scrivi [DA COMPLETARE] dove serve.',
  'Non usare markdown (niente asterischi o cancelletti).',
].join('\n')}

PROCEDURA: ${fmtTipo(proc.tipo)} "${proc.nome || ''}" n. ${proc.num || ''}/${proc.anno || ''}, Tribunale di ${proc.tribunale || ''}
${g.qualita(fmtTipo(proc.tipo)).toUpperCase()}: ${proc.curatore || ''}
GIUDICE DELEGATO: ${proc.giudice || '[DA COMPLETARE]'}
SENTENZA DI APERTURA: ${proc.sentenza_num ? 'n. ' + proc.sentenza_num : '[n. DA COMPLETARE]'} del ${proc.data_apertura ? new Date(proc.data_apertura).toLocaleDateString('it-IT') : '[DATA DA COMPLETARE]'}
SOGGETTO SPECIALIZZATO ALLA VENDITA: ${proc.commissionario || 'Pro.Ges.S. S.r.l.'} (gestore delle vendite telematiche, piattaforma www.progess-italia.it)

DATI REALI DELL'INVENTARIO (usa SOLO questi; non inventare beni, importi, date o fatti):
${dati}
SEZIONE DA REDIGERE: ${sez.label} (${tipo.id === 'programma_liq' && /controllata/i.test(proc.tipo || '') ? 'art. 272 CCII, che rinvia all\'art. 213 in quanto compatibile' : tipo.art})
ISTRUZIONI SPECIFICHE: ${sez.hint}
${sezioni[sez.id] ? 'BOZZA PRECEDENTE (migliora e arricchisci): ' + sezioni[sez.id].substring(0, 500) : ''}`

      const testo = await callAI({ messages: [{ role: 'user', content: prompt }] })
      setSezioni(s => ({ ...s, [sez.id]: testo }))
      notify('Sezione generata', 'ok')
    } catch (e) { notify('Errore AI: ' + e.message, 'err') }
    finally { setLoading(l => ({ ...l, [sez.id]: false })) }
  }

  const modificato = JSON.stringify(sezioni) !== JSON.stringify(documento?.sezioni || {})
  const chiudi = () => { if (!modificato || confirm('Ci sono modifiche non salvate. Chiudere senza salvare?')) onClose() }

  const handleSave = async () => {
    setSaving(true)
    try {
      const payload = { tipo: tipo.id, proc_id: procId, sezioni, data_doc: dataDoc, titolo: tipo.label }
      let res
      if (documento?.id) {
        res = await supabase.from('documenti').update(payload).eq('id', documento.id).select().single()
      } else {
        res = await supabase.from('documenti').insert(payload).select().single()
      }
      if (res.error) throw res.error
      notify('Documento salvato', 'ok')
      onSave(res.data)
    } catch (e) { notify('Errore: ' + e.message, 'err') }
    finally { setSaving(false) }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, padding: 14, background: 'rgba(59,111,255,0.06)', borderRadius: 10, border: '1px solid rgba(59,111,255,0.15)' }}>
        <span style={{ fontSize: 28 }}>{tipo.icon}</span>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{tipo.label}</div>
          <div style={{ fontSize: 12, color: 'var(--accent)' }}>{tipo.art}</div>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Data documento</label>
          <input type="date" className="form-input" value={dataDoc} onChange={e => setDataDoc(e.target.value)} style={{ width: 160 }} />
        </div>
      </div>

      {tipo.sezioni.map((sez, i) => (
        <div key={sez.id} style={{ marginBottom: 20, border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--bg3)', borderBottom: sezioni[sez.id] ? '1px solid var(--border)' : 'none' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{i + 1}. {sez.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{sez.hint.substring(0, 80)}…</div>
            </div>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => generaSezione(sez)}
              disabled={loading[sez.id]}
              style={{ flexShrink: 0 }}>
              <Sparkles size={12} />
              {loading[sez.id] ? 'Generazione…' : sezioni[sez.id] ? 'Rigenera' : 'Genera con AI'}
            </button>
          </div>
          <div style={{ padding: '12px 16px' }}>
            <textarea
              className="form-input"
              value={sezioni[sez.id] || ''}
              onChange={e => setSezioni(s => ({ ...s, [sez.id]: e.target.value }))}
              rows={sezioni[sez.id] ? 8 : 3}
              placeholder={loading[sez.id] ? 'Generazione in corso…' : 'Clicca "Genera con AI" oppure scrivi il testo manualmente…'}
              style={{ width: '100%', resize: 'vertical' }}
            />
          </div>
        </div>
      ))}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
        <button className="btn btn-ghost" onClick={chiudi}>Annulla</button>
        <button className="btn btn-ghost" disabled={!Object.values(sezioni).some(v => (v || '').trim())} onClick={async () => {
          try {
            const proc = (await supabase.from('procedure').select('*').eq('id', procId).single()).data || {}
            const n = await scaricaWord(tipo, proc, sezioni, dataDoc)
            notify(n < tipo.sezioni.length ? `Word scaricato: ${n} sezioni su ${tipo.sezioni.length} compilate` : 'Word scaricato', n < tipo.sezioni.length ? 'warn' : 'ok')
          } catch (e) { notify('Errore: ' + e.message, 'err') }
        }}><Download size={13} /> Scarica Word</button>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Salvataggio…' : documento?.id ? 'Aggiorna documento' : 'Salva documento'}
        </button>
      </div>
    </div>
  )
}

// ── Pagina principale ────────────────────────────────────────────────
export default function Contratti() {
  const { currentProc, notify } = useStore()
  const navigate = useNavigate()
  const [documenti, setDocumenti] = useState([])
  const [loading, setLoading] = useState(true)
  const [showTipi, setShowTipi] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [selTipo, setSelTipo] = useState(null)
  const [editDoc, setEditDoc] = useState(null)

  useEffect(() => {
    if (!currentProc) { navigate('/procedure'); return }
    loadDocumenti()
  }, [currentProc])

  const loadDocumenti = async () => {
    setLoading(true)
    const { data } = await supabase.from('documenti').select('*').eq('proc_id', currentProc.id).order('created_at', { ascending: false })
    setDocumenti(data || [])
    setLoading(false)
  }

  const deleteDoc = async (id) => {
    if (!confirm('Eliminare questo documento?')) return
    await supabase.from('documenti').delete().eq('id', id)
    notify('Documento eliminato', 'ok')
    loadDocumenti()
  }

  const openNuovo = (tipo) => {
    setSelTipo(tipo)
    setEditDoc(null)
    setShowTipi(false)
    setShowForm(true)
  }

  const openEdit = (doc) => {
    const tipo = TIPI_DOC.find(t => t.id === doc.tipo)
    if (!tipo) return
    setSelTipo(tipo)
    setEditDoc(doc)
    setShowForm(true)
  }

  if (!currentProc) return null

  return (
    <>
      <Topbar
        title="Documenti procedura"
        subtitle={currentProc.nome}
        actions={
          <button className="btn btn-primary btn-sm" onClick={() => setShowTipi(true)}>
            <Plus size={14} /> Nuovo documento
          </button>
        }
      />
      <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>

        {loading ? <Spinner /> : documenti.length === 0 ? (
          <Empty icon="📝" title="Nessun documento" sub="Crea il primo documento della procedura con l'AI" />
        ) : (
          <div className="table-card">
            <table>
              <thead>
                <tr>
                  <th>Tipo documento</th>
                  <th>Norma</th>
                  <th>Data</th>
                  <th>Sezioni compilate</th>
                  <th style={{ width: 100 }}></th>
                </tr>
              </thead>
              <tbody>
                {documenti.map(doc => {
                  const tipo = TIPI_DOC.find(t => t.id === doc.tipo)
                  const nSezioni = Object.keys(doc.sezioni || {}).filter(k => doc.sezioni[k]).length
                  const totSezioni = tipo?.sezioni.length || 0
                  return (
                    <tr key={doc.id} onClick={() => openEdit(doc)}>
                      <td style={{ fontWeight: 500 }}>
                        <span style={{ marginRight: 8 }}>{tipo?.icon}</span>{tipo?.label || doc.tipo}
                      </td>
                      <td><span className="badge badge-blue">{tipo?.art}</span></td>
                      <td className="muted">{fmtDate(doc.data_doc)}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--border)', borderRadius: 3, maxWidth: 80 }}>
                            <div style={{ height: '100%', background: nSezioni === totSezioni ? 'var(--accent-g)' : 'var(--accent)', borderRadius: 3, width: totSezioni ? `${(nSezioni / totSezioni) * 100}%` : '0%' }} />
                          </div>
                          <span style={{ fontSize: 12, color: 'var(--text2)' }}>{nSezioni}/{totSezioni}</span>
                        </div>
                      </td>
                      <td onClick={e => e.stopPropagation()}>
                        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--accent-r)' }} onClick={() => deleteDoc(doc.id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Seleziona tipo documento */}
      <Modal open={showTipi} onClose={() => setShowTipi(false)} title="Seleziona tipo documento">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {TIPI_DOC.map(t => (
            <div key={t.id} onClick={() => openNuovo(t)} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px',
              border: '1px solid var(--border)', borderRadius: 10, cursor: 'pointer',
              transition: 'all 0.15s', background: 'var(--bg3)'
            }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.background = 'rgba(59,111,255,0.06)' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.background = 'var(--bg3)' }}>
              <span style={{ fontSize: 28, flexShrink: 0 }}>{t.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{t.label}</div>
                <div style={{ fontSize: 11, color: 'var(--accent)' }}>{t.art}</div>
                <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{t.sezioni.length} sezioni con generazione AI</div>
              </div>
              <FileText size={16} color="var(--text3)" />
            </div>
          ))}
        </div>
      </Modal>

      {/* Editor documento */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title={selTipo?.label || ''} wide>
        {selTipo && (
          <DocumentoForm
            tipo={selTipo}
            procId={currentProc.id}
            documento={editDoc}
            onClose={() => setShowForm(false)}
            onSave={() => { setShowForm(false); loadDocumenti() }}
          />
        )}
      </Modal>
    </>
  )
}
