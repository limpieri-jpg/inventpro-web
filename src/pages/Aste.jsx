import { useCallback, useEffect, useRef, useState } from 'react'
import { terminiProc } from '../lib/genere'
import { supabase } from '../lib/supabase'
import AsteMagazine from '../components/AsteMagazine'
import EsitoAsta, { fineGara, riepilogoEsito } from '../components/EsitoAsta'
import { useStore } from '../store/useStore'
import { Topbar, Modal, Empty } from '../components/layout'
import { useStore as useStoreHook } from '../store/useStore'
import { Download, Plus } from 'lucide-react'
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
         AlignmentType, BorderStyle, WidthType, ShadingType, LevelFormat,
         ImageRun, Header, Footer } from 'docx'

// ─── Costanti ─────────────────────────────────────────────────────────────────
// Misure pagina in twips — margini dal modello reale
const MW   = 11906                      // larghezza A4
const ML   = 912                        // margine sx (1.61cm)
const MR   = 878                        // margine dx (1.55cm)
const CW   = MW - ML - MR              // area testo utile

// Font e dimensioni dal modello: Times New Roman, 11pt corpo
const FNT  = 'Times New Roman'
const SZ   = 22                         // 11pt = 22 half-points
const SZT  = 24                         // 12pt = 24 half-points (titoli AVVISO)

const TIPI_ASTA = [
  { id: 'asincrona_pvp',  label: 'Asincrona telematica \u2014 Portale Vendite Pubbliche (PVP)' },
  { id: 'sincrona_pvp',   label: 'Sincrona telematica \u2014 Portale Vendite Pubbliche (PVP)' },
  { id: 'sincrona_amag',  label: 'Sincrona telematica \u2014 AsteMagazine' },
  { id: 'asincrona_amag', label: 'Asincrona telematica \u2014 AsteMagazine' },
  { id: 'mista',          label: 'Sincrona mista (in presenza + telematica)' },
]

// ─── Helpers docx ─────────────────────────────────────────────────────────────
// Legge un importo scritto all'italiana (5.000,00) o come numero (5000.00)
const numIt = (n) => {
  const s = (n ?? '').toString().trim()
  if (!s) return NaN
  if (s.includes(',')) return parseFloat(s.replace(/\./g,'').replace(',','.'))
  return /^\d+\.\d{1,2}$/.test(s) ? parseFloat(s) : parseFloat(s.replace(/\./g,''))
}
const fmtEur = (n) => {
  const s = (n||'').toString().trim()
  if (!s) return '_______________'
  const parsed = numIt(s)
  if (isNaN(parsed)) return s
  const parts = parsed.toFixed(2).split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return 'Euro\u00a0' + parts[0] + ',' + parts[1]
}
// Formatta numero → stringa italiana "18.010,00" (per i campi input)
const toItStr = (n) => {
  if (n === null || n === undefined || isNaN(n)) return ''
  const parts = Number(n).toFixed(2).split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return parts[0] + ',' + parts[1]
}

const fmtD = (d) => {
  if (!d) return '_______________'
  if (d.includes('/')) return d        // già in formato gg/mm/aaaa
  const dt = new Date(d)
  if (isNaN(dt)) return d
  return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear()
}
const fmtDT = (d, h) => fmtD(d) + (h ? ' alle ore ' + h : '')

// Bordi
const BN  = { style:BorderStyle.NONE, size:0, color:'FFFFFF' }
const BNS = { top:BN, bottom:BN, left:BN, right:BN }
const BT  = { style:BorderStyle.SINGLE, size:4, color:'000000' }
const BTS = { top:BT, bottom:BT, left:BT, right:BT }
const J   = AlignmentType.JUSTIFIED
const C   = AlignmentType.CENTER
const L   = AlignmentType.LEFT

// Spacing fedele al modello: 1.15 righe intestazione, 1.5 corpo
const SP_HDR    = { line:276, lineRule:'auto', before:0,   after:0   }
const SP_AVVISO = { line:276, lineRule:'auto', before:120, after:120 }  // ~6pt come nel modello
const SP_BODY   = { line:360, lineRule:'auto', before:0,   after:80  }  // 1.5 corpo
const SP_SEC    = { line:276, lineRule:'auto', before:160, after:60  }  // titoli sezione
const SP_BR     = { line:276, lineRule:'auto', before:120, after:120 }

// TextRun helpers — Times New Roman
const T  = (text, o={}) => new TextRun({ text:String(text||''), font:FNT, size:SZ, ...o })
const B  = (text, s=SZ) => T(text, { bold:true, size:s })

// Paragraph helpers
const P   = (ch, o={}) => new Paragraph({ alignment:J, spacing:SP_BODY,   children:Array.isArray(ch)?ch:[ch], ...o })
const PC  = (ch, o={}) => new Paragraph({ alignment:C, spacing:SP_HDR,    children:Array.isArray(ch)?ch:[ch], ...o })
const PCA = (ch, o={}) => new Paragraph({ alignment:C, spacing:SP_AVVISO, children:Array.isArray(ch)?ch:[ch], ...o })
const PL  = (ch, o={}) => new Paragraph({ alignment:L, spacing:SP_BODY,   children:Array.isArray(ch)?ch:[ch], ...o })
const PS  = (ch, o={}) => new Paragraph({ alignment:L, keepNext:true, spacing:SP_SEC,    children:Array.isArray(ch)?ch:[ch], ...o })
const PSC = (ch, o={}) => new Paragraph({ alignment:C, keepNext:true, spacing:SP_SEC,    children:Array.isArray(ch)?ch:[ch], ...o })
const BR  = () => new Paragraph({ children:[], spacing:SP_BR })
const BLT = (ch) => new Paragraph({
  numbering:{ reference:'blt', level:0 },
  alignment:J,
  spacing:{ line:360, lineRule:'auto', before:0, after:60 },
  children:Array.isArray(ch)?ch:[ch]
})
const numConf = { config:[{ reference:'blt', levels:[{ level:0, format:LevelFormat.BULLET, text:'-',
  alignment:L, style:{ paragraph:{ indent:{ left:360, hanging:360 } } } }] }] }

const mkCell = (ch, w, opts={}) => new TableCell({
  borders: opts.nb ? BNS : BTS,
  width:{ size:w, type:WidthType.DXA },
  shading: opts.fill ? { fill:opts.fill, type:ShadingType.CLEAR } : undefined,
  margins:{ top:60, bottom:60, left:100, right:100 },
  columnSpan: opts.span,
  children:[new Paragraph({ children:Array.isArray(ch)?ch:[ch], alignment:opts.align||J,
    spacing:{ line:276, lineRule:'auto', before:0, after:0 } })]
})

// Header VUOTO — nessuna carta intestata negli avvisi di vendita
function mkHdr() {
  return new Header({ children:[ new Paragraph({ children:[] }) ] })
}

// Footer con dati Pro.Ges.S.
function mkFtr() {
  return new Footer({ children:[new Paragraph({
    alignment:C,
    border:{ top:{ style:BorderStyle.SINGLE, size:4, color:'000000', space:4 } },
    spacing:{ before:120 },
    children:[
      T('Pro.Ges.S. S.r.l. \u2013 Procedure Gestite e Servizi', { size:18 }),
      new TextRun({ text:'', break:1 }),
      T('Via Giuseppe Parini, 29 \u2013 23900 Lecco (LC)', { size:18 }),
      new TextRun({ text:'', break:1 }),
      T('Tel. 0341.593511 \u2013 procedure@progess-italia.it \u2013 progess@arubapec.it', { size:18 }),
    ]
  })]})
}


