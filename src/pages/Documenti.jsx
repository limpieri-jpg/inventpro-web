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
  // ── Documenti costruiti sui dati di inventario, lotti e avvisi ───────
  { id: 'verbale_inv', label: 'Verbale di inventario', art: 'Art. 195 CCII', icon: '🧾', verbale: true, tabella: 'beni', dettaglio: true, sezioni: [
    { id: 'apertura',   label: 'Apertura delle operazioni', hint: 'Data, ora e luogo delle operazioni, persone presenti (debitore o legale rappresentante, stimatore, testimoni) e loro qualità. Scrivi prima nella casella i dati che l\'app non conosce.' },
    { id: 'operazioni', label: 'Operazioni svolte', hint: 'Accesso ai locali, ricognizione e descrizione dei beni, rilievi fotografici, criteri di stima adottati e stato di conservazione generale.' },
    { id: 'beni',       label: 'Riepilogo dei beni inventariati', hint: 'Quadro dei beni per categoria con numero di voci e valori di stima; l\'elenco analitico è allegato in tabella al verbale.' },
    { id: 'custodia',   label: 'Custodia e dichiarazioni', hint: 'Custodia dei beni, eventuali beni di terzi o non rinvenuti, dichiarazioni dei presenti; chiusura delle operazioni con data e ora.' },
  ]},
  { id: 'istanza_vendita', label: 'Istanza di autorizzazione alla vendita', art: 'Artt. 213 e 216 CCII', icon: '⚖️', deposita: 'espone e chiede quanto segue.', tabella: 'lotti', sezioni: [
    { id: 'premessa',  label: 'Premessa', hint: 'Apertura della procedura, inventario redatto, approvazione del programma di liquidazione e conformità della vendita al programma.' },
    { id: 'lotti',     label: 'Beni e lotti posti in vendita', hint: 'Lotti formati con i beni compresi, valori di stima e prezzi base (elenco allegato in tabella).' },
    { id: 'modalita',  label: 'Modalità della vendita', hint: 'Procedura competitiva telematica tramite soggetto specializzato (art. 216 CCII), modalità di gara, date, pubblicità sul Portale delle Vendite Pubbliche e sui siti, cauzione, rilanci, termine per il saldo e diritti d\'asta, usando i dati dell\'ultimo avviso.' },
    { id: 'conclusioni', label: 'Conclusioni e richiesta', hint: 'Tanto premesso, chiede di essere autorizzato a procedere alla vendita dei lotti alle condizioni indicate, con elenco delle richieste.' },
  ]},
  { id: 'esito_vendita', label: 'Informativa sull\'esito della vendita', art: 'Art. 216 CCII', icon: '🔨', deposita: 'informa la S.V. Ill.ma di quanto segue.', tabella: 'lotti', sezioni: [
    { id: 'premessa',  label: 'Premessa', hint: 'Autorizzazione ricevuta, avviso di vendita pubblicato, pubblicità eseguita e soggetto specializzato.' },
    { id: 'esperimento', label: 'Esperimento di vendita', hint: 'Numero dell\'esperimento, modalità, data e ora della gara, offerte pervenute e partecipanti. ' + 'Scrivi prima nella casella i dati che l\'app non conosce (offerte, partecipanti).' },
    { id: 'esiti',     label: 'Esiti per lotto', hint: 'Per ogni lotto: aggiudicato (aggiudicatario e prezzo) o deserto. Scrivi prima nella casella gli esiti dal report di gara, poi premi Genera.' },
    { id: 'seguito',   label: 'Adempimenti successivi', hint: 'Saldo prezzo e termini, incasso delle cauzioni, restituzione ai non aggiudicatari, consegna dei beni e nuovi esperimenti per i lotti invenduti, con eventuale ribasso.' },
  ]},
  { id: 'supplemento_prog', label: 'Supplemento al programma di liquidazione', art: 'Art. 213 CCII', icon: '📝', deposita: 'deposita il presente supplemento al programma di liquidazione.', tabella: 'lotti', sezioni: [
    { id: 'premessa',  label: 'Premessa', hint: 'Programma di liquidazione approvato e attività di liquidazione svolte fino ad oggi.' },
    { id: 'variazioni', label: 'Fatti sopravvenuti e variazioni', hint: 'Motivi del supplemento (esperimenti deserti, nuovi beni, offerte, mutate condizioni di mercato) e modifiche a lotti, prezzi o modalità di vendita. Scrivi prima nella casella le variazioni da proporre.' },
    { id: 'tempi',     label: 'Nuovo cronoprogramma', hint: 'Tempi aggiornati dei prossimi esperimenti e termine previsto della liquidazione, nel rispetto dei termini dell\'art. 213 CCII.' },
  ]},
  { id: 'rinuncia_beni', label: 'Istanza di rinuncia a liquidare beni', art: 'Art. 213, c. 2, CCII', icon: '🚫', deposita: 'espone e chiede quanto segue.', tabella: 'lotti', sezioni: [
    { id: 'premessa',  label: 'Premessa', hint: 'Programma di liquidazione e tentativi di vendita esperiti (numero di esperimenti per lotto, ribassi applicati).' },
    { id: 'beni',      label: 'Beni rimasti invenduti', hint: 'Lotti e beni invenduti con valore di stima e ultimo prezzo base. Indica nella casella quali lotti sono rimasti invenduti, se l\'app non lo sa.' },
    { id: 'convenienza', label: 'Non convenienza della liquidazione', hint: 'Valutazione di manifesta non convenienza: costi di custodia, trasporto e vendita superiori al realizzo atteso, assenza di interesse del mercato.' },
    { id: 'conclusioni', label: 'Conclusioni e richiesta', hint: 'Tanto premesso, chiede l\'autorizzazione a non acquisire all\'attivo o rinunciare a liquidare i beni indicati, con le conseguenze per la loro destinazione.' },
  ]},
  { id: 'verbale_consegna', label: 'Verbale di consegna beni all\'aggiudicatario', art: '', icon: '📦', verbale: true, firmaAltra: 'L\'aggiudicatario', tabella: 'lotti', sezioni: [
    { id: 'apertura',  label: 'Apertura e intervenuti', hint: 'Data, ora e luogo della consegna; aggiudicatario (o suo delegato) e documento di identità; lotto aggiudicato e prezzo. Scrivi prima nella casella i dati dell\'aggiudicatario.' },
    { id: 'pagamenti', label: 'Pagamenti eseguiti', hint: 'Avvenuto pagamento del saldo prezzo, dei diritti d\'asta e degli oneri, con riferimento ai bonifici.' },
    { id: 'consegna',  label: 'Beni consegnati e stato', hint: 'Beni del lotto consegnati, nello stato di fatto in cui si trovano, visti e piaciuti, senza garanzia per vizi (vendita forzata).' },
    { id: 'ritiro',    label: 'Ritiro, sgombero e dichiarazioni', hint: 'Modalità e termine di ritiro e sgombero a cura e spese dell\'aggiudicatario, sicurezza e smaltimenti, dichiarazioni finali delle parti.' },
  ]},
]
// Per la liquidazione controllata solo i riferimenti di cui siamo certi; gli altri si omettono
const artDi = (tipo, proc) => {
  if (!/controllata/i.test(proc?.tipo || '')) return tipo.art
  return tipo.id === 'programma_liq' ? 'Art. 272 CCII' : ['supplemento_prog', 'rinuncia_beni'].includes(tipo.id) ? 'Art. 272 CCII (rinvio all\'art. 213)' : ['relazione', 'rapporto'].includes(tipo.id) ? tipo.art : ''
}

