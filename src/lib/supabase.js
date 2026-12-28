import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('⚠️ Variabili Supabase mancanti nel file .env.local')
}

// Arrivo dal link della mail di reset: va letto qui, perché il client Supabase svuota subito l'indirizzo
const daLink = new URLSearchParams(window.location.hash.slice(1))
export const linkReset = { attivo: daLink.get('type') === 'recovery' && !!daLink.get('access_token'), scaduto: !!daLink.get('error_code') || !!daLink.get('error') }

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