// ─── Generatore avviso ────────────────────────────────────────────────────────
async function genAvviso(proc, lotti, opts, logoB64) {
  const { tipoAsta, tipoBene, nEsperimento, dataAsta, oraAsta, dataTermine, oraTermine,
    durataRilancio, termineOfferte, oraOfferte,
    prezzoBase, offertaMinima, abbattimento, rilancioMin, cauzione, dirittiAsta,
    termSaldo, ibanProcedura, intestazioneProcedura,
    saldoGestoreCommiss, ibanCommissionario, bancaCommissionario, intestCommissionario,
    ibanCauzione: _ibanCau, bancaCauzione: _bancaCau, intestCauzione: _intCau,
    ibanDiritti: _ibanDir, bancaDiritti: _bancaDir, intestDiritti: _intDir,
    referente, noteFinali,
    offertaIrrevocabile, offertaIrrevData, offertaIrrevImporto, testoOfferta } = opts

  const nrg      = (proc.num||'') + (proc.anno?'/'+proc.anno:'')
  const g = terminiProc(proc)
  const ruolo    = g.qualita(proc.tipo)
  const isPVP    = tipoAsta.includes('pvp')
  const isAMag   = tipoAsta.includes('amag')
  const isMista  = tipoAsta === 'mista'
  const isAsin   = tipoAsta === 'asincrona_pvp' || tipoAsta === 'asincrona_amag'
  const isSin    = tipoAsta === 'sincrona_pvp' || tipoAsta === 'sincrona_amag'
  const cau      = cauzione || '10'
  const dir      = dirittiAsta || '2'
  const saldo    = termSaldo || '120'
  const minRil   = (!durataRilancio || String(durataRilancio) === '1') ? '1 (uno) minuto' : durataRilancio + ' minuti'
  // Credenziali: solo ai nuovi utenti, 30 minuti prima dell'inizio; chi ha già partecipato usa le proprie
  const CRED     = 'Almeno 30 minuti prima dell\u2019inizio della gara, l\u2019offerente che partecipa per la prima volta sulla piattaforma www.progess-italia.it ricever\u00e0 all\u2019indirizzo PEC indicato nell\u2019offerta le credenziali di accesso; l\u2019offerente gi\u00e0 registrato, per avere partecipato ad altre gare sulla medesima piattaforma, acceder\u00e0 con le credenziali gi\u00e0 in suo possesso.'
  // Termine offerte: nell'asincrona ha un'ora propria, distinta da inizio e fine gara
  const oraOff   = (isAsin ? oraOfferte : oraTermine) || '12:00'
  const nEsp     = nEsperimento ? nEsperimento + '\u00b0 ESPERIMENTO DI VENDITA' : ''

  // IBAN da settings (fallback ai valori hardcoded)
  const IBAN_CAU  = _ibanCau  || 'IT63 Y031 0422 9030 0000 0400 014'
  const IBAN_DIR  = _ibanDir  || 'IT63 J031 0422 9030 0000 0820 981'
  const BANCA_PGS = _bancaCau || 'Deutsche Bank \u2014 Filiale di Lecco, Agenzia di Castello'
  const BANCA_DIR = _bancaDir || BANCA_PGS
  const BEN_CAU   = (_intCau || '').trim() || 'Pro.Ges.S. S.r.l.'
  const BEN_DIR   = (_intDir || '').trim() || 'Pro.Ges.S. S.r.l.'
  const BEN_SALDO = (intestCommissionario || '').trim() || proc.commissionario || BEN_CAU

  // Causale: il lotto se è uno solo, altrimenti il numero lo indica l'offerente
  const nLotto = lotti.length === 1 ? (lotti[0].etichetta || lotti[0].nome || lotti[0].desc || 'UNICO') : 'n. ____'
  const causale = (tipo) => {
    const base = (proc.tipo||'') + ' n. ' + nrg + ' \u2014 Tribunale di ' + (proc.tribunale||'')
    const lbl  = /^lotto/i.test(nLotto) ? nLotto : 'Lotto ' + nLotto
    return tipo === 'cau' ? 'Cauzione ' + lbl + ' \u2014 ' + base
         : tipo === 'dir' ? 'Diritti d\u2019asta ' + lbl + ' \u2014 ' + base
         : 'Saldo ' + lbl + ' \u2014 ' + base
  }


  // ── Paragrafo AVVISA ──────────────────────────────────────────────────────
  let pAvvisa
  if (offertaIrrevocabile && (testoOfferta||'').trim()) {
    // Testo pre-asta + paragrafo con date vendita
    const testoDate = isAMag
      ? (isAsin
          ? 'La vendita, con modalit\u00e0 di vendita \u201casincrona telematica\u201d, nonch\u00e9 \u201casta a tempo\u201d, sar\u00e0 avviata dal giorno ' + fmtDT(dataAsta, oraAsta) + ' (avvio gara ore ' + (oraAsta||'12:00') + ') al giorno ' + fmtDT(dataTermine, oraTermine) + ' (termine gara ore ' + (oraTermine||'12:00') + ') e sar\u00e0 accessibile sul sito di gara del Soggetto Specializzato alla Vendita Procedure Gestite e Servizi S.r.l. \u2013 PRO.GES.S. www.astemagazine.com, oltre che sul sito www.progess-italia.it, per i seguenti lotti:'
          : 'La vendita, con modalit\u00e0 di vendita \u201csincrona telematica\u201d, si terr\u00e0 il giorno ' + fmtDT(dataAsta, oraAsta) + ' accessibile sul sito di gara del Soggetto Specializzato alla Vendita Procedure Gestite e Servizi S.r.l. \u2013 PRO.GES.S. www.astemagazine.com, oltre che sul sito www.progess-italia.it.')
      : (isAsin
          ? 'La vendita, con modalit\u00e0 di vendita \u201cASINCRONA TELEMATICA\u201d, si terr\u00e0 dal giorno ' + fmtDT(dataAsta, oraAsta) + ' al giorno ' + fmtDT(dataTermine, oraTermine) + ' tramite la piattaforma di gara \u201cProgess Italia\u201d autorizzata dal Ministero della Giustizia PDG n. 51 del 15/05/2019 \u2013 www.progess-italia.it.'
          : isMista
          ? 'La vendita, con modalit\u00e0 di vendita \u201cSINCRONA MISTA\u201d, si terr\u00e0 il giorno ' + fmtDT(dataAsta, oraAsta) + ' presso la sala d\u2019aste del Soggetto Specializzato alla Vendita \u201cPro.Ges.S. S.r.l.\u201d - Via Giuseppe Parini n.ro 29 - Lecco (Lc).'
          : 'La vendita, con modalit\u00e0 di vendita \u201cSINCRONA TELEMATICA\u201d, si terr\u00e0 il giorno ' + fmtDT(dataAsta, oraAsta) + ' tramite la piattaforma di gara \u201cProgess Italia\u201d autorizzata dal Ministero della Giustizia PDG n. 51 del 15/05/2019 \u2013 www.progess-italia.it.')
    pAvvisa = [P([T(' ' + testoOfferta.trim())]), BR(), P([T(testoDate)])]
  } else if (isAMag) {
    pAvvisa = P([
      T(isAsin && !isMista
        ? 'Del farsi luogo alla vendita dei beni di pertinenza della procedura in epigrafe, con modalit\u00e0 di vendita \u201casincrona telematica\u201d, nonch\u00e9 \u201casta a tempo\u201d, con apertura della gara dal giorno ' + fmtDT(dataAsta, oraAsta) + ' al giorno ' + fmtDT(dataTermine, oraTermine) + ', accessibile sul sito di gara del Soggetto Specializzato alla Vendita Procedure Gestite e Servizi S.r.l. \u2013 PRO.GES.S. \u2013 www.astemagazine.com, oltre che sul sito www.progess-italia.it, dei seguenti lotti:'
        : 'Del farsi luogo alla vendita dei beni di pertinenza della procedura in epigrafe, con modalit\u00e0 di vendita \u201csincrona telematica\u201d, per il giorno ' + fmtDT(dataAsta, oraAsta) + ' accessibile sul sito di gara del Soggetto Specializzato alla Vendita Procedure Gestite e Servizi S.r.l. \u2013 PRO.GES.S. \u2013 www.astemagazine.com, oltre che sul sito www.progess-italia.it.')
    ])
  } else {
    pAvvisa = P([
      T(isAsin && !isMista
        ? 'Del farsi luogo alla vendita dei beni di pertinenza della procedura in epigrafe, con modalit\u00e0 di vendita \u201cASINCRONA TELEMATICA\u201d, tramite la piattaforma di gara \u201cProgess Italia\u201d autorizzata dal Ministero della Giustizia PDG n. 51 del 15/05/2019 \u2013 www.progess-italia.it. La gara si terr\u00e0 dal giorno ' + fmtDT(dataAsta, oraAsta) + ' al giorno ' + fmtDT(dataTermine, oraTermine) + '.'
        : isMista
        ? `Del farsi luogo alla vendita dei beni${tipoBene==='immobile'?' immobili':' mobili'} di pertinenza della procedura in epigrafe, con modalit\u00e0 di vendita \u201cSINCRONA MISTA\u201d, come meglio oltre descritti, nei lotti e con i prezzi base di seguito indicati, nonch\u00e9 con le seguenti modalit\u00e0 e condizioni, per il giorno ` + fmtDT(dataAsta, oraAsta) + ` presso la sala d\u2019aste del Soggetto Specializzato alla Vendita \u201cPro.Ges.S. S.r.l.\u201d - Via Giuseppe Parini n.ro 29 - Lecco (Lc).`
        : 'Del farsi luogo alla vendita dei beni di pertinenza della procedura in epigrafe, con modalit\u00e0 di vendita \u201cSINCRONA TELEMATICA\u201d, per il giorno ' + fmtDT(dataAsta, oraAsta) + ' tramite la piattaforma di gara \u201cProgess Italia\u201d autorizzata dal Ministero della Giustizia PDG n. 51 del 15/05/2019 \u2013 www.progess-italia.it.')
    ])
  }

  // ── Sezione descrizione lotti con elenco articoli ────────────────────────
  const descrizioneLotto = (l, idx) => {
    const nomeBase  = l.nome || l.desc || ''
    const nomeLotto = l.etichetta && !/^lotto/i.test(nomeBase) ? l.etichetta + (nomeBase ? ' \u2014 ' + nomeBase : '') : (nomeBase || 'Lotto ' + (idx + 1))
    const baseVal   = l.base || prezzoBase
    // L'offerta minima globale è calcolata sulla somma dei lotti: con più lotti va ricalcolata su ciascuno
    const abb       = parseFloat(abbattimento) || 0
    const offMin    = l.offertaMinima
      || ((lotti.length === 1 || !l.base) && offertaMinima)
      || (abb > 0 && !isNaN(numIt(baseVal)) ? toItStr(numIt(baseVal) * (1 - abb/100)) : baseVal)
    const rilancio  = l.rilancio || rilancioMin
    const arts      = l.articoli || []

    // Riga descrizione articolo: "n. Marca Modello — desc_breve (matricola: X)"
    const rigaArticolo = (a) => {
      const parti = []
      if (a.qta && a.qta !== '1') parti.push(a.qta + (a.unita_misura ? ' ' + a.unita_misura : '') + ' x')
      if (a.marca)     parti.push(a.marca)
      if (a.modello)   parti.push(a.modello)
      if (a.desc_breve && a.desc_breve !== a.modello) parti.push('— ' + a.desc_breve)
      if (a.matricola) parti.push('(matr. ' + a.matricola + ')')
      if (a.anno)      parti.push('(' + a.anno + ')')
      return parti.join(' ') || a.desc_breve || '—'
    }

    // ── Descrizione lotto: immobile vs mobile ──────────────────────────────
    // Immobile: descrizione estesa (testo libero o da AI) + dati catastali
    // Mobile: elenco articoli con qta e desc_breve, nessun prezzo
    const isImmobile = (l.tipoBene || tipoBene) === 'immobile' ||
      (l.nome||'').toLowerCase().includes('immobil') ||
      (l.nome||'').toLowerCase().includes('villa') ||
      (l.nome||'').toLowerCase().includes('appart') ||
      (l.nome||'').toLowerCase().includes('terren') ||
      (l.nome||'').toLowerCase().includes('fabbric') ||
      arts.some(a => (a.tipologia_siecic||'').includes('IMMOBILE'))

    // Dati catastali dell'immobile (da primo articolo o dal lotto)
    const primoImmobile = arts.find(a => (a.tipologia_siecic||'').includes('IMMOBILE')) || {}
    const rigaCatastale = [
      primoImmobile.comune_catastale && ('Comune: ' + primoImmobile.comune_catastale),
      primoImmobile.foglio           && ('Foglio ' + primoImmobile.foglio),
      primoImmobile.mappale          && ('Mappale ' + primoImmobile.mappale),
      primoImmobile.subalterno       && ('Sub. ' + primoImmobile.subalterno),
      primoImmobile.categoria_catastale && ('Cat. ' + primoImmobile.categoria_catastale),
      primoImmobile.rendita          && ('Rendita € ' + primoImmobile.rendita),
      primoImmobile.superficie       && ('Sup. ' + primoImmobile.superficie + ' mq'),
    ].filter(Boolean).join(' — ')

    return [
      BR(),
      PSC([B(nomeLotto.toUpperCase())]),
      // Descrizione testuale sempre presente
      ...(l.descrizione && l.descrizione !== nomeBase
        ? [P([T(l.descrizione)])]
        : []),
      // Immobile: dati catastali sintetici
      ...(isImmobile && rigaCatastale ? [
        P([B('Dati catastali: '), T(rigaCatastale)])
      ] : []),
      // Mobile: elenco articoli con qta + desc_breve (no prezzi)
      ...(!isImmobile && arts.length > 0 ? [
        BR(),
        PL([B('Composizione del lotto:')]),
        ...arts.map((a, i) => {
          const qta = (a.qta && a.qta != 1) ? String(a.qta) + (a.unita_misura ? ' ' + a.unita_misura : '') + ' x ' : ''
          const marca = [a.marca, a.modello].filter(Boolean).join(' ')
          const desc = [marca, a.desc_breve].filter(Boolean).filter((v,i,arr) => arr.indexOf(v)===i).join(' — ')
          return PL([B(String(i + 1) + '. '), T(qta + (desc || '—'))])
        }),
      ] : []),
      BR(),
      // Valori economici: bold, allineati a sinistra come nel modello
      PL([B('PREZZO BASE: '), T(fmtEur(baseVal) + (tipoBene === 'immobile' ? ' oltre IVA se dovuta / oneri di legge' : ' OLTRE IVA SE DOVUTA E ONERI DI LEGGE'))]),
      PL([B('OFFERTA MINIMA AMMISSIBILE: '), T(fmtEur(offMin) + (tipoBene === 'immobile' ? ' oltre IVA se dovuta / oneri di legge' : ' OLTRE IVA SE DOVUTA E ONERI DI LEGGE'))]),
      PL([B('RILANCI MINIMI in caso di GARA: '), T(fmtEur(rilancio))]),
      PL([B('DEPOSITO CAUZIONALE: '), T(cau + '% del prezzo offerto')]),
      PL([B('DIRITTI D’ASTA: '), T(dir + '% oltre IVA al 22%, da calcolarsi sul prezzo di aggiudicazione')]),
    ]
  }

  const sezioneDescrizioneLotti = [
    BR(),
    PSC([B('DESCRIZIONE DEI BENI POSTI IN VENDITA E PREZZI')]),
    BR(),
    ...lotti.flatMap((l, i) => descrizioneLotto(l, i)),
    BR(),
  ]

  // ── Sezione: Modalità offerte ─────────────────────────────────────────────
  let sezioneOfferte
  if (isAMag) {
    sezioneOfferte = [
      BR(),
      PSC([B('MODALIT\u00c0 DI PRESENTAZIONE DELLE OFFERTE E VERSAMENTO DELLA CAUZIONE')]),
      P(T('Gli interessati potranno presentare le offerte secondo le seguenti modalit\u00e0:')),
      BR(),
      P(T('Saranno considerate ammissibili esclusivamente le offerte TELEMATICHE che rispettano i requisiti riportati sul presente avviso di vendita, fermo che in caso di mere irregolarit\u00e0 formali, l\u2019offerente potr\u00e0 essere invitato a regolarizzare l\u2019offerta.')),
      BR(),
      BLT(T('Gli interessati a partecipare dovranno procedere alla registrazione gratuita sul sito www.astemagazine.com, accettando espressamente le condizioni generali nonch\u00e9 le condizioni ed i termini prescritti nel presente avviso di vendita.')),
      BLT(T('Al momento della registrazione verr\u00e0 richiesto di inserire un indirizzo e-mail valido ed una password; tali dati costituiranno le credenziali per poter accedere alla piattaforma Aste Magazine.')),
      BLT(T('Se il partecipante alla gara \u00e8 una societ\u00e0 o persona giuridica, dovr\u00e0 registrarsi indicando i dati societari e allegando la visura camerale di data non anteriore a tre mesi, copia del documento d\u2019identit\u00e0 e del codice fiscale del legale rappresentante, copia del documento da cui risultino i poteri.')),
      BLT(T('Se il partecipante alla gara \u00e8 coniugato in regime di comunione legale dei beni, dovr\u00e0 allegare copia del documento di identit\u00e0 e copia del codice fiscale del coniuge (salvo la facolt\u00e0 del deposito successivo all\u2019esito dell\u2019aggiudicazione e del versamento del prezzo).')),
      BLT(T('Il partecipante all\u2019asta, regolarmente registrato e che intende agire in rappresentanza di terzi, dovr\u00e0 essere obbligatoriamente dotato di procura riportante i riferimenti dei soggetti nonch\u00e9 del lotto in vendita per il quale intende procedere. Dovr\u00e0 trasmettere suddetta procura a mezzo PEC all\u2019indirizzo PEC della procedura e in c.c. a progess@arubapec.it specificando ID ASTA, RG numero, anno e Tribunale di riferimento.')),
      BLT(T('Non saranno accettate partecipazioni con deleghe generiche \u201cper persona da nominare\u201d.')),
      BR(),
      PSC([B('DEPOSITO CAUZIONALE')]),
      P([T('Il deposito cauzionale nella misura pari al '), B(cau + '%'), T(' del prezzo offerto, necessario per l\u2019iscrizione alla gara, dovr\u00e0 essere versato sul conto corrente del soggetto specializzato alla vendita:')]),
      BR(),
      P(B(BEN_CAU)),
      P([B('c/o ' + BANCA_PGS)]),
      P([B('IBAN:\u00a0 ' + IBAN_CAU)]),
      P([B('Causale: \u201c'), T(causale('cau')), B('\u201d')]),
      BR(),
      P([T('La presentazione delle offerte e l\u2019accredito della relativa cauzione dovranno pervenire entro il giorno '), B(fmtD(termineOfferte||(isAsin ? '' : dataAsta))), T(' alle ore '), B(oraOff), T('.')]),
    ]
  } else if (isMista) {
    sezioneOfferte = [
      BR(),
      PSC([B('CONDIZIONI DELLA VENDITA')]),
      P(T('La vendita avr\u00e0 luogo avvalendosi del Gestore della Vendita Telematica \u2013 Pro.Ges.S. S.r.l. \u2013 Procedure Gestite e Servizi, con sede in Lecco (Lc) Via Giuseppe Parini, 29.')),
      P(T("La vendita avverr\u00e0 nello stato di fatto e di diritto in cui i beni si trovano. L\u2019offerente viene messo a conoscenza che: la procedura \u00e8 esonerata da ogni responsabilit\u00e0 connessa con lo stato dei beni; la vendita non \u00e8 soggetta alle norme concernenti la garanzia per vizi; l\u2019esistenza di eventuali vizi o difformit\u00e0 non potr\u00e0 dare luogo ad alcun risarcimento, indennit\u00e0 o riduzione del prezzo.")),
      BR(),
      PSC([B('MODALIT\u00c0 DI PRESENTAZIONE DELLE OFFERTE E VERSAMENTO DELLA CAUZIONE')]),
      P(T('Saranno considerate ammissibili esclusivamente le offerte depositate in modalit\u00e0 cartacea o telematica e che rispettano i requisiti riportati sul presente avviso di vendita.')),
      BR(),
      PSC([B('OFFERTA CARTACEA:')]),
      P([T("L'offerta dovr\u00e0 essere presentata presso la sede del Soggetto Specializzato alla Vendita \u201cPro.Ges.S. S.r.l.\u201d \u2013 Lecco (Lc) Via Giuseppe Parini n. 29, nei giorni feriali, escluso il sabato, dalle ore 9:00 alle ore 13:00 e dalle ore 14:30 alle ore 18:30, entro e non oltre le ore "), B(oraTermine||'12:00'), T(" del giorno "), B(fmtD(termineOfferte||dataAsta)), T(", in busta chiusa sigillata, distintamente per ciascun Lotto, e controfirmata sul lembo di chiusura.")]),
      P(T("L'offerta dovr\u00e0 essere redatta in bollo da euro 16,00 e dovr\u00e0 contenere: le generalit\u00e0 complete dell'offerente (o i dati societari e del legale rappresentante se persona giuridica); copia del documento d'identit\u00e0 in corso di validit\u00e0; il certificato di matrimonio se coniugato; la dichiarazione di accettazione del presente avviso; l'assegno circolare intestato alla procedura a titolo di cauzione. Non sono ammesse offerte per persona da nominare.")),
      BR(),
      PSC([B('OFFERTA TELEMATICA:')]),
      BLT(T("dovr\u00e0 essere formulata esclusivamente tramite il modulo web \u201cOfferta Telematica\u201d del Ministero della Giustizia, accessibile dal portale www.progess-italia.it o dal portale ministeriale http://venditepubbliche.giustizia.it;")),
      BLT(T("dovr\u00e0 essere inviata con le modalit\u00e0 previste dall'art. 12 del DM 32/2015;")),
      BLT([T("dovr\u00e0 essere trasmessa all'indirizzo PEC del Ministero della Giustizia "), B('offertapvp.dgsia@giustiziacert.it'), T('.')]),
      BR(),
      P([T('La cauzione, nella misura del '), B(cau + '%'), T(' del prezzo offerto, dovr\u00e0 risultare accreditata almeno entro le ore '), B(oraTermine||'12:00'), T(' del giorno '), B(fmtD(termineOfferte||dataAsta)), T(' sul conto corrente:')]),
      BR(),
      P(B('Beneficiario: ' + BEN_CAU)),
      P([B('Banca: ' + BANCA_PGS)]),
      P([B('IBAN: ' + IBAN_CAU)]),
      P([B('Causale: \u201c'), T(causale('cau')), B('\u201d')]),
      BR(),
      P([T('Tutorial per la compilazione PVP: '), T('https://www.progess-italia.it/video-tutorial')]),
      BR(),
      PSC([B('SVOLGIMENTO DELLA PROCEDURA COMPETITIVA')]),
      P([T('La procedura si svolger\u00e0 con modalit\u00e0 SINCRONA MISTA. Il giorno '), B(fmtDT(dataAsta, oraAsta)), T(' si proceder\u00e0 all\u2019apertura delle buste presso la sala d\u2019aste di Pro.Ges.S. S.r.l. \u2013 Via Giuseppe Parini n. 29 \u2013 Lecco (Lc), alla presenza '+g.delDella+' '+ruolo+'.')]),
      P(T(CRED+' Le offerte cartacee saranno inserite manualmente nel portale www.progess-italia.it.')),
      P(T('In caso di unica offerta efficace si procede all\u2019aggiudicazione anche in assenza dell\u2019offerente. In caso di pi\u00f9 offerte valide si d\u00e0 corso alla gara partendo dall\u2019offerta pi\u00f9 alta, con i rilanci minimi fissati. Trascorso il termine di '+minRil+' dall\u2019ultimo rilancio, il Lotto \u00e8 aggiudicato al miglior offerente.')),
      P(T('La cauzione dell\u2019aggiudicatario \u00e8 imputata in acconto sul prezzo. La cauzione dei non aggiudicatari \u00e8 restituita entro 7 giorni lavorativi, dedotte commissioni bancarie pari a \u20ac 5,00.')),
    ]
  } else {
    sezioneOfferte = [
      BR(),
      PSC([B('CONDIZIONI DELLA VENDITA')]),
      P(T('La vendita avr\u00e0 luogo avvalendosi del Gestore della Vendita Telematica \u2013 Pro.Ges.S. S.r.l. \u2013 Procedure Gestite e Servizi, con sede in Lecco (Lc) Via Giuseppe Parini, 29, sulla piattaforma di gara www.progess-italia.it.')),
      P(T('La vendita avverr\u00e0 nello stato di fatto e di diritto in cui i beni si trovano, con tutte le eventuali pertinenze, accessioni, ragioni ed azioni, servit\u00f9 attive e passive; la vendita avverr\u00e0 a corpo e non a misura. Ai sensi dell\u2019art. 2922 c.c., la vendita forzata non \u00e8 soggetta alle norme concernenti la garanzia per vizi o per mancanza di qualit\u00e0. L\u2019esistenza di eventuali vizi o difformit\u00e0, anche se occulti, non potr\u00e0 dare luogo ad alcun risarcimento, indennit\u00e0 o riduzione di prezzo.')),
      P(T('Si precisa che, ai sensi dell\u2019art. 217, comma 1, CCII, il Giudice Delegato potr\u00e0 in ogni momento sospendere le operazioni di vendita qualora ricorrano gravi e giustificati motivi, ovvero qualora il prezzo risulti notevolmente inferiore a quello ritenuto congruo.')),
      BR(),
      PSC([B('MODALIT\u00c0 DI PRESENTAZIONE DELLE OFFERTE E VERSAMENTO DELLA CAUZIONE')]),
      P(T('Saranno considerate ammissibili esclusivamente le offerte depositate in modalit\u00e0 telematica e che rispettino i requisiti riportati nel presente avviso di vendita.')),
      BR(),
      PSC([B('OFFERTA TELEMATICA:')]),
      P([T("L'offerta irrevocabile di acquisto dovr\u00e0 essere formulata entro le ore "), B(oraOff), T(" del giorno "), B(fmtD(termineOfferte||(isAsin ? '' : dataAsta))), T(" esclusivamente tramite il modulo web \u201cOfferta Telematica\u201d fornito dal Ministero della Giustizia, scaricabile dal portale ministeriale http://venditepubbliche.giustizia.it. L\u2019accesso potr\u00e0 avvenire anche attraverso www.progess-italia.it.")]),
      P([T("L'offerta dovr\u00e0 essere inviata con le modalit\u00e0 previste dall'art. 12 del DM 32/2015 e trasmessa all'indirizzo PEC del Ministero della Giustizia "), B('offertapvp.dgsia@giustiziacert.it'), T('. Una volta trasmessa, non sar\u00e0 pi\u00f9 possibile modificare o cancellare l\u2019offerta.')]),
      P([T('La cauzione, nella misura del '), B(cau + '%'), T(" del prezzo offerto, dovr\u00e0 essere versata ai sensi dell'art. 12 DM 32/2015, mediante bonifico bancario, con accredito almeno entro le ore 12:00 del secondo giorno lavorativo antecedente l\u2019esperimento sul seguente conto corrente:")]),
      BR(),
      P(B('Beneficiario: ' + BEN_CAU)),
      P([B('Banca beneficiario: ' + BANCA_PGS)]),
      P([B('IBAN: ' + IBAN_CAU)]),
      P([B('Causale: \u201c'), T(causale('cau')), B('\u201d')]),
      BR(),
      P(T('Il mancato tempestivo accredito della cauzione \u00e8 causa di nullit\u00e0 ed inefficacia dell\u2019offerta. La copia della contabile del versamento deve essere allegata nella busta telematica contenente l\u2019offerta.')),
      P([T('Tutorial: https://www.progess-italia.it/video-tutorial \u2013 Guida PDF: https://www.progess-italia.it/download/Guida%20per%20la%20formulazione%20di%20offerte%20sul%20PVP.pdf')]),
      BR(),
      PSC([B('SVOLGIMENTO DELLA PROCEDURA COMPETITIVA')]),
      P([T('La procedura competitiva si svolger\u00e0 con modalit\u00e0 '), B(isAsin ? 'ASINCRONA TELEMATICA' : 'SINCRONA TELEMATICA'), T(' sul sito di Progess Italia \u2013 www.progess-italia.it.')]),
      ...(isAsin ? [
        P([T('La gara \u00e8 fissata dal '), B(fmtDT(dataAsta, oraAsta)), T(' al '), B(fmtDT(dataTermine, oraTermine)), T('. '+CRED)]),
      ] : [
        P([T('La gara si terr\u00e0 il giorno '), B(fmtDT(dataAsta, oraAsta)), T('. '+CRED)]),
      ]),
      P(T('Nel caso di unica offerta valida, il Lotto verr\u00e0 aggiudicato all\u2019unico migliore offerente, anche se non collegato telematicamente. Nel caso di pluralit\u00e0 di offerte valide, '+g.ilLaArt+' '+ruolo+' indirà la gara tra gli offerenti, partendo dall\u2019offerta valida pi\u00f9 alta pervenuta, con i rilanci minimi fissati per il Lotto. Trascorso il termine di '+minRil+' dall\u2019ultima offerta senza rilanci, il Lotto sar\u00e0 aggiudicato al miglior offerente.')),
      P(T("L'aggiudicazione \u00e8 definitiva e non verranno prese in considerazione offerte successive, anche in aumento. La cauzione dell\u2019aggiudicatario \u00e8 imputata in acconto sul prezzo. La cauzione dei non aggiudicatari sar\u00e0 restituita entro 7 giorni lavorativi.")),
    ]
  }

  // ── Sezione: Saldo e diritti d'asta ──────────────────────────────────────
  // Sezione Data e Luogo
  const txtDataLuogo = isMista
    ? ' presso la sala d\u2019aste del Soggetto Specializzato alla Vendita \u2013 \u201cPro.Ges.S. S.r.l.\u201d con sede in Lecco (Lc) Via Giuseppe Parini n.ro 29, alla presenza '+g.delDella+' '+ruolo+'.'
    : ' tramite la piattaforma della Societ\u00e0 Specializzata alla vendita Pro.Ges.S. \u2013 www.progess-italia.it.'
  const sezioneDataLuogo = isAMag ? [] : (!isAsin ? [
    BR(),
    PSC([B('DATA E LUOGO DELL\u2019ASTA')]),
    P([T('La vendita \u00e8 fissata per il giorno '), B(fmtDT(dataAsta, oraAsta)), T(txtDataLuogo)]),
  ] : [
    BR(),
    PSC([B('DATA E LUOGO DELL\u2019ASTA')]),
    P([T('La vendita si svolger\u00e0 dal giorno '), B(fmtDT(dataAsta, oraAsta)), T(' al giorno '), B(fmtDT(dataTermine, oraTermine)),
       T(' tramite la piattaforma della Societ\u00e0 Specializzata alla vendita Pro.Ges.S. \u2013 www.progess-italia.it.')]),
  ])

  const sezioneSaldo = isAMag ? [
    BR(),
    PSC([B('TERMINE DELLA GARA E AGGIUDICAZIONE')]),
    BLT(T('Al termine della gara verr\u00e0 dichiarato aggiudicatario provvisorio il soggetto che avr\u00e0 presentato la migliore offerta valida entro il termine di fine gara.')),
    BLT(T("All'esito della gara, il soggetto specializzato alla vendita invierà una Relazione finale (report) all'indirizzo E-mail/PEC della procedura con le generalit\u00e0 complete dell'aggiudicatario e tutta la documentazione annessa.")),
    BLT(T('La restituzione delle cauzioni ai soggetti non aggiudicatari verr\u00e0 effettuata dal Soggetto specializzato \u2013 Pro.Ges.S. \u2013 entro sette giorni lavorativi dal termine della gara.')),
    BLT([T('I diritti d\u2019asta pari al '), B(dir + '%'), T(' oltre IVA, calcolati sul prezzo di aggiudicazione, dovranno essere versati entro 15 giorni dall\u2019aggiudicazione definitiva su:')]),
    BR(),
    P(B(BEN_DIR)),
    P([B('c/o ' + BANCA_DIR)]),
    P([B('IBAN:\u00a0 ' + IBAN_DIR)]),
    P([B('Causale: \u201c'), T(causale('dir')), B('\u201d')]),
    BR(),
    BLT([T('Il saldo prezzo, dedotta la cauzione gi\u00e0 versata, dovr\u00e0 essere corrisposto entro '+saldo+' giorni dall\u2019aggiudicazione definitiva, a mezzo bonifico bancario sul conto corrente '), B(saldoGestoreCommiss ? ('del Commissionario intestato a ' + BEN_SALDO.toUpperCase()) : ('della procedura intestato a ' + (intestazioneProcedura || proc.nome || '').toUpperCase())), T(' \u2013 IBAN: '), B(saldoGestoreCommiss ? (ibanCommissionario || '______________________________') : (ibanProcedura || '______________________________')), T('.')]),
    BLT(T("In caso di mancato versamento del saldo prezzo, l\u2019aggiudicatario sar\u00e0 dichiarato decaduto e la procedura incamerer\u00e0 la cauzione a titolo di penale, salvo il diritto al risarcimento del maggior danno.")),
  ] : [
    BR(),
    PSC([B('PAGAMENTO DEL SALDO PREZZO \u2013 ONERI FISCALI \u2013 DIRITTI D\u2019ASTA')]),
    P([T('Entro il termine di '), B(saldo + ' giorni'), T(' dalla data di aggiudicazione, oppure nel minor termine contenuto nell\u2019offerta irrevocabile (termine migliorativo), l\u2019aggiudicatario dovr\u00e0 provvedere al versamento integrale del saldo prezzo dovuto (oltre oneri di Legge ove dovuti), dedotta la cauzione gi\u00e0 versata, a mezzo bonifico bancario sul c/c '), B(saldoGestoreCommiss ? 'del Commissionario:' : 'intestato a:')]),
    BR(),
    P([B('Beneficiario: '), T(saldoGestoreCommiss ? BEN_SALDO.toUpperCase() : (intestazioneProcedura || proc.nome || '').toUpperCase())]),
    P([B('Banca: '), T(saldoGestoreCommiss ? (bancaCommissionario || '______________________________') : ((proc.conti_cc||[]).find(c => c.iban === ibanProcedura)?.banca || '______________________________'))]),
    P([B('IBAN: '), T(saldoGestoreCommiss ? (ibanCommissionario || '______________________________') : (ibanProcedura || '______________________________'))]),
    P([B('Causale: \u201c'), T(causale('saldo')), B('\u201d')]),
    BR(),
    P(T("Se l'aggiudicatario non provveder\u00e0 al pagamento nel termine, sar\u00e0 dichiarato decaduto con conseguente incameramento della cauzione a titolo di penale. In caso di successiva vendita a prezzo inferiore, l'aggiudicatario sar\u00e0 tenuto al pagamento della differenza.")),
    BR(),
    P([T('Entro 30 giorni dalla data di aggiudicazione, l\u2019aggiudicatario dovr\u00e0 versare i diritti d\u2019asta dovuti a Pro.Ges.S. S.r.l., nella misura del '), B(dir + '%'), T(' calcolato sul prezzo di aggiudicazione, oltre IVA al 22%, a mezzo bonifico a:')]),
    BR(),
    P(B('Beneficiario: ' + BEN_DIR)),
    P([B('Banca beneficiario: ' + BANCA_DIR)]),
    P([B('IBAN: ' + IBAN_DIR)]),
    P([B('Causale: \u201c'), T(causale('dir')), B('\u201d')]),
  ]

  // ── Sezione: Condizioni generali AsteMagazine ─────────────────────────────
  const sezioneCondizioniAMag = isAMag ? [
    BR(),
    PSC([B('CONDIZIONI DELLA VENDITA')]),
    BLT(T(g.ilLa+' '+ruolo+' si riserva di valutare nell\u2019esclusivo interesse della procedura la facolt\u00e0 di sospendere la vendita.')),
    BLT(T('La vendita avviene nello stato di fatto e di diritto in cui i beni si trovano.')),
    BLT(T('I beni sono posti in vendita nella consistenza indicata nella perizia redatta dallo stimatore e pubblicata sui siti www.progess-italia.it e www.astemagazine.com.')),
    BLT(T('La vendita \u00e8 a corpo e non a misura; eventuali differenze di misura non potranno dar luogo ad alcun risarcimento, indennit\u00e0 o riduzione del prezzo.')),
    BLT(T('La vendita non \u00e8 soggetta alle norme concernenti la garanzia per vizi o mancanza di qualit\u00e0 ai sensi dell\u2019art. 2922 c.c.')),
    BLT(T("L'esistenza di eventuali vizi, mancanza di qualit\u00e0 o difformit\u00e0, oneri urbanistici, ecologici e ambientali, anche se occulti o non evidenziati nelle relazioni peritali, non potr\u00e0 dar luogo ad alcuna indennit\u00e0, risarcimento o riduzione del prezzo; i relativi oneri saranno a carico dell'aggiudicatario.")),
    BLT(T('La presentazione dell\u2019offerta equivale ad espressa dichiarazione di conoscenza ed accettazione integrale delle condizioni di vendita previste dal programma di liquidazione e riassunte nel presente avviso.')),
    BLT(T('I beni potranno essere visionati, previa richiesta da inoltrare direttamente '+g.alAlla+' '+ruolo+' o al Commissionario.')),
  ] : []

  // ── Sezione: Pubblicità ───────────────────────────────────────────────────
  const sezionePubblicita = [
    BR(),
    PSC([B('PUBBLICIT\u00c0')]),
    ...(isAMag ? [
      BLT(T('Copia del presente avviso sar\u00e0 pubblicata all\u2019interno del Portale delle Vendite Pubbliche a norma dell\u2019art. 490 I comma c.p.c.')),
      BLT([T('Copia del presente avviso sar\u00e0 pubblicata e visionabile sui siti autorizzati dal D.M. 31/10/2006: '), B('www.progess-italia.it'), T(', oltre che sul sito '), B('www.astemagazine.com'), T('.')]),
      BLT(T('Apposite campagne pubblicitarie saranno eseguite attraverso canali commerciali individuati dal soggetto specializzato alla vendita e concordati con gli organi della procedura.')),
    ] : [
      P(T('Il presente Regolamento sar\u00e0 pubblicato sul Portale delle Vendite Pubbliche a norma del D.L. n. 83/2015 convertito dalla Legge n. 132/2015, nonch\u00e9 sui seguenti portali:')),
      BLT(B('www.progess-italia.it')),
      // Portali immobiliari: solo per i beni immobili
      ...(tipoBene === 'immobile' ? ['www.progess-immobili.it', 'www.immobiliare.it', 'www.casa.it', 'www.idealista.it'].map(x => BLT(B(x))) : []),
    ]),
    BR(),
    PSC([B('VARIE')]),
    P([T('I beni posti in vendita potranno essere visionati, previo appuntamento con il Gestore della Vendita Pro.Ges.S., al numero '), B('0341.593511'), T(' oppure all\u2019indirizzo e-mail: '), B('info@progess-italia.it'), T('.')]),
    P([T('Ogni ulteriore informazione potr\u00e0 essere chiesta a Pro.Ges.S. S.r.l. all\u2019indirizzo e-mail info@progess-italia.it \u2013 Tel. 0341.593511 \u2013 oppure a: '), T(referente || (ruolo+' della procedura')), T('.')]),
    BR(),
    PSC([B('FORO DI COMPETENZA')]),
    P([T('Per qualsivoglia controversia comunque riferibile al presente Regolamento di vendita, sar\u00e0 competente in via esclusiva il Tribunale di '), B(proc.tribunale || '__________'), T('.')]),
    BR(),
    PSC([B('DISPOSIZIONI FINALI')]),
    P(T('Il presente Regolamento di vendita sostituisce ogni precedente regolamento eventualmente pubblicato.')),
    ...(noteFinali ? [BR(), P(T(noteFinali))] : []),
  ]

  // ── Titolo modalità per intestazione ─────────────────────────────────────
  const titoloModalita = isAMag
    ? (isAsin && !isMista ? 'SENZA INCANTO CON MODALIT\u00c0 COMPETITIVA TELEMATICA' : 'SENZA INCANTO CON MODALIT\u00c0 SINCRONA TELEMATICA ASTEMAGAZINE')
    : (isAsin && !isMista ? 'CON MODALIT\u00c0 ASINCRONA TELEMATICA' : isMista ? 'SENZA INCANTO CON MODALIT\u00c0 SINCRONA MISTA' : 'CON MODALIT\u00c0 SINCRONA TELEMATICA')

  // Margini fedeli al modello: sx 1.61cm=912, dx 1.55cm=878, top 2.25cm=1276, bottom 2.00cm=1134
  const doc = new Document({ numbering:numConf, sections:[{
    properties:{ page:{ size:{width:MW,height:16838}, margin:{top:1276,right:MR,bottom:1134,left:ML} } },
    headers:{ default:mkHdr() },
    footers:{ default:mkFtr() },
    children:[
      // Intestazione procedura: bold, centrata, Times New Roman 11pt, spacing 1.15
      PC([B('TRIBUNALE DI '+(proc.tribunale||'').toUpperCase())]),
      ...(proc.sezione ? [PC([B('SEZIONE '+(proc.sezione||'').toUpperCase())])] : []),
      PC([B((proc.tipo||'').toUpperCase())]),
      PC([B('\u201c'+(proc.nome||'')+'\u201d')]),
      PC([B('RG ' + nrg)]),
      ...(proc.giudice  ? [PC([B('GIUDICE DELEGATO: '+(proc.giudice||'').toUpperCase())])] : []),
      ...(proc.curatore ? [PC([B(ruolo.toUpperCase()+': '+(proc.curatore||'').toUpperCase())])]        : []),
      // Separatore e titoli AVVISO: bold centrati 12pt, spacing 6pt come nel modello
      PCA([B('* * * * * * * * *', SZT)]),
      PCA([B('AVVISO DI VENDITA', SZT)]),
      PCA([B(titoloModalita, SZT)]),
      ...(nEsp ? [PCA([B(nEsp, SZT)])] : []),
      BR(),
      // Corpo: justify, Times New Roman 11pt, spacing 1.5
      P([T(g.apertura+' ', {italics:true}), T(proc.curatore||'', {italics:true}),
         T(', nella sua qualit\u00e0 di '+ruolo+' della Procedura n. '+nrg+
           (proc.nome ? ' denominata \u201c'+proc.nome+'\u201d' : '')+
           ', dichiarata dal Tribunale di '+(proc.tribunale||'')+
           ' con sentenza del '+(proc.data_apertura ? fmtD(proc.data_apertura) : '________________')+
           (proc.pec ? ' (PEC della procedura: '+proc.pec+')' : '')+
           ',')]),
      BR(),
      // Visti — presenti nei modelli ufficiali CCII
      P([T('- Visto il Programma di Liquidazione dell\u2019attivo della procedura gi\u00e0 predisposto ed approvato a norma degli artt. '+(/giudiziale/i.test(proc.tipo||'') ? '213 CCII' : '272 e 213 C.C.I.I.')+';')]),
      P([T('- Vista l\u2019autorizzazione emessa dall\u2019Ill.mo Sig. Giudice Delegato '+(proc.giudice ? (/^(dott|avv|prof)/i.test(proc.giudice.trim()) ? '' : 'Dott. ')+proc.giudice : '________________')+' a norma '+(/giudiziale/i.test(proc.tipo||'') ? 'dell\u2019articolo 216 CCII' : 'degli articoli 272 e 275 CCII')+' e recante l\u2019autorizzazione alla vendita di cui al presente Avviso di Vendita;')]),
      BR(),
      PCA([B('AVVISA')]),
      ...(Array.isArray(pAvvisa) ? pAvvisa : [pAvvisa]),
      ...sezioneDescrizioneLotti,
      ...sezioneDataLuogo,
      ...sezioneOfferte,
      ...sezioneSaldo,
      ...sezioneCondizioniAMag,
      ...sezionePubblicita,
      BR(),
      P([T((proc.tribunale ? proc.tribunale.charAt(0).toUpperCase()+proc.tribunale.slice(1) : 'Lecco') + ', ' + fmtD(new Date().toISOString().slice(0,10)))], { keepNext:true }),
      new Table({ width:{size:CW,type:WidthType.DXA}, columnWidths:[CW/2,CW/2], borders:{ ...BNS, insideHorizontal:BN, insideVertical:BN }, rows:[
        [[B(g.ilLa+' '+ruolo), T(proc.curatore||'')], [B('Pro.Ges.S. S.r.l.'), T('Commissionario alla Vendita')]],
        [[T(''), T('______________________________')], [T(''), T('______________________________')]],
      ].map((r, ri) => new TableRow({ cantSplit:true, children:r.map(c => new TableCell({ borders:BNS, width:{size:CW/2,type:WidthType.DXA},
        children:c.map(x => new Paragraph({ children:[x], alignment:L, keepNext:ri === 0 })) })) })) }),
    ]
  }]})

  return Packer.toBlob(doc)
}

