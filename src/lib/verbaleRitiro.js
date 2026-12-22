// Verbale di ritiro e consegna di un bene mobile registrato (veicolo), precompilato con i dati della procedura e del bene
import { Document, Packer, Paragraph, TextRun, AlignmentType, TabStopType, Header, Footer, ImageRun, Tab } from 'docx'
import { fmtTipo, normProc } from './tipo'
import { terminiProc } from './genere'
import { supabase } from './supabase'

const W = 11906, M = 1134, CW = W - 2 * M     // A4, margini 2 cm
const FONT = 'Calibri'
const T = (t, o = {}) => new TextRun({ text: t, font: FONT, size: o.size || 20, bold: o.bold, italics: o.italics })

// Riga del modulo: segmenti [etichetta, valore, fine] con puntini fino alla posizione "fine" (in frazione della riga)
function riga(segmenti, o = {}) {
  const children = []
  const tabs = []
  segmenti.forEach(([lab, val, fine], i) => {
    if (i > 0) children.push(T('  '))
    // I valori già noti vanno in grassetto, dopo i due punti, per distinguerli dalle etichette
    if (lab) children.push(T(lab + (val && !/[:.]$/.test(lab) ? ': ' : ' '), { bold: o.bold }))
    if (val) children.push(T(String(val) + ' ', { bold: true }))
    const pos = Math.round(CW * (fine ?? 1))
    // Puntini solo dove c'è da scrivere a penna; un campo già compilato a fine riga non ha bisogno della tabulazione
    if (val && i === segmenti.length - 1) return
    tabs.push({ type: TabStopType.RIGHT, position: pos, leader: val ? 'none' : 'dot' })
    children.push(new TextRun({ children: [new Tab()], font: FONT, size: 20 }))
  })
  return new Paragraph({ children, tabStops: tabs, spacing: { after: 90, line: 300 } })
}
const P = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [children], alignment: o.align, spacing: { after: o.after ?? 90, before: o.before ?? 0, line: 300 } })
const box = '\u2610 '

const VEICOLO = { Motoveicolo: 'MOTOCICLO', Autovettura: 'AUTOVEICOLO', Autocarro: 'AUTOCARRO', Natante: 'NATANTE', Aeromobile: 'AEROMOBILE' }
const vNome = (sc) => ({ Motoveicolo: 'motociclo', Autovettura: 'autoveicolo', Autocarro: 'autocarro', Natante: 'natante', Aeromobile: 'aeromobile' }[sc] || 'veicolo')

// Data di nascita ricavata dal codice fiscale (nelle donne il giorno è aumentato di 40)
function nascitaDaCf(cf) {
  const mese = 'ABCDEHLMPRST'.indexOf(cf[8]) + 1
  const giorno = Number(cf.slice(9, 11)) % 40
  if (!mese || !giorno || giorno > 31) return ''
  const aa = Number(cf.slice(6, 8))
  const anno = aa + (2000 + aa > new Date().getFullYear() - 18 ? 1900 : 2000)
  return [String(giorno).padStart(2, '0'), String(mese).padStart(2, '0'), anno].join('/')
}

// Danni dalla scheda "Danni"; se è vuota, la prima frase della descrizione che ne parla
function danniNoti(art) {
  const pulisci = (t) => (t || '').replace(/\s+/g, ' ').trim()
  if (pulisci(art.danni)) return pulisci(art.danni)
  const frasi = pulisci(art.desc_estesa).split(/(?<=[.;])\s+(?=[A-ZÀ-Ú])/)
  const frase = frasi.find(f => /\b(rott[oaie]|lesionat|danneggiat|graffi|ammacca|mancant|ruggin|crepat|incidentat)/i.test(f)) || ''
  return frase.length <= 260 ? frase : ''
}

