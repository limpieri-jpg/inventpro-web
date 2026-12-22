/* InventPro → AsteMagazine. Si avvia da solo con il modulo PrestaShop "inventpro" (vedi modulo-prestashop),
   oppure dal pulsante nei preferiti, dentro il pannello di astemagazine.com aperto da InventPro. Usa la sessione già attiva: nessuna password viene letta o salvata.
   Articoli e aste vengono sempre creati NON attivi. */
(() => {
  const APP = 'https://limpieri-jpg.github.io'
  const AUTO = window.__ipAmagAuto === true; delete window.__ipAmagAuto      // avviato dal modulo: resta invisibile finché InventPro non risponde
  if (!/^(www\.)?astemagazine\.com$/.test(location.hostname)) { if (AUTO) return; alert('Usa questo pulsante dentro il pannello di amministrazione di astemagazine.com.'); return }
  document.getElementById('ip-amag')?.remove()
  window.__ipAmagStop?.()

  const link = (c) => [...document.querySelectorAll('a[href]')].find(a => a.href.includes('controller=' + c + '&'))?.href
    .split('#')[0].replace(/&(add\w+|update\w+|delete\w+|id_\w+|configure|conf|key_tab|action)(=[^&]*)?/g, '')
  const PROD = link('AdminProducts'), ASTE = link('AdminCogAuctions'), ALLEG = link('AdminAttachments'), MODULI = link('AdminModules')

  const host = document.createElement('div'); host.id = 'ip-amag'
  const root = host.attachShadow({ mode: 'open' }); if (!AUTO) document.body.appendChild(host)
  // In automatico il riquadro non si ripresenta, cambiando pagina, dopo che è stato chiuso o ha finito
  let giro = null
  const K = 'ip_amag_chiuso', chiuso = (g) => { try { return !!g && sessionStorage.getItem(K) === String(g) } catch { return false } }
  const segnaChiuso = () => { if (AUTO && giro) try { sessionStorage.setItem(K, String(giro)) } catch {} }
  root.innerHTML = `<style>
    :host{all:initial} *{box-sizing:border-box;font-family:Arial,sans-serif}
    .b{position:fixed;top:16px;right:16px;width:min(460px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;z-index:2147483000;background:#fff;color:#1b2733;border:1px solid #b8c4d0;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.3);padding:16px;font-size:14px;line-height:1.4}
    h2{font-size:16px;margin:0 28px 8px 0} label{display:block;font-weight:bold;margin:10px 0 4px} select,input[type=text]{width:100%;padding:7px;border:1px solid #9aa8b6;border-radius:6px;font-size:14px;background:#fff;color:#1b2733}
    .l{border-top:1px solid #dde4ea;padding:8px 0;display:flex;gap:8px;align-items:flex-start} .l div{flex:1} .s{color:#4d5d6c;font-size:13px} .ok{color:#17693a} .err{color:#a51d1d} .av{color:#8a5200}
    button{cursor:pointer;border:0;border-radius:6px;padding:10px 14px;font-size:14px;font-weight:bold;background:#1a3a5c;color:#fff;margin-top:12px;width:100%} button:disabled{opacity:.5;cursor:default}
    details{margin:8px 0;border:1px solid #cfd8e0;border-radius:6px;padding:8px 10px} summary{cursor:pointer;font-weight:bold;color:#0b57a4}
    .x{position:absolute;top:10px;right:10px;width:auto;margin:0;padding:2px 9px;background:#eef2f5;color:#1b2733;font-size:18px} a{color:#0b57a4}</style>
    <div class="b" role="dialog" aria-label="Carica lotti da InventPro"><button class="x" aria-label="Chiudi">×</button><h2>Carica lotti da InventPro</h2><div id="c"></div></div>`
  const c = root.getElementById('c')
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e }
  const dire = (t, cls) => { c.replaceChildren(el('p', t, cls)) }

  let finito = false, inCorso = false, lotti = null
  const attese = {}
  const ascolta = (e) => {
    if (e.origin !== APP || e.source !== window.opener || !e.data) return
    if (e.data.tipo === 'ip-amag-lotti' && !lotti) {
      if (AUTO && chiuso(e.data.giro)) return
      giro = e.data.giro; lotti = e.data.lotti; if (!host.isConnected) document.body.appendChild(host)
      mostra().catch(er => dire('Errore: ' + er.message, 'err')) }
    if (e.data.tipo === 'ip-amag-foto') { attese[e.data.id]?.(e.data); delete attese[e.data.id] }
  }
  window.addEventListener('message', ascolta)
  const avvisaUscita = (e) => { if (inCorso) { e.preventDefault(); e.returnValue = '' } }
  window.addEventListener('beforeunload', avvisaUscita)
  window.__ipAmagStop = () => { finito = true; window.removeEventListener('message', ascolta); window.removeEventListener('beforeunload', avvisaUscita) }
  root.querySelector('.x').onclick = () => { if (inCorso) return; segnaChiuso(); window.__ipAmagStop(); host.remove() }

  if (AUTO && (!PROD || !ASTE || !ALLEG || !window.opener)) { window.__ipAmagStop(); return }
  if (!PROD || !ASTE || !ALLEG) { dire('Accedi prima al pannello di astemagazine, poi premi di nuovo il pulsante.', 'err'); return }
  if (!window.opener) { dire('Questa scheda non è stata aperta da InventPro. In InventPro completa "Prepara per AsteMagazine" e premi "Apri astemagazine": si apre una nuova scheda, ed è lì che va premuto questo pulsante.', 'err'); return }

  const invia = (m) => window.opener?.postMessage(m, APP)
  dire('Attendo i lotti da InventPro…')
  invia({ tipo: 'ip-amag-pronto', modulo: AUTO })
  setTimeout(() => { if (!AUTO && !lotti && !finito) dire('InventPro non risponde. Lascia aperta in InventPro la finestra "Prepara per AsteMagazine" e premi di nuovo il pulsante.', 'err') }, 6000)

  // ── Chiamate al pannello ──────────────────────────────────────────────
  const testo = async (u, o) => {
    const r = await fetch(u, { credentials: 'include', ...o }); const t = await r.text()
    if (!r.ok) throw new Error('il sito ha risposto ' + r.status)
    if (/id="login_form"/.test(t)) throw new Error('sessione scaduta: accedi di nuovo al pannello')
    return { t, url: r.url }
  }
  const pagina = async (u, o) => { const r = await testo(u, o); return { d: new DOMParser().parseFromString(r.t, 'text/html'), url: r.url } }
  const scheda = async (id, k) => (await pagina(`${PROD}&id_product=${id}&updateproduct&action=${k}&ajax=1`)).d
  const modulo = async (id, k) => { const f = document.implementation.createHTMLDocument('').createElement('form'); f.innerHTML = (await testo(`${PROD}&id_product=${id}&updateproduct&action=${k}&ajax=1`)).t; return f }
  const errori = (d) => [...d.querySelectorAll('.alert-danger')].map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(t => t && !/combinazioni/.test(t)).join(' ')
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]))
  const cerca = async (codice) => {
    const base = location.pathname.replace(/[^/]*$/, '')
    const { t } = await testo(`${base}ajax_products_list.php?q=${encodeURIComponent(codice)}&limit=50`)
    let v = []; try { v = JSON.parse(t) || [] } catch { if (t.trim()) throw new Error('ricerca dei doppioni non riuscita') }
    return v.find(p => (p.ref || '').trim().toLowerCase() === codice.trim().toLowerCase())?.id || null
  }
  const stato = async (codice, esperimento) => {
    const id = await cerca(codice); if (!id) return { id: null }
    const d = await scheda(id, 'ModuleCogauctions')
    const ids = [...new Set([...d.querySelectorAll('a[href*="id_cog_auctions="]')].map(a => a.getAttribute('href').match(/id_cog_auctions=(\d+)/)[1]))]
    let doppia = null
    for (const x of ids) { if ((await pagina(`${ASTE}&id_cog_auctions=${x}&updatecog_auctions`)).d.querySelector('[name="retry_number"]')?.getAttribute('value') === String(esperimento)) doppia = x }
    return { id, aste: ids.length, doppia, puoCreare: !doppia && !!d.querySelector('a[href*="addcog_auctions"]') }
  }

  // ── Procedure ─────────────────────────────────────────────────────────
  const leggiProcedure = async (rif) => [...((await scheda(rif, 'ModuleCogprocedures')).querySelector('[name="product_procedure"]')?.options || [])].filter(o => o.value).map(o => ({ v: o.value, t: o.textContent.trim() }))
  const creaProcedura = async (dati, rif) => {
    if (!MODULI) throw new Error('il tuo profilo non può gestire le procedure')
    const prima = new Set((await leggiProcedure(rif)).map(p => p.v))
    const { d } = await pagina(MODULI.replace(/&(module_name|tab_module)(=[^&]*)?/g, '') + '&configure=cogprocedures&addProcedures')
    const form = d.querySelector('[name="procedure_number"]')?.closest('form')
    if (!form) throw new Error('modulo della procedura non trovato')
    const f = new FormData(form)
    const campi = { name: dati.nome, tribunal: dati.tribunale, procedure_number: dati.numero, judge: dati.giudice, curator: dati.curatore, person_to_mention_active: 0, active: 1, submitProcedures: 1 }
    for (const k in campi) f.set(k, campi[k])
    const r = await pagina(new URL(form.getAttribute('action'), location.href).href, { method: 'POST', body: f })
    const nuove = (await leggiProcedure(rif)).filter(p => !prima.has(p.v))
    if (nuove.length !== 1) throw new Error('procedura non creata. ' + errori(r.d))
    return nuove[0]
  }

  const campiSeo = (l) => ({ meta_title_1: l.seoTitolo || '', meta_title_2: l.seoTitolo || '', meta_description_1: l.seoDesc || '', meta_description_2: l.seoDesc || '' })
  const creaArticolo = async (l, proc, cat) => {
    const nomeUrl = l.titolo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'lotto'
    const f = new FormData()
    const campi = {
      id_product: 0, is_virtual: 0, 'submitted_tabs[]': ['Informations', 'Prices', 'Associations'], type_product: 0,
      name_1: l.titolo, name_2: l.titolo, reference: l.codice, ean13: '', upc: '', active: 0, redirect_type: '404', id_product_redirected: '',
      visibility: 'both', available_for_order: 1, show_price: 1, condition: 'used',
      description_short_1: l.descBreve, description_short_2: l.descBreve, description_1: l.desc, description_2: l.desc,
      link_rewrite_1: nomeUrl, link_rewrite_2: nomeUrl, ...campiSeo(l), wholesale_price: 0, price: l.base, id_tax_rules_group: 1, ecotax: 0, unit_price: 0,
      unity: 'oltre IVA, imposte e oneri di legge', id_category_default: 2, 'categoryBox[]': [2, cat], id_manufacturer: 0,
      product_procedure: proc, product_location_procedure: 0, real_estate: l.immobile ? 1 : 0,
      official_category_reference: '', official_category: '', official_under_category_reference: '', official_under_category: '',
      typology: '', model: l.modello || '', plaque: '', registration_year: '', km: '', mq: '', flag_imposta_registro: 0, video: '', video_3d: '',
      id_product_attribute: 0, key_tab: 'Informations', submitAddproductAndStay: 1,
    }
    for (const k in campi) [].concat(campi[k]).forEach(v => f.append(k, v))
    const { d, url } = await pagina(PROD + '&addproduct', { method: 'POST', body: f })
    const id = (url.match(/id_product=(\d+)/) || [])[1]
    if (!id || id === '0') throw new Error('articolo non creato. ' + errori(d))
    return id
  }
  // Salva l'articolo cambiando solo i campi indicati (ed eventualmente gli allegati collegati): il resto resta com'è
  const salvaArticolo = async (id, set, allegati) => {
    const base = (await pagina(`${PROD}&id_product=${id}&updateproduct`)).d.querySelector('#product_form')
    if (!base) throw new Error('articolo non leggibile')
    const u = new FormData(base), ass = await modulo(id, 'Associations'), proc = await modulo(id, 'ModuleCogprocedures')
    for (const f of [await modulo(id, 'Prices'), await modulo(id, 'Seo'), proc]) for (const [k, v] of new FormData(f)) if (!/^submitAdd/.test(k)) u.append(k, v)
    const cats = [...ass.querySelectorAll('[name="id_category_default"] option')]
    if (!cats.length) throw new Error('categorie dell\'articolo non leggibili')
    u.append('submitted_tabs[]', 'Associations'); cats.forEach(o => u.append('categoryBox[]', o.value))
    u.set('id_category_default', (cats.find(o => o.hasAttribute('selected')) || cats[0]).value)
    u.set('id_manufacturer', ass.querySelector('[name="id_manufacturer"] option[selected]')?.value || '0')
    for (const n of ['inputAccessories', 'nameAccessories']) u.set(n, ass.querySelector(`[name="${n}"]`)?.getAttribute('value') || '')
    if (allegati) { u.append('submitted_tabs[]', 'Attachments'); allegati.forEach(x => u.append('attachments[]', x)); u.set('arrayAttachments', allegati.join(',')) }
    const tutti = { ...set, active: 0, show_price: 1, submitAddproductAndStay: 1 }
    for (const k in tutti) u.set(k, tutti[k])
    const { d, url } = await pagina(`${PROD}&id_product=${id}&updateproduct`, { method: 'POST', body: u })
    if (!/conf=\d+/.test(url)) throw new Error('articolo non aggiornato. ' + errori(d))
    const scelta = (f) => f.querySelector('[name="product_procedure"] option[selected]')?.value || ''
    if (scelta(await modulo(id, 'ModuleCogprocedures')) !== scelta(proc)) throw new Error('procedura da ricontrollare sull\'articolo')
  }
  // Nuovo esperimento su un articolo già presente: cambiano testo e prezzo
  const aggiornaArticolo = (id, l) => salvaArticolo(id, { name_1: l.titolo, name_2: l.titolo, description_short_1: l.descBreve, description_short_2: l.descBreve, description_1: l.desc, description_2: l.desc, price: l.base, ...campiSeo(l) })
  const nomiAllegati = async (id) => [...(await scheda(id, 'Attachments')).querySelectorAll('#selectAttachment1 option')].map(o => o.textContent.trim())
  const contaFoto = async (id) => ((await testo(`${PROD}&id_product=${id}&updateproduct&action=Images&ajax=1`)).t.match(/imageLine\(\s*["']?\d+/g) || []).length
  // La pagina dell'articolo rifiuta i file oltre circa 2 MB: gli allegati passano da "Documenti Allegati", poi si collegano
  const idAllegati = async (id, soloCollegati) => [...(await scheda(id, 'Attachments')).querySelectorAll('#selectAttachment1 option' + (soloCollegati ? '' : ', #selectAttachment2 option'))].map(o => o.value)
  const caricaAllegato = async (id, a) => {
    const prima = new Set(await idAllegati(id))
    const { d } = await pagina(ALLEG + '&addattachment')
    const form = [...d.querySelectorAll('form')].find(f => f.querySelector('[type="file"]'))
    if (!form) throw new Error('modulo allegati non trovato')
    const f = new FormData()
    form.querySelectorAll('input[type="hidden"][name]').forEach(e => f.append(e.name, e.value))
    for (const n of [1, 2]) { f.set('name_' + n, a.nome); f.set('description_' + n, '') }
    f.set('file', a.file, a.file.name); f.set('submitAddattachment', '1')
    const r = await pagina(new URL(form.getAttribute('action'), location.href).href, { method: 'POST', body: f })
    const nuovi = [...(await scheda(id, 'Attachments')).querySelectorAll('#selectAttachment2 option')].filter(o => !prima.has(o.value) && o.textContent.trim() === a.nome).map(o => o.value)
    if (nuovi.length !== 1) throw new Error('allegato rifiutato. ' + errori(r.d))
    return nuovi[0]
  }
  const caricaFoto = async (id, file) => {
    const f = new FormData(); f.append('file[]', file, file.name)
    const { t } = await testo(`${PROD}&ajax=1&id_product=${id}&action=addProductImage`, { method: 'POST', body: f })
    let r = null; try { r = JSON.parse(t).file?.[0] } catch {}
    if (r?.status !== 'ok') throw new Error('foto rifiutata')
  }
  // Un articolo nuovo nasce con quantità 0: si mette quella del lotto in InventPro
  const leggiQuantita = async (id) => (await scheda(id, 'Quantities')).querySelector('[name="qty_0"]')?.getAttribute('value')
  const mettiQuantita = async (id, qta) => {
    if (await leggiQuantita(id) === String(qta)) return
    const f = new FormData(), campi = { ajax: 1, action: 'productQuantity', actionQty: 'set_qty', id_product: id, id_product_attribute: 0, value: qta }
    for (const k in campi) f.append(k, campi[k])
    await testo(PROD, { method: 'POST', body: f })
    if (await leggiQuantita(id) !== String(qta)) throw new Error('quantità non salvata')
  }
  const creaAsta = async (id, l) => {
    const { d } = await pagina(`${ASTE}&addcog_auctions&id_product=${id}`)
    const form = d.querySelector('[name="submitAuctions"]')?.closest('form')
    if (!form) throw new Error('modulo dell\'asta non trovato')
    const f = new FormData(form)
    const campi = {
      title_1: l.titolo, title_2: l.titolo, auction_type: 2, start_date: l.inizio, end_date: l.fine, bail_in_date: l.termineCauzione,
      bail_in: 0, bail_in_perc: l.cauzione, time_to_add_minutes: l.prolungamento, code: l.codice, relaunch_value: l.rilancio,
      start_price: l.base, minimal_price: l.minima, commission_perc: l.commissione, retry_number: l.esperimento, active: 0, foreground: 0, id_product: id, submitAuctions: 1,
    }
    for (const k in campi) f.set(k, campi[k])
    const prima = new Set([...(await scheda(id, 'ModuleCogauctions')).querySelectorAll('a[href*="id_cog_auctions="]')].map(a => a.getAttribute('href').match(/id_cog_auctions=(\d+)/)[1]))
    const r = await pagina(new URL(form.getAttribute('action'), location.href).href, { method: 'POST', body: f })
    const nuova = [...(await scheda(id, 'ModuleCogauctions')).querySelectorAll('a[href*="id_cog_auctions="]')].map(a => a.getAttribute('href').match(/id_cog_auctions=(\d+)/)[1]).find(x => !prima.has(x))
    if (!nuova) throw new Error('asta non creata. ' + errori(r.d))
    // Rilettura: i dati salvati devono essere quelli inviati
    const v = (await pagina(`${ASTE}&id_cog_auctions=${nuova}&updatecog_auctions`)).d.querySelector('[name="submitAuctions"]')?.closest('form')
    const diversi = !v ? ['dati non riletti'] : ['start_price', 'minimal_price', 'relaunch_value', 'bail_in_perc', 'commission_perc', 'time_to_add_minutes', 'retry_number', 'start_date', 'end_date', 'bail_in_date']
      .filter(k => { const a = v.querySelector(`[name="${k}"]`)?.getAttribute('value') ?? '', b = String(campi[k]); return /date/.test(k) ? a.slice(0, 16) !== b.slice(0, 16) : Number(a) !== Number(b) })
    if (v?.querySelector('[name="active"][checked]')?.value !== '0') diversi.push('asta attiva')
    return { id: nuova, diversi }
  }

  // ── Finestra di riepilogo ─────────────────────────────────────────────
  const mostra = async () => {
    dire('Controllo i lotti già presenti e leggo le procedure…')
    // elenco procedure e categorie: si leggono da un articolo esistente
    const elenco = (await pagina(PROD)).d
    const rif = [...elenco.querySelectorAll('a[href*="id_product="]')].map(a => (a.getAttribute('href').match(/id_product=(\d+)/) || [])[1]).find(Boolean)
    if (!rif) throw new Error('elenco articoli non leggibile: togli eventuali filtri dalla pagina Prodotti e riprova')
    const procedure = await leggiProcedure(rif)
    if (!procedure.length) throw new Error('elenco procedure non leggibile')
    const stati = []; for (const l of lotti) stati.push(await stato(l.codice, l.esperimento))
    invia({ tipo: 'ip-amag-assenti', ids: lotti.filter((l, i) => !stati[i].doppia).map(l => l.id) })
    const dp = lotti[0]?.proc || { nome: '', soggetto: '', numero: '', tribunale: '', giudice: '', curatore: '' }

    c.replaceChildren()
    c.append(el('label', 'Procedura su astemagazine'))
    const cercaP = el('input'); cercaP.type = 'text'; cercaP.placeholder = 'Filtra per nome o numero'; cercaP.setAttribute('aria-label', 'Filtra le procedure')
    const sel = el('select'); sel.setAttribute('aria-label', 'Procedura')
    const riempi = () => {
      const q = cercaP.value.trim().toLowerCase(), ora = sel.value
      sel.replaceChildren(new Option('— scegli la procedura —', ''), ...procedure.filter(p => !q || p.t.toLowerCase().includes(q)).map(p => new Option(p.t, p.v))); sel.value = ora
      if (sel.selectedIndex < 0) sel.value = ''
    }
    riempi()
    // Si propone una procedura solo se coincidono numero e nominativo; il solo numero può essere di un altro tribunale
    const parole = dp.soggetto.toLowerCase().split(/[^a-zàèéìòù]+/).filter(w => w.length > 3 && !/^(fallimento|società|societa|liquidazione)$/.test(w))
    const numeroRe = dp.numero ? new RegExp('(^|\\D)0*' + dp.numero.replace(/[^\d/]/g, '').replace('/', '\\s*/\\s*') + '(\\D|$)') : null
    const stessoNumero = procedure.filter(p => numeroRe?.test(p.t))
    const giusta = stessoNumero.filter(p => parole.some(w => p.t.toLowerCase().includes(w)))
    if (giusta.length === 1) sel.value = giusta[0].v
    cercaP.oninput = () => { riempi(); aggiorna() }
    c.append(cercaP, el('div', ' '), sel, el('p', 'In InventPro: ' + (lotti[0]?.procedura || ''), 's'))
    // Procedura mancante: si crea da qui con i dati di InventPro
    const box = el('details'), avv = el('p', '', 's'), cp = {}
    box.append(el('summary', 'La procedura non è nell\'elenco? Creala qui'))
    for (const [k, t] of [['nome', 'Nome'], ['numero', 'Numero'], ['tribunale', 'Tribunale'], ['giudice', 'Giudice delegato'], ['curatore', 'Curatore o liquidatore']]) {
      const i = el('input'); i.type = 'text'; i.value = dp[k]; i.setAttribute('aria-label', t); cp[k] = i; box.append(el('label', t), i)
    }
    if (stessoNumero.length) box.append(el('p', 'Attenzione: con lo stesso numero c\'è già ' + stessoNumero.map(p => '"' + p.t + '"').join(', ') + '. Controlla che non sia la stessa.', 'av'))
    const bp = el('button', 'Crea la procedura'); box.append(bp, avv); box.open = !sel.value
    bp.onclick = async () => {
      const dati = Object.fromEntries(Object.entries(cp).map(([k, i]) => [k, i.value.trim()]))
      if (Object.values(dati).some(v => !v)) { avv.textContent = 'Compila tutti i campi: il sito li richiede.'; avv.className = 'err'; return }
      bp.disabled = true; inCorso = true; aggiorna(); avv.textContent = 'Creo la procedura…'; avv.className = 's'
      try { const n = await creaProcedura(dati, rif); procedure.push(n); cercaP.value = ''; riempi(); sel.value = n.v; avv.textContent = `Procedura "${n.t}" creata e selezionata.`; avv.className = 'ok' }
      catch (e) { bp.disabled = false; avv.textContent = 'Non creata: ' + e.message; avv.className = 'err' }
      inCorso = false; aggiorna()
    }
    c.append(box)
    c.append(el('label', 'Categoria'))
    const cat = el('select'); cat.setAttribute('aria-label', 'Categoria')
    ;[['228', 'Beni Mobili'], ['229', 'Beni Immobili'], ['12', 'Trasporti'], ['3', 'Meccanica'], ['13', 'Edilizia'], ['14', 'Tipografia'], ['15', 'Arredamenti e accessori Ufficio'], ['16', 'Arredamenti e accessori casa'], ['174', 'Elettronica - Elettrodomestici'], ['181', 'Attrezzature'], ['185', 'Stock'], ['226', 'Ramo di Azienda'], ['227', 'Quote Societarie'], ['236', 'Materie prime']].forEach(([v, t]) => cat.append(new Option(t, v)))
    if (lotti.every(l => l.immobile)) cat.value = '229'
    c.append(cat, el('label', 'Lotti'))
    const righe = lotti.map((l, i) => {
      const s = stati[i], r = el('div', null, 'l'), ch = el('input'); ch.type = 'checkbox'; ch.setAttribute('aria-label', l.titolo)
      const corpo = el('div'); corpo.append(el('b', l.titolo), el('div', `Codice ${l.codice} · ${l.esperimento}° esperimento · base € ${Number(l.base).toLocaleString('it-IT', { useGrouping: 'always' })} · ${l.nFoto} foto · ${l.allegati.length} allegati`, 's'))
      const esito = el('div', '', 's'); corpo.append(esito)
      if (!s.id) ch.checked = true
      else if (s.puoCreare) { esito.textContent = `Articolo ${s.id} già presente (aste precedenti: ${s.aste}). Se lo selezioni aggiorno testo e prezzo, aggiungo i nuovi allegati e creo l'asta del ${l.esperimento}° esperimento. L'articolo torna non attivo finché non lo riattivi.`; esito.className = 'av' }
      else { ch.disabled = true; esito.textContent = s.doppia ? `Già caricato: articolo ${s.id}, asta ${s.doppia} del ${l.esperimento}° esperimento.` : `Già caricato: articolo ${s.id} con asta in corso o in attesa.`; esito.className = 'av' }
      r.append(ch, corpo); c.append(r); ch.onchange = () => aggiorna()
      return { l, s, ch, esito }
    })
    const btn = el('button'); c.append(btn, el('p', 'Articoli e aste vengono creati non attivi: li controlli e li attivi tu.', 's'))
    const aggiorna = () => { const n = righe.filter(r => r.ch.checked).length; btn.textContent = n ? `Carica ${n} ${n === 1 ? 'lotto' : 'lotti'} (non attivi)` : 'Nessun lotto selezionato'; btn.disabled = !n || !sel.value || inCorso }
    sel.onchange = aggiorna; aggiorna()

    btn.onclick = async () => {
      const scelti = righe.filter(r => r.ch.checked); inCorso = true
      ;[sel, cat, cercaP, btn, bp, ...righe.map(r => r.ch)].forEach(x => { x.disabled = true })
      for (const r of scelti) {
        const { l, esito } = r; let id = null
        const di = (t, k) => { esito.textContent = t; esito.className = k || 's' }
        try {
          di('Controllo…'); const s = await stato(l.codice, l.esperimento)
          if (s.id && !(r.s.id && s.puoCreare)) throw new Error('nel frattempo il codice risulta già usato dall\'articolo ' + s.id)
          const senzaFoto = !s.id || (await contaFoto(s.id)) === 0      // anche se un tentativo precedente si è interrotto
          di('Ricevo foto e allegati da InventPro…')
          const risp = await new Promise((ok, no) => { attese[l.id] = ok; invia({ tipo: 'ip-amag-chiedi-foto', id: l.id, foto: senzaFoto }); setTimeout(() => no(new Error('InventPro non ha inviato foto e allegati: lascia aperta la sua finestra e riprova')), 180000) })
          if (risp.errore) throw new Error(risp.errore)
          let perse = risp.mancanti || 0; const senza = []
          if (s.id) { di('Aggiorno l\'articolo…'); await aggiornaArticolo(s.id, l); id = s.id }
          else { di('Creo l\'articolo…'); id = await creaArticolo(l, sel.value, cat.value) }
          let senzaQta = false; try { await mettiQuantita(id, l.quantita || 1) } catch { senzaQta = true }
          let senzaSeo = false; try { const s = await modulo(id, 'Seo'), v = (n) => { const x = s.querySelector(`[name="${n}"]`); return (x?.getAttribute('value') ?? x?.textContent ?? '').trim() }; senzaSeo = v('meta_title_1') !== (l.seoTitolo || '') || v('meta_description_1') !== (l.seoDesc || '') } catch { senzaSeo = true }
          for (let k = 0; k < risp.foto.length; k++) { di(`Carico la foto ${k + 1} di ${risp.foto.length}…`); try { await caricaFoto(id, risp.foto[k]) } catch { perse++ } }
          const gia = await nomiAllegati(id)
          const nuovi = []
          for (const a of risp.allegati) { if (gia.includes(a.nome)) continue; di(`Carico ${a.nome}…`); try { nuovi.push(await caricaAllegato(id, a)) } catch { senza.push(a.nome) } }
          if (nuovi.length) {
            di('Collego gli allegati…')
            await salvaArticolo(id, {}, [...await idAllegati(id, true), ...nuovi])
            const ora = await idAllegati(id, true); if (nuovi.some(x => !ora.includes(x))) senza.push('collegamento da controllare')
          }
          di('Creo l\'asta…'); const a = await creaAsta(id, l)
          invia({ tipo: 'ip-amag-fatto', id: l.id, codice: l.codice, articolo: id, asta: a.id })
          const problemi = [senzaQta && `quantità da mettere a ${l.quantita || 1}`, senzaSeo && 'testi SEO da controllare', perse && `${perse} foto non lette o non caricate`, senza.length && 'allegati non caricati: ' + senza.join(', '), a.diversi.length && 'campi da controllare: ' + a.diversi.join(', ')].filter(Boolean).join('; ')
          di(`Creati articolo ${id} e asta ${a.id}, non attivi. ${problemi ? 'Attenzione: ' + problemi + '. ' : ''}`, problemi ? 'av' : 'ok')
        } catch (e) { di((id ? `Articolo ${id} creato ma procedura non completata: ` : 'Non caricato: ') + e.message, 'err') }
        if (id) {
          const a1 = el('a', 'Apri l\'articolo'); a1.href = `${PROD}&id_product=${id}&updateproduct`; a1.target = '_blank'; a1.rel = 'noopener'; esito.append(a1)
        }
      }
      inCorso = false; segnaChiuso(); btn.textContent = 'Fatto'
    }
  }
})()
