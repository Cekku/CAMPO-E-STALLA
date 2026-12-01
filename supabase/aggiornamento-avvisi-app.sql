-- Cecutti Hub — avvisi anche nell'app per telefono (1.88.0): notifiche native di Android (Firebase) e iPhone (Apple).
-- Da eseguire una volta nello SQL Editor di Supabase, DOPO supabase/aggiornamento-avvisi.sql. Si può rieseguire.
-- Cosa cambia: in push_iscrizioni un telefono con l'app ha endpoint "fcm:<codice>" o "apns:<codice>" e niente chiavi della Web Push
-- (p256dh e auth vuote). I controlli restano stretti: un indirizzo web solo dei servizi dei browser, un codice solo nei due formati.
-- Le regole RLS non cambiano (ognuno vede e cambia solo le sue righe).

alter table public.push_iscrizioni alter column p256dh drop not null, alter column auth drop not null;

alter table public.push_iscrizioni drop constraint if exists push_iscrizioni_endpoint_check;
alter table public.push_iscrizioni add constraint push_iscrizioni_endpoint_check check (length(endpoint) < 1000 and (
  endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
  or endpoint ~ '^fcm:[A-Za-z0-9_:.-]{20,400}$'            -- come CODICE in supabase/functions/_shared/pushnativa.js
  or endpoint ~ '^apns:[0-9a-fA-F]{64,200}$'));

-- chiavi della Web Push: obbligatorie per i browser, assenti per l'app
alter table public.push_iscrizioni drop constraint if exists push_iscrizioni_p256dh_check;
alter table public.push_iscrizioni drop constraint if exists push_iscrizioni_auth_check;
alter table public.push_iscrizioni drop constraint if exists push_iscrizioni_chiavi_check;
alter table public.push_iscrizioni add constraint push_iscrizioni_chiavi_check check (
  case when endpoint like 'https://%'
    then p256dh is not null and auth is not null and length(p256dh) between 80 and 100 and length(auth) between 16 and 32
    else p256dh is null and auth is null end);

-- Per controllare: select left(endpoint, 12) as tipo, dispositivo, ultimo_invio, errori from public.push_iscrizioni order by creato desc;