const eur = (n) => { const p = Number(n || 0).toFixed(2).split('.'); return '€ ' + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + p[1] }

// Riepilogo dell'inventario e dei lotti, passato all'AI perché non inventi i beni
const numEu = (v) => { const t = String(v ?? '').trim(); if (!t) return 0; return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) || 0 }
const fmtD = (d) => d ? new Date(d).toLocaleDateString('it-IT') : ''
const MOD = { asincrona_pvp: 'asincrona telematica (PVP)', asincrona_amag: 'asincrona telematica', sincrona_pvp: 'sincrona telematica (PVP)', sincrona_amag: 'sincrona telematica', mista: 'sincrona mista' }

// Dati grezzi della procedura: beni, lotti e avvisi di vendita
async function caricaDati(procId) {
  const [{ data: arts }, { data: lotti }, { data: avvisi }] = await Promise.all([
    supabase.from('v_articoli_con_foto').select('*').eq('proc_id', procId),
    supabase.from('lotti').select('*, lotti_articoli(articolo_id)').eq('proc_id', procId).order('numero'),
    supabase.from('avvisi').select('*').eq('proc_id', procId).order('data_asta'),
  ])
  return { a: arts || [], lotti: lotti || [], avvisi: avvisi || [] }
}

async function datiProcedura(procId, tipo = {}) {
  const { a, lotti, avvisi } = await caricaDati(procId)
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
    (lotti || []).length ? 'Lotti di vendita formati:\n' + lotti.map(l => {
      const nEsp = avvisi.filter(v => (v.lotti_ids || []).includes(l.id)).length
      return `- Lotto ${l.numero || ''} ${l.nome || ''}: ${(l.lotti_articoli || []).length} ${(l.lotti_articoli || []).length === 1 ? 'bene' : 'beni'}, prezzo base ${l.prezzo_base ? eur(numEu(l.prezzo_base)) : 'da definire'}${l.offerta_minima ? ', offerta minima ' + eur(numEu(l.offerta_minima)) : ''}${nEsp ? ', posto in vendita in ' + nEsp + (nEsp === 1 ? ' avviso' : ' avvisi') : ''}`
    }).join('\n') : 'Lotti di vendita: non ancora formati.',
    avvisi.length ? 'Avvisi di vendita predisposti nell\'app (dove l\'esito manca, NON è stato registrato: non dedurlo):\n' + avvisi.map(v => {
      let lm = []; try { lm = JSON.parse(v.lotti_manual || '[]') || [] } catch {}
      const lottiAv = (v.lotti_ids || []).length ? lotti.filter(l => v.lotti_ids.includes(l.id)).map(l => 'Lotto ' + (l.numero || '') + ' ' + (l.nome || '')).join(', ') : lm.map(l => l.desc || l.nome || '').filter(Boolean).join(', ')
      const es = v.pubblicazione?.esiti || {}, esTxt = Object.entries(es).map(([id, x]) => { const l = lotti.find(y => y.id === id); return (l ? 'Lotto ' + (l.numero || '') : 'lotto') + ': ' + (x.esito === 'aggiudicata' ? 'aggiudicato a ' + eur(x.importo) : 'deserto') }).join(', ')
      return `- ${esTxt ? '[ESITO: ' + esTxt + '] ' : ''}${v.n_esperimento ? v.n_esperimento + '° esperimento' : 'Esperimento'}, vendita ${MOD[v.modalita] || v.modalita || ''}${v.data_asta ? ', gara il ' + fmtD(v.data_asta) + (v.ora_asta ? ' ore ' + String(v.ora_asta).slice(0, 5) : '') : ''}${lm[0]?._termineOfferte ? ', termine offerte ' + fmtD(lm[0]._termineOfferte) : ''}${v.prezzo_base ? ', prezzo base ' + eur(numEu(v.prezzo_base)) : ''}${v.cauz_default ? ', cauzione ' + v.cauz_default + '%' : ''}${v.diritti_default ? ', diritti d\'asta ' + v.diritti_default + '%' : ''}${v.termine_saldo ? ', saldo entro ' + v.termine_saldo + ' giorni' : ''}${lottiAv ? ' — lotti: ' + lottiAv : ''} (stato: ${v.status || 'bozza'})`
    }).join('\n') : 'Avvisi di vendita: nessuno predisposto nell\'app.',
    tipo.dettaglio ? 'Elenco analitico dei beni:\n' + a.slice(0, 80).map((x, i) => `${i + 1}. ${[x.desc_breve, x.marca, x.modello, x.matricola && 'matr. ' + x.matricola, x.targa && 'targa ' + x.targa].filter(Boolean).join(' ')} — q.tà ${x.qta || 1}${x.stato_conservazione ? ', stato ' + x.stato_conservazione : ''}, stima ${eur(Number(x.val_giud || 0) * Number(x.qta || 1))}`).join('\n') + (a.length > 80 ? `\n(altre ${a.length - 80} voci nell\'elenco allegato)` : '') : '',
  ].filter(Boolean).join('\n')
}

