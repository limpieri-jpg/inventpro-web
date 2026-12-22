-- InventPro: archivio dei PDF delle aste e stato della pubblicazione su AsteMagazine.
-- Aggiunge soltanto: non modifica e non cancella dati esistenti. Si può rieseguire senza danni.

-- 1. Un campo nuovo sugli avvisi: percorsi dei PDF e lotti già caricati
ALTER TABLE public.avvisi ADD COLUMN IF NOT EXISTS pubblicazione jsonb;

-- 2. Archivio privato, solo PDF fino a 8 MB (limite di astemagazine)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documenti-aste', 'documenti-aste', false, 8388608, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- 3. Solo gli amministratori leggono e scrivono in questo archivio
DROP POLICY IF EXISTS "documenti_aste_admin" ON storage.objects;
CREATE POLICY "documenti_aste_admin" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'documenti-aste' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true))
  WITH CHECK (bucket_id = 'documenti-aste' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true));

NOTIFY pgrst, 'reload schema';