// ─── Componente riga lotto — ESTRATTO fuori dal wizard per evitare re-mount ──
// Se il componente è definito dentro WizardAvviso, React lo ricrea ad ogni render
// e l'input perde il focus dopo ogni carattere. Estratto fuori = identità stabile.
function LottoRow({ lotto, idx, total, onChange, onRemove }) {
  return (
    <div style={{background:'var(--bg2)',borderRadius:8,padding:'12px 14px'}}>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}>
        <span style={{fontWeight:600,fontSize:13}}>Lotto {idx+1}</span>
        {total > 1 && (
          <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-r)'}} onClick={onRemove}>✕</button>
        )}
      </div>
      <div className="form-grid">
        <div className="form-col-full form-group">
          <label className="form-label">Descrizione lotto</label>
          <input className="form-input" value={lotto.desc}
            onChange={e => onChange(idx,'desc',e.target.value)}
            placeholder="Es: Lotto 1 — macchinari officina" />
        </div>
        <div className="form-group">
          <label className="form-label">Q.tà</label>
          <input className="form-input" type="number" min="1" value={lotto.qta}
            onChange={e => onChange(idx,'qta',e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Prezzo base (€) — vuoto = globale</label>
          <div style={{position:'relative'}}>
            <input className="form-input" value={lotto.base ?? ''}
              onChange={e => onChange(idx,'base',e.target.value)}
              placeholder="Es: 5.000,00" style={{paddingLeft:28}} />
            <span style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'var(--text3)',fontSize:13,pointerEvents:'none'}}>€</span>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Offerta minima (€) — vuoto = prezzo base</label>
          <div style={{position:'relative'}}>
            <input className="form-input" value={lotto.offertaMinima ?? ''}
              onChange={e => onChange(idx,'offertaMinima',e.target.value)}
              placeholder="Es: 4.500,00" style={{paddingLeft:28}} />
            <span style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'var(--text3)',fontSize:13,pointerEvents:'none'}}>€</span>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Rilancio min. (€) — vuoto = globale</label>
          <div style={{position:'relative'}}>
            <input className="form-input" value={lotto.rilancio ?? ''}
              onChange={e => onChange(idx,'rilancio',e.target.value)}
              placeholder="Es: 250,00" style={{paddingLeft:28}} />
            <span style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'var(--text3)',fontSize:13,pointerEvents:'none'}}>€</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Testo default offerta irrevocabile ───────────────────────────────────────
