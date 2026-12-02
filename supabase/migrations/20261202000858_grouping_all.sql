-- =====================================================================
-- Coordinator — lo stesso raggruppamento per tutte le colonne (issue #103)
--
-- user_preferences.grouping_all: null = ogni colonna ha il suo
-- raggruppamento (column_grouping, come oggi). Un elenco di livelli = tutte
-- le colonne usano quello, nell'ordine dato: ["project", "source"]; [] =
-- tutte elenco semplice (la casella appena accesa). Spegnendo si torna a
-- null e ogni colonna ritrova il suo, che resta in column_grouping.
--
-- Il controllo è quello di column_grouping (is_valid_column_grouping),
-- applicato all'elenco come se fosse di una colonna sola.
-- Aggiunge e basta.
-- =====================================================================

alter table public.user_preferences
  add column grouping_all jsonb
    check (
      grouping_all is null
      or public.is_valid_column_grouping(jsonb_build_object('todo', grouping_all))
    );

comment on column public.user_preferences.grouping_all is
  'Lo stesso raggruppamento per tutte le colonne delle board: elenco di livelli distinti tra project, channel e source, nell''ordine scelto; [] = elenco semplice. Null: ogni colonna usa il suo (column_grouping).';
