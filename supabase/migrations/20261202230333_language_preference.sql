-- Issue #73: la lingua dell'interfaccia, inglese o italiano.
--
-- user_preferences.language: 'en' o 'it'; null = la lingua predefinita
-- dell'app (l'inglese). Vale per menu ed etichette, date e numeri; i
-- contenuti dei task restano come sono scritti.
--
-- Solo un'aggiunta: una colonna con il suo vincolo. Le policy RLS di
-- user_preferences valgono già per tutte le colonne.

alter table public.user_preferences
  add column language text
    constraint user_preferences_language_check
    check (language is null or language in ('en', 'it'));

comment on column public.user_preferences.language is
  'Lingua dell''interfaccia: en o it. Null = la predefinita dell''app (en). I contenuti dei task restano come sono scritti.';