const mkTestoOfferta = (data, importo) => {
  const d = data || '___'
  const i = importo ? 'Euro ' + importo + ' OLTRE IVA SE DOVUTA E ONERI DI LEGGE' : 'Euro ___'
  return 'che in data ' + d + ' è stata ricevuta un’offerta irrevocabile d’acquisto a lotto unico per la somma di ' + i + '. ' +
    'Nel rispetto dei principi di competitività e trasparenza si avvia una gara competitiva telematica ' +
    'allo scopo di permettere a eventuali interessati di partecipare presentando la propria offerta ' +
    'a rialzo come da rilancio minimo indicato.'
}
const TESTO_OFFERTA_DEFAULT = mkTestoOfferta('', '')

// ─── Wizard ───────────────────────────────────────────────────────────────────
// Selettore di un conto del commissionario (da Impostazioni), con inserimento manuale
function ContoSel({ label, conti, iban, banca, onPick }) {
  const [man, setMan] = useState(false)
  const inLista = conti.some(c => c.iban === iban)
  const manuale = man || (iban && !inLista)
  return (
    <div className="form-group form-col-full">
      <label className="form-label">{label}</label>
      {conti.length > 0 && (
        <select className="form-input" value={manuale ? '__manual' : (iban || '')}
          onChange={e=>{ const v = e.target.value; setMan(v === '__manual'); if (v !== '__manual') onPick(conti.find(c => c.iban === v) || { iban: '' }) }}>
          <option value="">— Seleziona conto —</option>
          {conti.map((cc,i)=>(
            <option key={i} value={cc.iban}>
              {cc.iban}{cc.banca ? ' — '+cc.banca : ''}{cc.intestazione ? ' ('+cc.intestazione+')' : ''}{cc.uso==='cauzioni' ? ' · conto cauzioni' : cc.uso==='diritti' ? ' · conto diritti' : ''}
            </option>
          ))}
          <option value="__manual">✏️ Inserisci manualmente…</option>
        </select>
      )}
      {(manuale || conti.length === 0) && (
        <div style={{display:'flex',gap:6,marginTop:conti.length ? 6 : 0}}>
          <input className="form-input" value={iban} style={{fontFamily:'monospace',flex:2}} placeholder="IBAN"
            onChange={e=>onPick({ iban: e.target.value, banca })} />
          <input className="form-input" value={banca} style={{flex:1}} placeholder="Banca"
            onChange={e=>onPick({ iban, banca: e.target.value })} />
        </div>
      )}
      <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
        {conti.length ? 'I conti si gestiscono in Impostazioni → Studio / Logo.' : '💡 Inserisci i conti in Impostazioni → Studio / Logo per sceglierli da un elenco.'}
      </div>
    </div>
  )
}

function Inp({ label, val, set, placeholder='', type='text', full=false }) {
  return (
    <div className={full ? 'form-col-full form-group' : 'form-group'}>
      <label className="form-label">{label}</label>
      <input type={type} className="form-input"
        value={val ?? ''}
        onChange={e => set(e.target.value)}
        placeholder={placeholder} />
    </div>
  )
}