// ── Esportazione Word ────────────────────────────────────────────────
const W = 11906, M = 1134, CW = W - M * 2
async function scaricaWord(tipo, proc, sezioni, dataDoc) {
  const g = terminiProc(proc)
  const ruolo = g.qualita(fmtTipo(proc.tipo))
  const art = artDi(tipo, proc)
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
  // Tabella allegata: elenco beni o lotti, dai dati dell'app
  const allegato = []
  if (tipo.tabella) {
    const { a, lotti } = await caricaDati(proc.id)
    const riga = (vals, ws, sh, bold) => new TableRow({ tableHeader: !!bold, children: vals.map((v, i) => new TableCell({ width: { size: ws[i], type: WidthType.DXA }, borders: { top: BT, bottom: BT, left: BT, right: BT },
      shading: sh ? { fill: sh, type: ShadingType.CLEAR } : undefined, margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: [new Paragraph({ alignment: i === vals.length - 1 && i > 0 ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [T(v, { size: 18, bold: !!bold, color: sh === '244061' ? 'FFFFFF' : undefined })] })] })) })
    if (tipo.tabella === 'beni' && a.length) {
      const ws = [CW * 0.07, CW * 0.63, CW * 0.1, CW * 0.2]
      const tot = a.reduce((s, x) => s + Number(x.val_giud || 0) * Number(x.qta || 1), 0)
      allegato.push(H('ELENCO ANALITICO DEI BENI INVENTARIATI'), new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: ws, rows: [
        riga(['N.', 'Descrizione', 'Q.tà', 'Valore di stima'], ws, '244061', true),
        ...a.map((x, i) => riga([String(i + 1), [x.desc_breve, x.marca, x.modello, x.matricola && 'matr. ' + x.matricola, x.targa && 'targa ' + x.targa].filter(Boolean).join(' '), String(x.qta || 1), eur(Number(x.val_giud || 0) * Number(x.qta || 1))], ws, i % 2 ? 'F5F7FA' : null)),
        riga(['', 'TOTALE', '', eur(tot)], ws, 'EEF2F7', true),
      ] }))
    }
    if (tipo.tabella === 'lotti' && lotti.length) {
      const ws = [CW * 0.12, CW * 0.58, CW * 0.1, CW * 0.2]
      allegato.push(H('PROSPETTO DEI LOTTI'), new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: ws, rows: [
        riga(['Lotto', 'Descrizione', 'N. beni', 'Prezzo base'], ws, '244061', true),
        ...lotti.map((l, i) => riga([String(l.numero || i + 1), [l.nome, l.descrizione].filter(Boolean).join(' — '), String((l.lotti_articoli || []).length), l.prezzo_base ? eur(numEu(l.prezzo_base)) : '—'], ws, i % 2 ? 'F5F7FA' : null)),
      ] }))
    }
  }
  // Intestazioni bianche su fondo scuro nelle tabelle allegate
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
        ...(art ? [C(T('(' + art.replace('Art.', 'art.').replace('Artt.', 'artt.') + ')', { italics: true }))] : []),
        new Paragraph({ children: [] }),
        ...(tipo.verbale ? [] : [
          P([T('Ill.mo Sig. Giudice Delegato' + (proc.giudice ? ' ' + proc.giudice : '') + ',')]),
          P(T(g.apertura + ' ' + (proc.curatore || '__________') + ', ' + g.nominato + ' ' + ruolo + ' della procedura in epigrafe, ' + (tipo.deposita || ('deposita ' + ({ relazione: 'la presente relazione particolareggiata', rapporto: 'il presente rapporto riepilogativo' }[tipo.id] || 'il presente programma di liquidazione') + '.')))),
        ]),
        tbl,
        ...compilate.flatMap((z, i) => [H((i + 1) + '. ' + z.label.toUpperCase()), ...testo(sezioni[z.id])]),
        ...allegato,
        new Paragraph({ children: [] }),
        P(T((tipo.verbale ? 'Letto, confermato e sottoscritto. ' : '') + (proc.tribunale || 'Lecco') + ', ' + (dataDoc ? new Date(dataDoc).toLocaleDateString('it-IT') : '')), { keepNext: true }),
        ...(tipo.verbale
          ? [new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: [CW / 2, CW / 2], borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } },
              rows: [new TableRow({ cantSplit: true, children: [[g.ilLa + ' ' + ruolo, proc.curatore || ''], [tipo.firmaAltra || 'Gli intervenuti', '']].map(([a1, a2]) => new TableCell({ width: { size: CW / 2, type: WidthType.DXA },
                borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
                children: [C(T(a1, { bold: true })), C(T(a2)), C(T('')), C(T('______________________________'))] })) })] })]
          : [T(g.ilLa + ' ' + ruolo, { bold: true }), T(proc.curatore || ''), T(''), T('______________________________')]
            .map((r, i, a) => new Paragraph({ children: [r], indent: { left: Math.floor(CW / 2) }, keepNext: i < a.length - 1 }))),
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
      const dati = await datiProcedura(procId, tipo)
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
DOCUMENTO: ${tipo.label}${artDi(tipo, proc) ? ' (' + (tipo.id === 'programma_liq' && /controllata/i.test(proc.tipo || '') ? 'art. 272 CCII, che rinvia all\'art. 213 in quanto compatibile' : artDi(tipo, proc)) + ')' : ''}${tipo.verbale ? ' — è un verbale: scrivi in forma di verbale, in terza persona e al presente' : ''}
SEZIONE DA REDIGERE: ${sez.label}
ISTRUZIONI SPECIFICHE: ${sez.hint}
${sezioni[sez.id] ? 'TESTO GIÀ SCRITTO NELLA SEZIONE (contiene dati reali da usare e conservare: migliora la forma e completa, senza contraddirli): ' + sezioni[sez.id].substring(0, 3000) : ''}`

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
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{sez.hint}</div>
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
                        {tipo?.label || doc.tipo}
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
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{t.label}</div>
                {t.art && <div style={{ fontSize: 11, color: 'var(--accent)' }}>{t.art}</div>}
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