const indirizzoSede = (s) => s ? [[s.indirizzo, s.civico].filter(Boolean).join(' '), [s.cap, s.comune, s.provincia ? '(' + s.provincia + ')' : ''].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''

export async function scaricaVerbaleRitiro(procBase, art) {
  // Rilegge procedura e sedi dal database: i dati in memoria possono essere vecchi
  let proc = procBase, sede = null
  if (procBase.id) {
    const [p, s] = await Promise.all([
      supabase.from('procedure').select('*').eq('id', procBase.id).maybeSingle(),
      supabase.from('sedi').select('*').eq('proc_id', procBase.id).order('sort_order'),
    ])
    if (p.data) proc = normProc({ ...procBase, ...p.data })
    const sedi = s.data || []
    sede = sedi.find(x => /residenza/i.test(x.tipo || '')) || sedi.find(x => /legale/i.test(x.tipo || '')) || null
  }
  const g = terminiProc(proc)
  const ruolo = g.qualita(fmtTipo(proc.tipo)).toLowerCase()
  const cf = (proc.cf || '').trim().toUpperCase()
  const personaFisica = /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(cf)
  const nomeV = vNome(art.sottocategoria)
  const isNat = art.sottocategoria === 'Natante'
  const marcaMod = [art.marca, art.modello].filter(Boolean).join(' ')
  const logo = localStorage.getItem('ip_logo')

  const children = [
    P(T('VERBALE DI RITIRO E CONSEGNA ' + (VEICOLO[art.sottocategoria] || 'VEICOLO'), { bold: true, size: 26 }), { align: AlignmentType.CENTER, after: 240 }),
    riga([['Tribunale di', proc.tribunale, 0.55], ['Procedura n.', [proc.num, proc.anno].filter(Boolean).join('/'), 1]]),
    P(T(fmtTipo(proc.tipo) + (proc.nome ? ' \u201c' + proc.nome + '\u201d' : ''), { italics: true }), { after: 120 }),
    riga([['Il giorno', '', 0.32], ['alle ore', '', 0.5], ['in', '', 1]]),
    P([T('Chi ritira: ', { bold: true }), T('Luigi Impieri, Amministratore Unico di Procedure Gestite e Servizi S.r.l. (Pro.Ges.S.), Via Giuseppe Parini 29, Lecco, C.F./P.IVA 03546380134, PEC progess@arubapec.it, in qualità di:')], { before: 60 }),
    riga([[box + 'custode     ' + box + 'incaricato dal ' + ruolo + '     ' + box + 'altro', '', 1]]),
    P(T('Chi consegna (' + (personaFisica ? 'debitore o suo delegato' : 'legale rappresentante del debitore o suo delegato') + '):', { bold: true }), { before: 60 }),
    riga([['Nome e cognome', personaFisica ? proc.nome : '', 1]]),
    ...(!personaFisica && proc.nome ? [riga([['per conto di', proc.nome + (cf ? ' (C.F. ' + cf + ')' : ''), 1]])] : []),
    riga([['Nato/a a', '', 0.7], ['il', personaFisica ? nascitaDaCf(cf) : '', 1]]),
    riga([['Codice fiscale', personaFisica ? cf : '', 0.62], ['Tel.', '', 1]]),
    riga([['Residente in', personaFisica ? indirizzoSede(sede) : '', 1]]),
    riga([['Documento (tipo e numero)', '', 1]]),
    P(T(nomeV.charAt(0).toUpperCase() + nomeV.slice(1) + ':', { bold: true }), { before: 60 }),
    riga([['Marca e modello', marcaMod, 0.62], [isNat ? 'Matricola' : 'Targa', art.targa, 1]]),
    riga([[isNat ? 'Scafo n.' : 'Telaio', art.telaio, 0.72], [isNat ? 'Ore moto' : 'Km', art.km, 1]]),
    riga([['Danni o mancanze visibili', danniNoti(art), 1]]),
    riga([['', '', 1]]),
    P(T('Consegnati insieme al mezzo:', { bold: true }), { before: 60 }),
    P(T(box + 'chiavi n. ........     ' + box + (isNat ? 'licenza di navigazione' : 'carta di circolazione / documento unico') + '     ' + box + 'certificato di proprietà')),
    riga([[box + 'altro', '', 1]]),
    riga([['Non consegnati, e motivo:', '', 1]], { bold: true }),
    P(T('Chi consegna affida oggi il ' + nomeV + ' a Luigi Impieri, che lo ritira per conto della procedura nello stato in cui si trova. Chi consegna dichiara di aver tolto i propri effetti personali e che i dati sopra riportati sono esatti. Il ritiro non trasferisce la proprietà del mezzo.'), { align: AlignmentType.JUSTIFIED, before: 60 }),
    riga([['Osservazioni:', '', 1]], { bold: true }),
    riga([['', '', 1]]),
    P(T('Letto e sottoscritto in due originali, uno per parte.'), { before: 60, after: 240 }),
    riga([['Firma di chi consegna', '', 1]], { bold: true }),
    new Paragraph({ children: [], spacing: { after: 200 } }),
    riga([['Firma di chi ritira (Luigi Impieri, Pro.Ges.S. S.r.l.)', '', 1]], { bold: true }),
  ]

  const doc = new Document({
    sections: [{
      properties: { page: { size: { width: W, height: 16838 }, margin: { top: 1700, bottom: 1100, left: M, right: M } } },
      headers: { default: new Header({ children: [new Paragraph({ children: logo ? [new ImageRun({ data: logo.split(',')[1], transformation: { width: 150, height: 50 }, type: 'png' })] : [] })] }) },
      footers: { default: new Footer({ children: [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [T('Procedure Gestite e Servizi Srl', { bold: true, size: 16 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [T('Via Giuseppe Parini, 29 – LECCO (LC) – P.I 03546380134 – R.E.A. LC-319816', { size: 16 })] }),
      ] }) },
      children,
    }],
  })
  const blob = await Packer.toBlob(doc)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'Verbale ritiro ' + [art.marca, art.modello, art.targa].filter(Boolean).join(' ').replace(/[^\w .-]+/g, '') + '.docx'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