function InpEur({ label, val, set, placeholder='Es: 5.000,00', full=false }) {
  return (
    <div className={full ? 'form-col-full form-group' : 'form-group'}>
      <label className="form-label">{label}</label>
      <div style={{position:'relative'}}>
        <input className="form-input"
          value={val ?? ''}
          onChange={e => set(e.target.value)}
          placeholder={placeholder}
          style={{paddingLeft:28}} />
        <span style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'var(--text3)',fontSize:13,pointerEvents:'none'}}>€</span>
      </div>
    </div>
  )
}

function WizardAvviso({ proc, onClose, onGenerato, notify, initialAvvisoId = null }) {
  const today = new Date().toISOString().slice(0,10)
  // ── Stato wizard persistente via Zustand store ──────────────────────────
  const { wizardAste: savedState, setWizardAste } = useStoreHook()
  // Helper: aggiorna stato locale E store in un colpo solo
  const save = (key, val) => { setWizardAste({ [key]: val }) }

  const [tipoAsta, setTipoAsta]               = useState(savedState.tipoAsta || 'asincrona_pvp')
  const [tipoBene, setTipoBene]               = useState(savedState.tipoBene || 'mobile')
  const [nEsperimento, setNEsperimento]       = useState(savedState.nEsperimento || '1')
  const [dataAsta, setDataAsta]               = useState(today)
  const [oraAsta, setOraAsta]                 = useState(savedState.oraAsta || '12:00')
  const [dataTermine, setDataTermine]         = useState(today)
  const [oraTermine, setOraTermine]           = useState(savedState.oraTermine || '12:00')
  const [durataRilancio, setDurataRilancio]   = useState(savedState.durataRilancio || '1')           // minuti
  const [termineOfferte, setTermineOfferte]   = useState(today)
  const [oraOfferte, setOraOfferte]           = useState('12:00')         // asincrona: ora termine offerte         // sincrona: termine offerte cartacee
  const [prezzoBase, setPrezzoBase_]          = useState(savedState.prezzoBase || '')
  const setPrezzoBase = (v) => { setPrezzoBase_(v); save('prezzoBase', v) }
  const [offertaMinima, setOffertaMinima_]    = useState(savedState.offertaMinima || '')
  const setOffertaMinima = (v) => { setOffertaMinima_(v); save('offertaMinima', v) }
  const [abbattimento, setAbbattimento_]      = useState(savedState.abbattimento || '')
  const setAbbattimento = (v) => { setAbbattimento_(v); save('abbattimento', v) }
  const [rilancioMin, setRilancioMin_]        = useState(savedState.rilancioMin || '')
  const setRilancioMin = (v) => { setRilancioMin_(v); save('rilancioMin', v) }
  const [cauzione, setCauzione]               = useState(savedState.cauzione || '10')
  const [dirittiAsta, setDirittiAsta]         = useState(savedState.dirittiAsta || '2')
  const [termSaldo, setTermSaldo_]            = useState(savedState.termSaldo || '120')
  const setTermSaldo = (v) => { setTermSaldo_(v); save('termSaldo', v) }
  const [ibanProcedura, setIbanProcedura]     = useState(savedState.ibanProcedura || '')
  const [intestazioneProcedura, setIntestazioneProcedura] = useState(savedState.intestazioneProcedura || '')
  const [saldoGestoreCommiss, setSaldoGestoreCommiss] = useState(savedState.saldoGestoreCommiss || false)
  const [ibanCommissionario, setIbanCommissionario]         = useState(savedState.ibanCommissionario || '')
  const [bancaCommissionario, setBancaCommissionario]       = useState(savedState.bancaCommissionario || '')
  const [intestCommissionario, setIntestCommissionario]     = useState(savedState.intestCommissionario || '')
  const [contiCommiss, setContiCommiss]         = useState(() => { try { return JSON.parse(localStorage.getItem('ip_conti_commissionario') || '[]') } catch { return [] } })
  const [ibanCauzione, setIbanCauzione]         = useState(savedState.ibanCauzione || '')
  const [bancaCauzione, setBancaCauzione]     = useState(savedState.bancaCauzione || '')
  const [intestCauzione, setIntestCauzione]   = useState(savedState.intestCauzione || '')
  const [ibanDiritti, setIbanDiritti]         = useState(savedState.ibanDiritti || '')
  const [bancaDiritti, setBancaDiritti]       = useState(savedState.bancaDiritti || '')
  const [intestDiritti, setIntestDiritti]     = useState(savedState.intestDiritti || '')
  // Sceglie un conto (cauzioni / diritti / saldo commissionario) e lo ricorda nella bozza
  const scegliConto = (tipo, cc) => {
    const c = cc || { iban:'', banca:'', intestazione:'' }
    if (tipo === 'cau')   { setIbanCauzione(c.iban); setBancaCauzione(c.banca||''); setIntestCauzione(c.intestazione||''); save('ibanCauzione',c.iban); save('bancaCauzione',c.banca||''); save('intestCauzione',c.intestazione||'') }
    if (tipo === 'dir')   { setIbanDiritti(c.iban);  setBancaDiritti(c.banca||'');  setIntestDiritti(c.intestazione||'');  save('ibanDiritti',c.iban);  save('bancaDiritti',c.banca||'');  save('intestDiritti',c.intestazione||'') }
    if (tipo === 'saldo') { setIbanCommissionario(c.iban); setBancaCommissionario(c.banca||''); setIntestCommissionario(c.intestazione||''); save('ibanCommissionario',c.iban); save('bancaCommissionario',c.banca||''); save('intestCommissionario',c.intestazione||'') }
  }
  const [manProc, setManProc]                 = useState(false)
  const [manComm, setManComm]                 = useState(false)
  const [referente, setReferente]             = useState('Pro.Ges.S. Srl \u2014 procedure@progess-italia.it')
  const [noteFinali, setNoteFinali_]          = useState(savedState.noteFinali || '')
  const setNoteFinali = (v) => { setNoteFinali_(v); save('noteFinali', v) }
  // Lotti: 'manual' | 'db'
  const [lottiMode, setLottiMode]             = useState(savedState.lottiMode || 'manual')
  const [lottiDb, setLottiDb]                 = useState([])
  const [lottiDbSel, setLottiDbSel]           = useState(savedState.lottiDbSel || [])
  const [loadingLotti, setLoadingLotti]       = useState(false)
  const prezziFissi = useRef({})      // prezzi di un esperimento già concluso
  const [lotti, setLotti]                     = useState([{ desc:'Lotto unico \u2014 tutti i beni inventariati', qta:1, base:'', offertaMinima:'', rilancio:'' }])
  // Offerta irrevocabile
  const [offertaIrrevocabile, setOffertaIrrevocabile] = useState(false)
  const [offertaIrrevGg,    setOffertaIrrevGg]    = useState('')
  const [offertaIrrevMm,    setOffertaIrrevMm]    = useState('')
  const [offertaIrrevAa,    setOffertaIrrevAa]    = useState('')
  const [offertaIrrevImporto, setOffertaIrrevImporto] = useState('')
  // computa data formattata gg/mm/aaaa
  const offertaIrrevData = [offertaIrrevGg, offertaIrrevMm, offertaIrrevAa].filter(Boolean).join('/')

  // Aggiorna automaticamente il testo AVVISA quando cambiano data o importo
  const chiaveCaricata = useRef(null)   // data|importo della bozza: finché non cambiano, il testo salvato non si tocca
  useEffect(() => {
    if (!offertaIrrevocabile || chiaveCaricata.current === offertaIrrevData + '|' + offertaIrrevImporto) return
    chiaveCaricata.current = null
    setTestoOfferta(mkTestoOfferta(offertaIrrevData, offertaIrrevImporto))
  }, [offertaIrrevData, offertaIrrevImporto, offertaIrrevocabile])
  const [testoOfferta, setTestoOfferta]       = useState('')
  const [savingTesto, setSavingTesto]         = useState(false)
  const [gen, setGen]                         = useState(false)
  const [avvisoId, setAvvisoId]               = useState(initialAvvisoId)
  const [saving, setSaving]                   = useState(false)
  const [openCards, setOpenCards] = useState({modalita:true,lotti:false,prezzi:false,date:false,offerta:false,contatti:false})
  const toggleCard = (k) => setOpenCards(s=>({...s,[k]:!s[k]}))

  const isAsincrona  = tipoAsta === 'asincrona_pvp' || tipoAsta === 'asincrona_amag'
  const isMistaWiz   = tipoAsta === 'mista'
  const isSincrona   = tipoAsta === 'sincrona_pvp' || tipoAsta === 'sincrona_amag'

  // ── Salva stato wizard nello store Zustand ────────────────────────────────
  useEffect(() => {
    try {
      setWizardAste({
        tipoAsta, tipoBene, nEsperimento, dataAsta, oraAsta, dataTermine, oraTermine,
        durataRilancio, termineOfferte, prezzoBase, offertaMinima, rilancioMin, abbattimento,
        saldoGestoreCommiss, ibanCommissionario,
        cauzione, dirittiAsta, termSaldo, ibanProcedura, intestazioneProcedura,
        ibanCauzione, bancaCauzione, intestCauzione, ibanDiritti, bancaDiritti, intestDiritti,
        bancaCommissionario, intestCommissionario,
        referente, noteFinali, offertaIrrevocabile, offertaIrrevGg, offertaIrrevMm,
        offertaIrrevAa, offertaIrrevImporto, testoOfferta,
        lotti, lottiDbSel, lottiMode
      })
    } catch {}
  }, [tipoAsta, tipoBene, nEsperimento, dataAsta, oraAsta, dataTermine, oraTermine,
      durataRilancio, termineOfferte, prezzoBase, offertaMinima, rilancioMin, abbattimento,
      cauzione, dirittiAsta, termSaldo, ibanProcedura, intestazioneProcedura,
      saldoGestoreCommiss, ibanCommissionario, referente, noteFinali,
      ibanCauzione, bancaCauzione, intestCauzione, ibanDiritti, bancaDiritti, intestDiritti,
      bancaCommissionario, intestCommissionario,
      offertaIrrevocabile, offertaIrrevGg, offertaIrrevMm, offertaIrrevAa,
      offertaIrrevImporto, testoOfferta, lotti, lottiDbSel, lottiMode])

  // Carica IBAN da settings e testo AVVISA dal DB all'apertura
  useEffect(() => {
    const load = async () => {
      // Conti commissionario dal database (Impostazioni): i propri, altrimenti quelli condivisi dall'amministratore
      const { data: { user } } = await supabase.auth.getUser()
      const { data: righe } = await supabase.from('settings').select('owner_id,conti_commissionario,iban_cauzione,banca_cauzione,iban_diritti,banca_diritti')
      const piene = (righe||[]).filter(r => Array.isArray(r.conti_commissionario) && r.conti_commissionario.some(c => c.iban))
      const s = piene.find(r => r.owner_id === user?.id) || piene[0] || (righe||[]).find(r => r.owner_id === user?.id) || null
      let conti = contiCommiss
      if (s && Array.isArray(s.conti_commissionario) && s.conti_commissionario.some(c => c.iban)) {
        conti = s.conti_commissionario.filter(c => c.iban)
        setContiCommiss(conti)
      }
      // Conti predefiniti: quello indicato in Impostazioni per l'uso, poi i vecchi campi, poi i conti storici
      const DB_BANCA = 'Deutsche Bank \u2014 Filiale di Lecco, Agenzia di Castello'
      const defCau = conti.find(c => c.uso === 'cauzioni') || (s?.iban_cauzione ? { iban: s.iban_cauzione, banca: s.banca_cauzione } : { iban: 'IT63 Y031 0422 9030 0000 0400 014', banca: DB_BANCA })
      const defDir = conti.find(c => c.uso === 'diritti')  || (s?.iban_diritti  ? { iban: s.iban_diritti,  banca: s.banca_diritti  } : { iban: 'IT63 J031 0422 9030 0000 0820 981', banca: DB_BANCA })
      // Solo se l'avviso non ha già un conto scelto
      if (!ibanCauzione) scegliConto('cau', { banca: DB_BANCA, ...defCau })
      if (!ibanDiritti)  scegliConto('dir', { banca: DB_BANCA, ...defDir })
      if (!ibanCommissionario) scegliConto('saldo', { banca: DB_BANCA, ...defCau })
      const { data: av } = initialAvvisoId
        ? await supabase.from('avvisi').select('*').eq('id', initialAvvisoId).maybeSingle()
        : await supabase.from('avvisi').select('*').eq('proc_id', proc.id).order('updated_at', { ascending: false }).limit(1).maybeSingle()
      // Avviso nuovo: dall'ultimo si riprendono le condizioni, ma non date, offerta pre-asta e identità, così non lo si sovrascrive
      const copia = !initialAvvisoId
      if (av && copia) {
        Object.assign(av, { data_asta: null, data_avviso: null, offerta_irrev: false, offerta_irrev_data: null, offerta_irrev_importo: null, testo_avvisa: null })
        if (parseInt(av.n_esperimento)) av.n_esperimento = String(parseInt(av.n_esperimento) + 1)
        setTestoOfferta(TESTO_OFFERTA_DEFAULT)
        notify('Condizioni riprese dall\'ultimo avviso: controlla esperimento, date, lotti e prezzi', 'warn')
      }
      if (av) {
        prezziFissi.current = copia ? {} : av.pubblicazione?.prezzi || {}
        if (av.modalita)              setTipoAsta(av.modalita)
        if (av.tipo_bene)             setTipoBene(av.tipo_bene)
        if (av.n_esperimento)         setNEsperimento(av.n_esperimento)
        if (av.data_asta)             setDataAsta(av.data_asta)
        if (av.ora_asta)              setOraAsta(av.ora_asta)
        if (av.data_avviso)           setDataTermine(av.data_avviso)
        if (av.durata_rilancio)       setDurataRilancio(av.durata_rilancio)
        if (av.prezzo_base)           setPrezzoBase_(av.prezzo_base)
        if (av.offerta_minima)        setOffertaMinima_(av.offerta_minima)
        if (av.abbattimento)          setAbbattimento_(av.abbattimento)
        if (av.rilancio_min)          setRilancioMin(av.rilancio_min)
        if (av.cauz_default)          setCauzione(av.cauz_default)
        if (av.diritti_default)       setDirittiAsta(av.diritti_default)
        if (av.termine_saldo != null)  setTermSaldo(av.termine_saldo)
        if (av.iban)                  setIbanProcedura(av.iban)
        if (av.intestaz_cc)           setIntestazioneProcedura(av.intestaz_cc)
        if (av.saldo_commiss != null) setSaldoGestoreCommiss(av.saldo_commiss)
        if (av.iban_commiss)          setIbanCommissionario(av.iban_commiss)
        if (av.banca_commiss)         setBancaCommissionario(av.banca_commiss)
        if (av.intest_commiss)        setIntestCommissionario(av.intest_commiss)
        if (av.referente)             setReferente(av.referente)
        if (av.note_finali)           setNoteFinali_(av.note_finali)
        if (av.offerta_irrev != null) setOffertaIrrevocabile(av.offerta_irrev)
        if (av.offerta_irrev_data) {
          const p = (av.offerta_irrev_data||'').split('/')
          if (p[0]) setOffertaIrrevGg(p[0])
          if (p[1]) setOffertaIrrevMm(p[1])
          if (p[2]) setOffertaIrrevAa(p[2])
        }
        if (av.offerta_irrev_importo) setOffertaIrrevImporto(av.offerta_irrev_importo)
        if (av.testo_avvisa)          { chiaveCaricata.current = (av.offerta_irrev_data||'') + '|' + (av.offerta_irrev_importo||''); setTestoOfferta(av.testo_avvisa) }
        // Il termine offerte viaggia dentro lotti_manual: la tabella avvisi non ha una colonna dedicata.
        // Bozze salvate prima di questa modifica: campo vuoto, da reinserire
        let lm = null
        try { lm = JSON.parse(av.lotti_manual || 'null') } catch(e) {}
        setTermineOfferte(copia ? '' : lm?.[0]?._termineOfferte || '')
        setOraOfferte(lm?.[0]?._oraOfferte || '12:00')
        if (lm?.[0]?._oraTermine) setOraTermine(lm[0]._oraTermine)
        // Conti scelti per questo avviso (salvati anch'essi dentro lotti_manual)
        if (lm?.[0]?._ibanCau) scegliConto('cau', { iban: lm[0]._ibanCau, banca: lm[0]._bancaCau, intestazione: lm[0]._intCau })
        if (lm?.[0]?._ibanDir) scegliConto('dir', { iban: lm[0]._ibanDir, banca: lm[0]._bancaDir, intestazione: lm[0]._intDir })
        if (lm) setLotti(lm)
        if (av.lotti_ids?.length)     { setLottiDbSel(av.lotti_ids); setLottiMode('db') }
        if (!copia) setAvvisoId(av.id)
      } else {
        setTestoOfferta(TESTO_OFFERTA_DEFAULT)
      }
    }
    load()
  }, [proc.id])

  // Carica lotti dal DB quando si passa a modalità DB
  useEffect(() => {
    if (lottiMode !== 'db') return
    const load = async () => {
      setLoadingLotti(true)
      // Carica lotti con articoli collegati
      const { data: lottiRaw } = await supabase
        .from('lotti')
        .select('*, lotti_articoli(articolo_id)')
        .eq('proc_id', proc.id)
        .order('numero')
      if (!lottiRaw) { setLoadingLotti(false); return }
      // Per ogni lotto carica i dati degli articoli
      const lottiConArticoli = await Promise.all(lottiRaw.map(async (l0) => {
        const f = prezziFissi.current[l0.id], l = f ? { ...l0, prezzo_base: f.base, offerta_minima: f.minima, rilancio_min: f.rilancio } : l0
        const ids = (l.lotti_articoli || []).map(la => la.articolo_id)
        if (ids.length === 0) return { ...l, articoli: [] }
        const { data: arts } = await supabase
          .from('articoli')
          .select('*')
          .in('id', ids)
          .order('sort_order', { ascending: true })
        return { ...l, articoli: arts || [] }
      }))
      setLottiDb(lottiConArticoli)
      const allIds = lottiConArticoli.map(l => l.id)
      // Riaprendo una bozza si mantiene la scelta dei lotti salvata
      setLottiDbSel(prev => { const ok = prev.filter(id => allIds.includes(id)); return ok.length ? ok : allIds })
      // Calcola prezzo base come somma dei prezzi base dei lotti
      const totale = lottiConArticoli.reduce((s, l) => {
        const v = numIt(l.prezzo_base) || 0
        return s + v
      }, 0)
      if (totale > 0) {
        const fmtVal = toItStr(totale)
        setPrezzoBase_(fmtVal)
        save('prezzoBase', fmtVal)
        // Calcola offerta minima se c'è abbattimento
        const abbPct = parseFloat(abbattimento) || 0
        if (abbPct > 0) {
          const offMin = toItStr(totale * (1 - abbPct/100))
          setOffertaMinima_(offMin)
          save('offertaMinima', offMin)
        }
      }
      setLoadingLotti(false)
    }
    load()
  }, [lottiMode, proc.id])

  // Ricalcola prezzo base quando cambiano i lotti selezionati
  useEffect(() => {
    if (lottiMode !== 'db' || lottiDb.length === 0) return
    const selezionati = lottiDb.filter(l => lottiDbSel.includes(l.id))
    const totale = selezionati.reduce((s, l) => {
      const v = numIt(l.prezzo_base) || 0
      return s + v
    }, 0)
    if (totale > 0) {
      const fmtVal = toItStr(totale)
      setPrezzoBase_(fmtVal)
      save('prezzoBase', fmtVal)
      const abbPct = parseFloat(abbattimento) || 0
      if (abbPct > 0) {
        const offMin = toItStr(totale * (1 - abbPct/100))
        setOffertaMinima_(offMin)
        save('offertaMinima', offMin)
      }
    }
  }, [lottiDbSel, lottiMode])

  // useCallback evita che la funzione cambi identità ad ogni render → LottoRow non si rimonta
  const handleLottoChange = useCallback((idx, field, val) => {
    setLotti(ls => ls.map((x, j) => j === idx ? {...x, [field]: val} : x))
  }, [])

  const handleLottoRemove = useCallback((idx) => {
    setLotti(ls => ls.filter((_, j) => j !== idx))
  }, [])

  // Lotti effettivi da passare a genAvviso
  const lottiEffettivi = lottiMode === 'db'
    ? lottiDb.filter(l => lottiDbSel.includes(l.id)).map(l => ({
        etichetta: l.numero ? 'Lotto ' + l.numero : '',
        nome: l.nome || '',
        descrizione: l.descrizione || '',
        articoli: l.articoli || [],
        qta: 1,
        base: l.prezzo_base || '',
        offertaMinima: l.offerta_minima || '',
        rilancio: l.rilancio_min || '',
      }))
    : lotti

  // Restituisce l'id dell'avviso salvato, oppure null se il salvataggio non riesce
  const salvaBozza = async () => {
    setSaving(true)
    try {
      // Helper: stringa vuota → null (Supabase rifiuta "" per colonne DATE/BOOLEAN)
      const nn = (v) => (v === '' || v === undefined) ? null : v
      const payload = {
        proc_id: proc.id, modalita: tipoAsta, tipo_bene: tipoBene,
        n_esperimento: nn(nEsperimento), data_asta: nn(dataAsta), ora_asta: nn(oraAsta),
        data_avviso: nn(dataTermine), durata_rilancio: nn(durataRilancio),
        prezzo_base: nn(prezzoBase), offerta_minima: nn(offertaMinima),
        abbattimento: nn(abbattimento), rilancio_min: nn(rilancioMin),
        cauz_default: nn(cauzione), diritti_default: nn(dirittiAsta), termine_saldo: nn(termSaldo),
        iban: nn(ibanProcedura), intestaz_cc: nn(intestazioneProcedura),
        saldo_commiss: saldoGestoreCommiss, iban_commiss: nn(ibanCommissionario),
        banca_commiss: nn(bancaCommissionario), intest_commiss: nn(intestCommissionario),
        referente: nn(referente), note_finali: nn(noteFinali),
        offerta_irrev: offertaIrrevocabile,
        offerta_irrev_data: nn(offertaIrrevData),
        offerta_irrev_importo: nn(offertaIrrevImporto),
        testo_avvisa: nn(testoOfferta),
        lotti_manual: JSON.stringify(lotti.map((l, i) => i === 0 ? { ...l, _termineOfferte: termineOfferte, _oraOfferte: oraOfferte, _oraTermine: oraTermine, _ibanCau: ibanCauzione, _bancaCau: bancaCauzione, _intCau: intestCauzione, _ibanDir: ibanDiritti, _bancaDir: bancaDiritti, _intDir: intestDiritti } : l)), lotti_ids: lottiDbSel,
        status: 'bozza',
      }
      let res
      if (avvisoId) {
        res = await supabase.from('avvisi').update(payload).eq('id', avvisoId).select('id').single()
      } else {
        res = await supabase.from('avvisi').insert(payload).select('id').single()
        if (res.data?.id) setAvvisoId(res.data.id)
      }
      if (res.error) {
        console.error('Supabase error dettaglio:', JSON.stringify(res.error))
        throw new Error(res.error.message + ' | code: ' + res.error.code + ' | details: ' + res.error.details + ' | hint: ' + res.error.hint)
      }
      notify('Bozza salvata', 'ok')
      return res.data?.id || avvisoId
    } catch(e) { console.error('salvaBozza exception:', e); notify('Errore: '+e.message, 'err'); return null }
    finally { setSaving(false) }
  }
  const salvaTestoAvvisa = salvaBozza

  const genera = async () => {
    if (isAsincrona) {
      const ini = dataAsta + 'T' + (oraAsta || '12:00'), fin = dataTermine + 'T' + (oraTermine || '12:00'), off = termineOfferte ? termineOfferte + 'T' + (oraOfferte || '12:00') : ''
      const err = !dataAsta || !dataTermine ? 'Completa le date di inizio e fine asta' : fin <= ini ? 'La fine dell\'asta deve essere dopo l\'inizio: controlla Date e orari' : !off ? 'Inserisci il termine di presentazione delle offerte' : off > fin ? 'Il termine delle offerte deve precedere la fine dell\'asta' : ''
      if (err) { setOpenCards(c => ({ ...c, date: true })); notify(err, 'warn', 6000); return }
    }
    setGen(true)
    try {
      // L'avviso generato resta sempre salvato: da lì partono pubblicazione ed esperimenti successivi
      const idSalvato = await salvaBozza()
      const logo = localStorage.getItem('ip_logo') || null
      const blob = await genAvviso(proc, lottiEffettivi, {
        tipoAsta, tipoBene, nEsperimento, dataAsta, oraAsta, dataTermine, oraTermine,
        durataRilancio, termineOfferte, oraOfferte,
        prezzoBase, offertaMinima, abbattimento, rilancioMin, cauzione, dirittiAsta,
        termSaldo, ibanProcedura, intestazioneProcedura,
        saldoGestoreCommiss, ibanCommissionario, bancaCommissionario, intestCommissionario,
        ibanCauzione, bancaCauzione, intestCauzione, ibanDiritti, bancaDiritti, intestDiritti,
        referente, noteFinali,
        offertaIrrevocabile, offertaIrrevData, offertaIrrevImporto, testoOfferta,
      }, logo)
      const nome = 'Avviso_Vendita_'+(proc.nome||'').replace(/\s+/g,'_')+'.docx'
      const url  = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href=url; a.download=nome
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(()=>URL.revokeObjectURL(url),3000)
      notify(idSalvato ? 'Avviso di vendita generato' : 'Avviso generato, ma NON salvato nel database', idSalvato ? 'ok' : 'warn')
      onClose()
      if (idSalvato && ['asincrona_amag','sincrona_amag'].includes(tipoAsta) && lottiMode === 'db') onGenerato?.(idSalvato)
    } catch(e) { notify('Errore: '+e.message, 'err') }
    finally { setGen(false) }
  }

  // Inp definito FUORI dalla funzione (sopra) sarebbe ideale, ma qui usiamo
  // un componente inline semplice con setter diretto — ok perché i setter
  // di useState hanno identità stabile, quindi non causano re-mount


  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>

      {/* Modalità + Tipo bene + Esperimento */}
      <div className="card">
        <div className="card-header" style={{cursor:'pointer'}} onClick={()=>toggleCard('modalita')}>
          <div className="card-title">📋 Modalità di vendita</div>
          <span style={{fontSize:11,color:'var(--text3)'}}>{openCards.modalita ? '▲' : '▼'}</span>
        </div>
        {openCards.modalita && (<div className="card-body">
          <div className="form-grid">
            <div className="form-col-full form-group">
              <label className="form-label">Tipo di vendita</label>
              <select className="form-input" value={tipoAsta} onChange={e=>{setTipoAsta(e.target.value);save('tipoAsta',e.target.value)}}>
                {TIPI_ASTA.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Tipo di bene</label>
              <select className="form-input" value={tipoBene} onChange={e=>{setTipoBene(e.target.value);save('tipoBene',e.target.value)}}>
                <option value="mobile">Beni mobili</option>
                <option value="immobile">Beni immobili</option>
              </select>
            </div>
            <Inp label="N° esperimento di vendita" val={nEsperimento} set={(v)=>{setNEsperimento(v);save('nEsperimento',v)}} placeholder="Es: 1" />
          </div>
        </div>
      )}
      </div>

      {/* Offerta irrevocabile */}
      <div className="card">
        <div className="card-header" style={{cursor:'pointer'}} onClick={()=>toggleCard('offerta')}>
          <div className="card-title">📩 Offerta irrevocabile pre-asta</div>
          <span style={{fontSize:11,color:'var(--text3)'}}>{openCards.offerta ? '▲' : '▼'}</span>
        </div>
        {openCards.offerta && (
          <div style={{padding:'0 20px 16px'}}>
            <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontSize:13,fontWeight:'normal'}}>
              <input type="checkbox" checked={offertaIrrevocabile} onChange={e=>{setOffertaIrrevocabile(e.target.checked);save('offertaIrrevocabile',e.target.checked)}} />
              È stata ricevuta un&apos;offerta irrevocabile cauzionata prima dell&apos;asta
            </label>
        {offertaIrrevocabile && (
          <div className="card-body" style={{display:'flex',flexDirection:'column',gap:12}}>
            <div className="form-grid">
              <div className="form-group">
                <label className="form-label">Data ricezione offerta irrevocabile</label>
                <div style={{display:'flex',gap:6}}>
                  <input className="form-input" value={offertaIrrevGg} onChange={e=>{setOffertaIrrevGg(e.target.value);save('offertaIrrevGg',e.target.value)}}
                    placeholder="GG" maxLength={2} style={{width:56,textAlign:'center'}} />
                  <input className="form-input" value={offertaIrrevMm} onChange={e=>{setOffertaIrrevMm(e.target.value);save('offertaIrrevMm',e.target.value)}}
                    placeholder="MM" maxLength={2} style={{width:56,textAlign:'center'}} />
                  <input className="form-input" value={offertaIrrevAa} onChange={e=>{setOffertaIrrevAa(e.target.value);save('offertaIrrevAa',e.target.value)}}
                    placeholder="AAAA" maxLength={4} style={{width:72,textAlign:'center'}} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Importo offerta irrevocabile (€)</label>
                <div style={{position:'relative'}}>
                  <input className="form-input" value={offertaIrrevImporto}
                    onChange={e=>{setOffertaIrrevImporto(e.target.value);save('offertaIrrevImporto',e.target.value)}}
                    placeholder="Es: 50.000,00" style={{paddingLeft:28}} />
                  <span style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'var(--text3)',fontSize:13,pointerEvents:'none'}}>€</span>
                </div>
              </div>
            </div>
            <div className="form-group form-col-full">
              <label className="form-label">
                Testo paragrafo AVVISA
                <span style={{fontWeight:400,color:'var(--text3)',marginLeft:6,fontSize:11}}>(personalizzabile — salvato nel database)</span>
              </label>
              <textarea
                className="form-input"
                value={testoOfferta}
                onChange={e=>{setTestoOfferta(e.target.value);save('testoOfferta',e.target.value)}}
                rows={5}
                style={{fontFamily:'inherit',fontSize:13,lineHeight:1.6}}
              />
              <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
                Il testo inizia automaticamente con <b>AVVISA</b> (in grassetto) nel documento finale.
              </div>
            </div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <button className="btn btn-ghost btn-sm" onClick={()=>setTestoOfferta(mkTestoOfferta(offertaIrrevData, offertaIrrevImporto))}>
                ↺ Ripristina testo predefinito
              </button>
              <button className="btn btn-ghost btn-sm" onClick={salvaTestoAvvisa} disabled={savingTesto}>
                💾 {savingTesto ? 'Salvataggio…' : 'Salva testo nel database'}
              </button>
            </div>
          </div>
        )}
          </div>
        )}
      </div>

      {/* Lotti */}
      <div className="card">
        <div className="card-header" style={{cursor:'pointer'}} onClick={()=>toggleCard('lotti')}>
          <div className="card-title">📦 Lotti in vendita</div>
          <div style={{display:'flex',gap:6}}>
            <button className="btn btn-ghost btn-sm" style={{fontWeight: lottiMode==='manual'?700:'normal'}}
              onClick={()=>setLottiMode('manual')}>✏️ Manuale</button>
            <button className="btn btn-ghost btn-sm" style={{fontWeight: lottiMode==='db'?700:'normal'}}
              onClick={()=>setLottiMode('db')}>🗄 Da procedura</button>
          </div>
        </div>
        {openCards.lotti && (<div className="card-body" style={{display:'flex',flexDirection:'column',gap:12}}>
          {lottiMode === 'manual' ? (<>
            {lotti.map((l,i) => (
              <LottoRow key={i} lotto={l} idx={i} total={lotti.length}
                onChange={handleLottoChange} onRemove={() => handleLottoRemove(i)} />
            ))}
            <button className="btn btn-ghost btn-sm" style={{alignSelf:'flex-start'}}
              onClick={()=>setLotti(l=>[...l,{desc:'',qta:1,base:'',offertaMinima:'',rilancio:''}])}>
              <Plus size={13}/> Aggiungi lotto
            </button>
          </>) : loadingLotti ? (
            <div style={{textAlign:'center',padding:20,color:'var(--text3)'}}>Caricamento lotti…</div>
          ) : lottiDb.length === 0 ? (
            <div style={{textAlign:'center',padding:20,color:'var(--text3)'}}>Nessun lotto trovato per questa procedura</div>
          ) : (
            <div style={{display:'flex',flexDirection:'column',gap:8}}>
              <div style={{fontSize:12,color:'var(--text3)',marginBottom:4}}>
                Seleziona i lotti da includere nell&apos;avviso. I prezzi non compilati useranno i valori globali sotto.
              </div>
              {lottiDb.map(l => (
                <label key={l.id} style={{display:'flex',alignItems:'flex-start',gap:10,background:'var(--bg2)',borderRadius:8,padding:'10px 14px',cursor:'pointer'}}>
                  <input type="checkbox" style={{marginTop:2}} checked={lottiDbSel.includes(l.id)}
                    onChange={e => setLottiDbSel(s => e.target.checked ? [...s,l.id] : s.filter(x=>x!==l.id))} />
                  <div style={{flex:1}}>
                    <div style={{fontWeight:600,fontSize:13}}>Lotto {l.numero} — {l.nome||l.descrizione||'—'}</div>
                    {l.descrizione && l.nome && <div style={{fontSize:12,color:'var(--text3)',marginTop:2}}>{l.descrizione}</div>}
                    <div style={{display:'flex',gap:16,marginTop:6,fontSize:12,flexWrap:'wrap'}}>
                      {l.prezzo_base    && <span>Base: <b>€ {l.prezzo_base}</b></span>}
                      {l.offerta_minima && <span>Min: <b>€ {l.offerta_minima}</b></span>}
                      {l.rilancio_min   && <span>Rilancio: <b>€ {l.rilancio_min}</b></span>}
                    </div>
                  </div>
                </label>
              ))}
              <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
                I prezzi non presenti nei lotti verranno sostituiti dai valori globali inseriti nella sezione Prezzi.
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Prezzi globali */}
      <div className="card">
        <div className="card-header" style={{cursor:'pointer'}} onClick={()=>toggleCard('prezzi')}>
          <div className="card-title">💶 Prezzi e condizioni</div>
          <span style={{fontSize:11,color:'var(--text3)'}}>{openCards.prezzi ? '▲' : '▼'}</span>
        </div>
        {openCards.prezzi && (<div className="card-body">
          <div className="form-grid">
            <InpEur label="Prezzo base (€)" val={prezzoBase} set={(v) => {
              setPrezzoBase(v)
              const base = parseFloat((v||'').replace(/\./g,'').replace(',','.')) || 0
              const pct  = Number(abbattimento) || 0
              if (base > 0 && pct > 0) setOffertaMinima(toItStr(base*(1-pct/100)))
              else setOffertaMinima('')
            }} />
            <div className="form-group">
              <label className="form-label">Abbattimento (%)</label>
              <input className="form-input" value={abbattimento ?? ''} onChange={e => {
                setAbbattimento(e.target.value)
                const base = parseFloat((prezzoBase||'').replace(/\./g,'').replace(',','.')) || 0
                const pct  = Number(e.target.value) || 0
                if (base > 0 && pct > 0) setOffertaMinima(toItStr(base*(1-pct/100)))
                else setOffertaMinima('')
              }} placeholder="Es: 25" />
            </div>
            <InpEur label="Offerta minima ammissibile (€)" val={offertaMinima} set={setOffertaMinima} placeholder="Vuoto = uguale al prezzo base" />
            <InpEur label="Rilancio minimo (€)" val={rilancioMin} set={(v)=>{setRilancioMin(v);save('rilancioMin',v)}} placeholder="Es: 250,00" />
            <Inp label="Deposito cauzionale (%)" val={cauzione} set={(v)=>{setCauzione(v);save('cauzione',v)}} placeholder="10" />
            <Inp label="Diritti d'asta (%)" val={dirittiAsta} set={(v)=>{setDirittiAsta(v);save('dirittiAsta',v)}} placeholder="2" />
            <Inp label="Termine saldo prezzo (giorni)" val={termSaldo} set={setTermSaldo} placeholder="120 (PVP) / 30 (AsteMagazine)" />
            {/* Conti del commissionario per cauzioni e diritti d'asta */}
            <ContoSel label="Conto per le cauzioni" conti={contiCommiss} iban={ibanCauzione} banca={bancaCauzione}
              onPick={cc=>scegliConto('cau', cc)} />
            <ContoSel label="Conto per i diritti d'asta" conti={contiCommiss} iban={ibanDiritti} banca={bancaDiritti}
              onPick={cc=>scegliConto('dir', cc)} />
            {/* Toggle commissionario saldo */}
            <div className="form-group form-col-full" style={{display:'flex',alignItems:'center',gap:12,padding:'4px 0'}}>
              <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontSize:13}}>
                <input type="checkbox" checked={saldoGestoreCommiss} onChange={e=>{setSaldoGestoreCommiss(e.target.checked);save('saldoGestoreCommiss',e.target.checked)}}
                  style={{width:16,height:16,cursor:'pointer'}}/>
                <span>Saldo gestito dal Commissionario <span style={{color:'var(--text3)'}}>(il saldo prezzo si versa sul conto del commissionario, che lo gira poi alla procedura)</span></span>
              </label>
            </div>
            {!saldoGestoreCommiss && (
              <div className="form-group form-col-full">
                <label className="form-label">IBAN conto procedura (per saldo)</label>
                {(proc?.conti_cc||[]).length > 0 ? (
                  <>
                    <select className="form-input" value={manProc || (ibanProcedura && !(proc?.conti_cc||[]).some(c=>c.iban===ibanProcedura)) ? '__manual' : ibanProcedura}
                      onChange={e=>{const v=e.target.value==='__manual'?'':e.target.value;setManProc(e.target.value==='__manual');setIbanProcedura(v);save('ibanProcedura',v)}}>
                      <option value="">— Seleziona IBAN procedura —</option>
                      {(proc?.conti_cc||[]).map((cc,i)=>(
                        <option key={i} value={cc.iban}>
                          {cc.iban}{cc.banca ? ' — '+cc.banca : ''}{cc.intestazione ? ' ('+cc.intestazione+')' : ''}
                        </option>
                      ))}
                      <option value="__manual">✏️ Inserisci manualmente…</option>
                    </select>
                    {(manProc || (ibanProcedura && !(proc?.conti_cc||[]).some(c=>c.iban===ibanProcedura))) && (
                      <input className="form-input" value={ibanProcedura} style={{marginTop:6,fontFamily:'monospace'}}
                        placeholder="IT00 X000 0000 0000 0000 0000 000"
                        onChange={e=>{setIbanProcedura(e.target.value);save('ibanProcedura',e.target.value)}} />
                    )}
                    <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
                      I conti procedura si gestiscono in <b>Procedura → Modifica → Conti correnti procedura</b>.
                    </div>
                  </>
                ) : (
                  <>
                    <input className="form-input" value={ibanProcedura} style={{fontFamily:'monospace'}}
                      onChange={e=>{setIbanProcedura(e.target.value);save('ibanProcedura',e.target.value)}}
                      placeholder="IT00 X000 0000 0000 0000 0000 000" />
                    <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
                      💡 Aggiungi conti correnti alla procedura (sezione <b>Modifica procedura</b>) per selezionarli rapidamente.
                    </div>
                  </>
                )}
              </div>
            )}
            {saldoGestoreCommiss && (
              <div className="form-group form-col-full">
                <label className="form-label">IBAN conto Commissionario (per saldo)</label>
                {contiCommiss.length > 0 ? (
                  <>
                    <select className="form-input" value={manComm || (ibanCommissionario && !contiCommiss.some(c=>c.iban===ibanCommissionario)) ? '__manual' : ibanCommissionario}
                      onChange={e=>{
                        setManComm(e.target.value === '__manual')
                        const val = e.target.value === '__manual' ? '' : e.target.value
                        const cc = contiCommiss.find(x=>x.iban===val)
                        scegliConto('saldo', cc || { iban: val })
                      }}>
                      <option value="">— Seleziona IBAN commissionario —</option>
                      {contiCommiss.map((cc,i)=>(
                        <option key={i} value={cc.iban}>
                          {cc.iban}{cc.banca ? ' — '+cc.banca : ''}{cc.intestazione ? ' ('+cc.intestazione+')' : ''}{cc.uso==='cauzioni' ? ' · conto cauzioni' : cc.uso==='diritti' ? ' · conto diritti' : ''}
                        </option>
                      ))}
                      <option value="__manual">✏️ Inserisci manualmente…</option>
                    </select>
                    {(manComm || (ibanCommissionario && !contiCommiss.some(c=>c.iban===ibanCommissionario))) && (
                      <input className="form-input" value={ibanCommissionario} style={{marginTop:6,fontFamily:'monospace'}}
                        placeholder="IT00 X000 0000 0000 0000 0000 000"
                        onChange={e=>{setIbanCommissionario(e.target.value);save('ibanCommissionario',e.target.value)}} />
                    )}
                    <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
                      I conti commissionario si configurano in <b>Impostazioni → Studio / Logo</b>.
                    </div>
                  </>
                ) : (
                  <>
                    <input className="form-input" value={ibanCommissionario} style={{fontFamily:'monospace'}}
                      onChange={e=>{setIbanCommissionario(e.target.value);save('ibanCommissionario',e.target.value)}}
                      placeholder="IT00 X000 0000 0000 0000 0000 000" />
                    <div style={{fontSize:11,color:'var(--text3)',marginTop:4}}>
                      💡 Configura i conti commissionario in <b>Impostazioni → Studio / Logo</b> per selezionarli rapidamente.
                    </div>
                  </>
                )}
              </div>
            )}
            <Inp label="Intestazione conto procedura" val={intestazioneProcedura} set={(v)=>{setIntestazioneProcedura(v);save('intestazioneProcedura',v)}} placeholder="Es: Liquidazione Giudiziale Rossi S.r.l." full />
          </div>
        </div>
      )}
      </div>

      {/* Date */}
      <div className="card">
        <div className="card-header" style={{cursor:'pointer'}} onClick={()=>toggleCard('date')}>
          <div className="card-title">📅 Date e orari</div>
          <span style={{fontSize:11,color:'var(--text3)'}}>{openCards.date ? '▲' : '▼'}</span>
        </div>
        {openCards.date && (<div className="card-body">
          <div className="form-grid">
            {/* ASINCRONA: data inizio + data fine */}
            {isAsincrona && (<>
              <Inp label="Data inizio asta" val={dataAsta} set={setDataAsta} type="date" />
              <Inp label="Ora inizio asta" val={oraAsta} set={setOraAsta} placeholder="12:00" />
              <Inp label="Data fine asta" val={dataTermine} set={setDataTermine} type="date" />
              <Inp label="Ora fine asta" val={oraTermine} set={setOraTermine} placeholder="12:00" />
              <Inp label="Termine presentazione offerte" val={termineOfferte} set={setTermineOfferte} type="date" />
              <Inp label="Ora termine offerte" val={oraOfferte} set={setOraOfferte} placeholder="12:00" />
              <Inp label="Extra time / Durata rilanci (minuti)" val={durataRilancio} set={(v)=>{setDurataRilancio(v);save('durataRilancio',v)}} placeholder="1" />
            </>)}
            {/* SINCRONA TELEMATICA: data/ora inizio + durata rilanci + termine offerte */}
            {isSincrona && !isMistaWiz && (<>
              <Inp label="Data asta" val={dataAsta} set={setDataAsta} type="date" />
              <Inp label="Ora inizio asta" val={oraAsta} set={setOraAsta} placeholder="12:00" />
              <Inp label="Termine presentazione offerte" val={termineOfferte} set={setTermineOfferte} type="date" />
              <Inp label="Ora termine offerte" val={oraTermine} set={setOraTermine} placeholder="12:00" />
              <Inp label="Durata rilanci (minuti)" val={durataRilancio} set={(v)=>{setDurataRilancio(v);save('durataRilancio',v)}} placeholder="1" />
            </>)}
            {/* SINCRONA MISTA: data/ora asta in presenza + termine offerte cartacee + durata rilanci */}
            {isMistaWiz && (<>
              <Inp label="Data asta in presenza" val={dataAsta} set={setDataAsta} type="date" />
              <Inp label="Ora inizio asta" val={oraAsta} set={setOraAsta} placeholder="12:00" />
              <Inp label="Termine offerte cartacee" val={termineOfferte} set={setTermineOfferte} type="date" />
              <Inp label="Ora termine offerte" val={oraTermine} set={setOraTermine} placeholder="12:00" />
              <div className="form-group" style={{gridColumn:'1/-1',fontSize:12,color:'var(--text3)',marginTop:-8}}>
                Le offerte cartacee devono pervenire entro l&apos;ora indicata del giorno selezionato
              </div>
              <Inp label="Durata rilanci (minuti)" val={durataRilancio} set={(v)=>{setDurataRilancio(v);save('durataRilancio',v)}} placeholder="1" />
            </>)}
          </div>
        </div>
      )}
      </div>

      {/* Contatti e note */}
      <div className="card">
        <div className="card-header" style={{cursor:'pointer'}} onClick={()=>toggleCard('contatti')}>
          <div className="card-title">📞 Contatti e note</div>
          <span style={{fontSize:11,color:'var(--text3)'}}>{openCards.contatti ? '▲' : '▼'}</span>
        </div>
        {openCards.contatti && (<div className="card-body">
          <div className="form-grid">
            <Inp label="Referente per informazioni e visite" val={referente} set={(v)=>{setReferente(v);save('referente',v)}} full />
            <div className="form-col-full form-group">
              <label className="form-label">Note finali (facoltativo)</label>
              <textarea className="form-input" value={noteFinali}
                onChange={e=>setNoteFinali(e.target.value)} rows={3}
                placeholder="Es: La vendita è soggetta all'imposta di registro..." />
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Azioni */}
      <div style={{display:'flex',justifyContent:'flex-end',gap:10,paddingBottom:24}}>
        <button className="btn btn-ghost" onClick={onClose}>Annulla</button>
        <button className="btn btn-secondary" onClick={salvaBozza} disabled={saving}>{saving ? 'Salvataggio...' : 'Salva bozza'}</button>
        <button className="btn btn-primary" onClick={genera} disabled={gen} style={{minWidth:260,justifyContent:'center'}}>
          <Download size={14}/> {gen?'Generazione\u2026':'Genera Avviso di Vendita (.docx)'}
        </button>
      </div>
    </div>
  )
}

