-- ==============================================================================
-- TWO-DO SECURITY MIGRATION: 0007_private_names.sql
-- ==============================================================================

-- The names of the two people are for the two people. Until now every signed-in account could read them.
drop policy if exists "authorized_select_users" on public.authorized_users;
create policy "authorized_select_users" on public.authorized_users for select using (public.is_authorized());
