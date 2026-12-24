-- ============================================================
-- Plushie tracker — migration 0115: getting a plush takes it off the wish list
-- NOT YET APPLIED (deletes live rows; waiting for the owner's approval).
-- Paste into Supabase SQL Editor and run. Safe to re-run.
--
-- Bug: catalog "Have" / "Add another" (and accepting a gift) added the plush to
-- the collection but left the wish-list row, so the catalog said "Owned" while
-- My Crypt still said wished. Only "Got It!" moved it properly.
--
-- The rule lives here, not in one button, so every way of getting a plush is
-- covered. It fires only when a plush is ACQUIRED (new row, moved to another
-- crypt, or quantity goes up). Wishing for a second copy of something you
-- already own still works, and editing the owned row leaves that wish alone.
--
-- Cleanup: removes existing doubles wished BEFORE the item was owned, after
-- copying them to wishlist_removed_0115. To undo:
--   insert into wishlist select * from wishlist_removed_0115;
-- ============================================================

create or replace function wishlist_clear_on_acquire()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from wishlist
   where collection_id = new.collection_id and catalog_id = new.catalog_id;
  return null;
end; $$;

drop trigger if exists plushies_clear_wish_insert on plushies;
create trigger plushies_clear_wish_insert
  after insert on plushies
  for each row when (new.catalog_id is not null)
  execute function wishlist_clear_on_acquire();

drop trigger if exists plushies_clear_wish_update on plushies;
create trigger plushies_clear_wish_update
  after update of collection_id, quantity on plushies
  for each row when (new.catalog_id is not null
    and (new.collection_id is distinct from old.collection_id
         or new.quantity > old.quantity))
  execute function wishlist_clear_on_acquire();

-- ── One-time cleanup ─────────────────────────────────────────────────────
-- Same columns as wishlist. RLS on with no policies: not readable by the app.
create table if not exists wishlist_removed_0115 (like wishlist);
alter table wishlist_removed_0115 enable row level security;

with doubles as (
  delete from wishlist w
   where w.added_at <= (select min(p.added_at) from plushies p
                         where p.collection_id = w.collection_id
                           and p.catalog_id = w.catalog_id)
  returning w.*
)
insert into wishlist_removed_0115 select * from doubles;

-- ── Confirmation ─────────────────────────────────────────────────────────
select
  (select count(*) from wishlist_removed_0115) as removed_and_backed_up,
  (select count(*) from wishlist w where exists (
     select 1 from plushies p
      where p.collection_id = w.collection_id and p.catalog_id = w.catalog_id)) as still_in_both;
