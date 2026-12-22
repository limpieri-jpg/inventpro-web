import { supabase } from './supabase'

/**
 * Registro attività: scrive una riga in activity_log.
 * Non blocca mai l'app: se la tabella manca o i permessi non lo consentono, l'errore si ignora.
 */
export async function logAttivita(action, entity = null, details = null, entity_id = null) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return
    await supabase.from('activity_log').insert({
      user_id: session.user.id, action, entity, entity_id: entity_id ? String(entity_id) : null,
      details: details ? String(details).slice(0, 500) : null,
    })
  } catch { /* il registro non deve mai interrompere il lavoro */ }
}

// Ricava l'azione dal messaggio di conferma mostrato all'utente
export function azioneDaMessaggio(msg) {
  const m = String(msg || '').toLowerCase()
  if (/eliminat/.test(m)) return 'delete'
  if (/generat|esportat|scaricat|completat/.test(m)) return 'generate'
  if (/salvat|aggiornat|creat|ripristinat/.test(m)) return 'update'
  return null
}
