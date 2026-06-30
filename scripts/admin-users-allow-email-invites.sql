-- ============================================================================
-- admin_users: allow email-only invites
-- ============================================================================
-- Run this in the ADMIN Supabase project (the one in NEXT_PUBLIC_SUPABASE_URL).
--
-- "Add Admin User" stores the invite by email before the person has ever signed
-- in, so there's no auth user id yet. user_id must therefore be nullable; it
-- gets linked automatically on their first Google sign-in (via /api/admin/access).
-- Idempotent.
-- ============================================================================

alter table admin_users alter column user_id drop not null;

-- Safety: make sure two invites can't collide on the same email.
create unique index if not exists admin_users_email_unique on admin_users (lower(email));
