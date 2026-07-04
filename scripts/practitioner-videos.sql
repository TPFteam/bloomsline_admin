-- Practitioner videos — lives on the ADMIN Supabase project (lhxwtjnwmopqnghdbkde),
-- NOT the main/care project. Practitioners upload a video file from the care app;
-- it is submitted for review and published on bloomsline.com (same workflow as blogs).
--
-- Access model: the care app has no session on this project. All reads/writes go
-- through care Next.js API routes using the admin project's service-role key, and
-- the admin app uses its own service-role client. RLS is therefore enabled with NO
-- policies — service-role bypasses RLS, nothing else can touch the table.
--
-- Run this against the ADMIN project.

create table if not exists public.practitioner_videos (
  id               uuid primary key default gen_random_uuid(),
  -- The care/main project's users.id. No cross-project FK is possible; store the raw UUID.
  practitioner_id  uuid not null,
  title            text not null default '',
  description      text not null default '',
  language         text not null default 'en',
  -- Object key in the practitioner-videos storage bucket ({practitioner_id}/{id}/{filename}).
  storage_path     text,
  thumbnail_url    text,
  duration_seconds int,
  -- Same 5-state workflow as blog_posts.
  status           text not null default 'draft'
                     check (status in ('draft','pending','changes_requested','published','unpublished')),
  review_note      text,
  submitted_at     timestamptz,
  reviewed_at      timestamptz,
  reviewed_by      uuid,
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists practitioner_videos_by_practitioner
  on public.practitioner_videos (practitioner_id, updated_at desc);

create index if not exists practitioner_videos_by_status
  on public.practitioner_videos (status, submitted_at desc);

-- keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists practitioner_videos_updated_at on public.practitioner_videos;
create trigger practitioner_videos_updated_at
  before update on public.practitioner_videos
  for each row execute function public.set_updated_at();

-- Lock the table: service-role only (no policies).
alter table public.practitioner_videos enable row level security;

-- Private storage bucket for the uploaded files. Signed URLs are minted server-side.
insert into storage.buckets (id, name, public)
values ('practitioner-videos', 'practitioner-videos', false)
on conflict (id) do nothing;