// ─── Pagina principale ────────────────────────────────────────────────────────
export default function Aste() {
  const { currentProc, notify, resetWizardAste, profile } = useStore()
  const isAdmin = !!profile?.is_admin
  const [pubblicaId, setPubblicaId]   = useState(null)
  const [esito, setEsito]             = useState(null)   // { id, passo }
  const [showWizard, setShowWizard]   = useState(false)
  const [avvisi, setAvvisi]           = useState([])
  const [loadingAv, setLoadingAv]     = useState(false)
  const [editAvvisoId, setEditAvvisoId] = useState(null)
  const [sessione, setSessione]         = useState(0)    // ogni apertura riparte pulita: due avvisi non condividono i dati

  const loadAvvisi = async () => {
    if (!currentProc) return
    setLoadingAv(true)
    const { data, error } = await supabase.from('avvisi').select('id,modalita,tipo_bene,n_esperimento,data_asta,prezzo_base,status,lotti_ids,pubblicazione,ora_asta,data_avviso,lotti_manual,created_at,updated_at')
      .eq('proc_id', currentProc.id).order('updated_at', { ascending: false })
    if (error) notify('Avvisi non caricati: ' + error.message, 'err')
    setAvvisi(data || [])
    setLoadingAv(false)
  }

  useEffect(() => { loadAvvisi(); setShowWizard(false); setSessione(0); setPubblicaId(null); setEsito(null) }, [currentProc?.id])

  const apriNuovo = () => {
    resetWizardAste()
    setEditAvvisoId(null)
    setSessione(n => n + 1)
    setShowWizard(true)
  }

  const apriModifica = (av) => {
    // Riaprendo lo stesso avviso si ritrovano le modifiche non ancora salvate
    if (!sessione || av.id !== editAvvisoId) { resetWizardAste(); setEditAvvisoId(av.id); setSessione(n => n + 1) }
    setShowWizard(true)
  }

  const eliminaBozza = async (id) => {
    const p = avvisi.find(a => a.id === id)?.pubblicazione
    if (!confirm(p?.caricati && Object.keys(p.caricati).length ? 'Questo avviso è già caricato su AsteMagazine: eliminandolo qui, articoli e aste sul sito restano. Eliminare avviso e PDF archiviati?' : 'Eliminare questa bozza avviso?')) return
    const { error } = await supabase.from('avvisi').delete().eq('id', id)
    if (error) { notify('Avviso non eliminato: ' + error.message, 'err'); return }
    const file = [p?.avviso, ...(p?.altri || []), ...Object.values(p?.report || {})].map(x => x?.percorso).filter(Boolean)
    if (file.length) await supabase.storage.from('documenti-aste').remove(file)
    setAvvisi(av => av.filter(a => a.id !== id))
    notify('Bozza eliminata', 'ok')
  }

  const fmtModalita = (m) => ({
    asincrona_pvp: 'Asincrona PVP', sincrona_pvp: 'Sincrona PVP',
    sincrona_amag: 'Sincrona AsteMagazine', asincrona_amag: 'Asincrona AsteMagazine',
    mista: 'Sincrona Mista'
  }[m] || m || '—')

  if (!currentProc) return (
    <>
      <Topbar title="Aste e Vendite" subtitle="Seleziona una procedura" />
      <div style={{flex:1,overflowY:'auto',padding:24}}>
        <Empty icon="⚖️" title="Nessuna procedura selezionata"
          sub="Seleziona una procedura dalla sezione Procedure per generare gli avvisi di vendita" />
      </div>
    </>
  )

  return (
    <>
      <Topbar title="Aste e Vendite" subtitle={currentProc.nome||''} actions={
        <button className="btn btn-primary btn-sm" onClick={apriNuovo}>
          <Plus size={14}/> Nuovo avviso
        </button>
      }/>
      <div style={{flex:1,overflowY:'auto',padding:24}}>
        <div style={{maxWidth:900,margin:'0 auto',display:'flex',flexDirection:'column',gap:20}}>
          <div className="card">
            <div className="card-header"><div className="card-title">🏛 Procedura attiva</div></div>
            <div className="card-body">
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'6px 24px',fontSize:13}}>
                {[['Procedura',currentProc.nome],['Tipo',currentProc.tipo],
                  ['N. R.G.',(currentProc.num||'')+(currentProc.anno?'/'+currentProc.anno:'')],
                  ['Tribunale',currentProc.tribunale],['Giudice',currentProc.giudice],
                  ['Curatore',currentProc.curatore]].map(([l,v])=>(
                  <div key={l} style={{display:'flex',gap:8}}>
                    <span style={{color:'var(--text3)',minWidth:110}}>{l}</span>
                    <span style={{fontWeight:500}}>{v||'\u2014'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Elenco avvisi salvati */}
          <div className="card">
            <div className="card-header">
              <div className="card-title">📋 Avvisi di vendita salvati</div>
              <button className="btn btn-ghost btn-sm" onClick={loadAvvisi}>↻ Aggiorna</button>
            </div>
            <div className="card-body" style={{padding:0}}>
              {loadingAv ? (
                <div style={{padding:24,textAlign:'center',color:'var(--text3)'}}>Caricamento…</div>
              ) : avvisi.length === 0 ? (
                <div style={{padding:24,textAlign:'center',color:'var(--text3)',fontSize:13}}>
                  Nessun avviso salvato per questa procedura.<br/>
                  <span style={{fontSize:12}}>Clicca "Nuovo avviso" per crearne uno.</span>
                </div>
              ) : (
                <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
                  <thead>
                    <tr style={{borderBottom:'1px solid var(--border)',background:'var(--bg)'}}>
                      {['Modalità','Tipo bene','Esperimento','Data asta','Prezzo base','Stato',''].map(h=>(
                        <th key={h} style={{padding:'8px 16px',textAlign:'left',fontWeight:600,fontSize:11,color:'var(--text3)',textTransform:'uppercase'}}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {avvisi.map(av => (
                      <tr key={av.id} style={{borderBottom:'1px solid var(--border)'}}
                        onMouseEnter={e=>e.currentTarget.style.background='var(--bg)'}
                        onMouseLeave={e=>e.currentTarget.style.background=''}>
                        <td style={{padding:'10px 16px',fontWeight:500}}>{fmtModalita(av.modalita)}</td>
                        <td style={{padding:'10px 16px',color:'var(--text2)'}}>{av.tipo_bene==='immobile'?'Immobili':'Mobili'}</td>
                        <td style={{padding:'10px 16px',color:'var(--text2)'}}>{av.n_esperimento ? av.n_esperimento+'°' : '—'}</td>
                        <td style={{padding:'10px 16px',color:'var(--text2)'}}>{av.data_asta ? new Date(av.data_asta).toLocaleDateString('it-IT') : '—'}</td>
                        <td style={{padding:'10px 16px',color:'var(--text2)'}}>{av.prezzo_base ? '€ '+av.prezzo_base : '—'}</td>
                        <td style={{padding:'10px 16px'}}>
                          <span style={{fontSize:11,padding:'2px 8px',borderRadius:99,fontWeight:600,
                            background: av.status==='pubblicato' ? 'rgba(0,200,100,0.15)' : 'rgba(255,180,0,0.15)',
                            color: av.status==='pubblicato' ? 'var(--accent-g)' : '#f5a623'}}>
                            {av.status||'bozza'}
                          </span>
                          {riepilogoEsito(av) && <div style={{fontSize:12,marginTop:4,fontWeight:600}}>{riepilogoEsito(av).testo}</div>}
                          {isAdmin && ['asincrona_amag','sincrona_amag'].includes(av.modalita) && !riepilogoEsito(av) && (() => {
                            const tot = (av.lotti_ids || []).length, n = (av.lotti_ids || []).filter(i => av.pubblicazione?.caricati?.[i]).length
                            return <div style={{fontSize:12,marginTop:4,color: n && n === tot ? 'var(--accent-g)' : 'var(--text2)'}}>{n ? `AsteMagazine: ${n} di ${tot} ${tot === 1 ? 'lotto' : 'lotti'}` : 'AsteMagazine: da pubblicare'}</div>
                          })()}
                        </td>
                        <td style={{padding:'10px 16px'}}>
                          <div style={{display:'flex',gap:6,justifyContent:'flex-end',flexWrap:'wrap'}}>
                            {isAdmin && ['asincrona_amag','sincrona_amag'].includes(av.modalita) && !riepilogoEsito(av) && (
                              <button className="btn btn-primary btn-sm" onClick={()=>setPubblicaId(av.id)}>Pubblica su AsteMagazine</button>
                            )}
                            {riepilogoEsito(av)?.deserti > 0 && (
                              <button className="btn btn-primary btn-sm" onClick={()=>setEsito({ id: av.id, passo: 'nuovo' })}>Nuovo esperimento</button>
                            )}
                            {fineGara(av) && new Date(fineGara(av)) <= new Date() && (
                              <button className="btn btn-ghost btn-sm" onClick={()=>setEsito({ id: av.id, passo: 'esito' })}>{riepilogoEsito(av) ? 'Modifica esito' : 'Inserisci esito'}</button>
                            )}
                            <button className="btn btn-ghost btn-sm" onClick={()=>apriModifica(av)}
                              title="Modifica e genera">✏️ Modifica</button>
                            <button className="btn btn-ghost btn-sm" style={{color:'var(--accent-r)'}}
                              onClick={()=>eliminaBozza(av.id)} title="Elimina">🗑</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Overlay modale — WizardAvviso SEMPRE montato, nascosto con visibility */}
      <div style={{
        position:'fixed', inset:0, zIndex:100,
        display: showWizard ? 'flex' : 'none',
        alignItems:'center', justifyContent:'center',
        background:'rgba(0,0,0,0.75)', padding:24
      }} onClick={e => { if (e.target === e.currentTarget) setShowWizard(false) }}>
        <div style={{
          background:'var(--bg2)', border:'1px solid var(--border)',
          borderRadius:'var(--radius-lg)', width:'100%', maxWidth:920,
          maxHeight:'92vh', display:'flex', flexDirection:'column',
          boxShadow:'var(--shadow)'
        }}>
          <div style={{padding:'18px 24px',borderBottom:'1px solid var(--border)',
            display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
            <div style={{fontSize:15,fontWeight:600}}>Genera Avviso di Vendita</div>
            <button onClick={()=>setShowWizard(false)} style={{background:'none',border:'none',
              color:'var(--text2)',fontSize:22,cursor:'pointer',lineHeight:1,padding:'2px 6px'}}>×</button>
          </div>
          <div style={{flex:1,overflowY:'auto',padding:24}}>
            {sessione > 0 && <WizardAvviso key={currentProc.id + '-' + sessione} proc={currentProc} onClose={()=>{ setShowWizard(false); loadAvvisi() }} onGenerato={(id) => { if (isAdmin) setPubblicaId(id) }} notify={notify} initialAvvisoId={editAvvisoId} />}
          </div>
        </div>
      </div>
      {esito && <EsitoAsta key={esito.id + esito.passo} avvisoId={esito.id} passo={esito.passo} proc={currentProc} onClose={()=>{ setEsito(null); loadAvvisi() }}
        onCreato={(id)=>{ setEsito(null); loadAvvisi(); apriModifica({ id }) }} />}
      {isAdmin && pubblicaId && <AsteMagazine key={pubblicaId} avvisoId={pubblicaId} proc={currentProc} onClose={()=>{ setPubblicaId(null); loadAvvisi() }}
        onAggiornato={()=>{ setSessione(0); setEditAvvisoId(null) }}
        onModifica={()=>{ const id = pubblicaId; setPubblicaId(null); apriModifica({ id }) }} />}
    </>
  )
}
