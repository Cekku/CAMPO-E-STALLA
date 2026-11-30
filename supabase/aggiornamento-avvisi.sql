-- Campo e Stalla — avvisi sul telefono anche ad app chiusa (passo 10 del piano 10/10)
-- Da eseguire una volta nello SQL Editor di Supabase, DOPO aver messo nella funzione "avvisi" (Edge Functions → Secrets) i segreti
-- VAPID_PUBBLICA, VAPID_PRIVATA, VAPID_SOGGETTO e AVVISI_SEGRETO. Al posto di METTI-QUI-IL-SEGRETO scrivi lo stesso valore di AVVISI_SEGRETO.
-- Il giro parte ogni mattina alle 6:00 UTC (le 7 d'inverno, le 8 d'estate in Italia).
-- Si può rieseguire: tabelle e regole si ricreano senza perdere le iscrizioni (il segreto nel Vault si crea solo se manca).

-- 1. telefoni iscritti: una riga per browser, di un utente in un'azienda. Ognuno vede e cambia solo le sue righe.
create table if not exists public.push_iscrizioni (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  farm_id uuid not null references public.farms(id) on delete cascade,
  -- solo i servizi delle notifiche dei browser (Chrome/Android, Firefox, Safari/iPhone, Edge): come SERVIZI in _shared/webpush.js
  endpoint text not null unique check (length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 32),
  dispositivo text check (length(dispositivo) < 80),
  scelte jsonb not null default '{}'::jsonb,
  pausa_fino date,
  errori int not null default 0,
  ultimo_invio timestamptz,
  creato timestamptz not null default now()
);
alter table public.push_iscrizioni enable row level security;
drop policy if exists push_select on public.push_iscrizioni;
create policy push_select on public.push_iscrizioni for select to authenticated using (user_id = auth.uid());
drop policy if exists push_insert on public.push_iscrizioni;
create policy push_insert on public.push_iscrizioni for insert to authenticated with check (user_id = auth.uid() and is_member(farm_id));
drop policy if exists push_update on public.push_iscrizioni;
create policy push_update on public.push_iscrizioni for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and is_member(farm_id));
drop policy if exists push_delete on public.push_iscrizioni;
create policy push_delete on public.push_iscrizioni for delete to authenticated using (user_id = auth.uid());

-- 2. avvisi già mandati (per non mandarli due volte): li scrive e legge solo la funzione con la chiave di servizio
create table if not exists public.avvisi_inviati (
  farm_id uuid not null references public.farms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  chiave text not null,
  giorno date not null,
  primary key (farm_id, user_id, chiave, giorno)
);
alter table public.avvisi_inviati enable row level security;
-- nessuna regola per gli utenti: con RLS attiva e senza regole nessuno dall'app può leggerla o scriverla

-- 3. giro del mattino con pg_cron e pg_net; il segreto resta nel Vault, non nel testo del comando pianificato
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- rieseguendo con un valore nuovo il segreto si aggiorna (se si creasse solo quando manca, un segnaposto rimasto non si correggerebbe più)
do $$ begin
  if exists (select 1 from vault.secrets where name = 'avvisi_segreto') then
    perform vault.update_secret((select id from vault.secrets where name = 'avvisi_segreto'), 'METTI-QUI-IL-SEGRETO');
  else
    perform vault.create_secret('METTI-QUI-IL-SEGRETO', 'avvisi_segreto', 'Segreto della funzione avvisi');
  end if;
end $$;

select cron.unschedule('avvisi-mattino') where exists (select 1 from cron.job where jobname = 'avvisi-mattino');
select cron.schedule('avvisi-mattino', '0 6 * * *', $$
  select net.http_post(
    url := 'https://vamcoyvunyjqgzxujsal.supabase.co/functions/v1/avvisi',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-avvisi-segreto', (select decrypted_secret from vault.decrypted_secrets where name = 'avvisi_segreto')),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000)
$$);

-- Per controllare: select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'avvisi-mattino') order by start_time desc limit 5;
-- Per spegnere gli avvisi a tutti: select cron.unschedule('avvisi-mattino');
