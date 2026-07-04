-- Practitioner reviews of Bloomsline — lives on the ADMIN Supabase project
-- (lhxwtjnwmopqnghdbkde), NOT the main/care project. Practitioners write a review
-- of Bloomsline (rating + text) and consent to us publishing it. Submitted for
-- review and published (same workflow as blogs).
--
-- Access model + RLS: identical to practitioner_videos — service-role only, no policies.
--
-- Run this against the ADMIN project. Assumes public.set_updated_at() already exists
-- (created by practitioner-videos.sql); the CREATE OR REPLACE below is idempotent.

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table if not exists public.practitioner_reviews (
  id               uuid primary key default gen_random_uuid(),
  practitioner_id  uuid not null,
  rating           int check (rating between 1 and 5),
  content          text not null default '',
  -- Explicit consent to publish this review publicly (name/photo) on bloomsline.com.
  consent_publish  boolean not null default false,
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

create index if not exists practitioner_reviews_by_practitioner
  on public.practitioner_reviews (practitioner_id, updated_at desc);

create index if not exists practitioner_reviews_by_status
  on public.practitioner_reviews (status, submitted_at desc);

drop trigger if exists practitioner_reviews_updated_at on public.practitioner_reviews;
create trigger practitioner_reviews_updated_at
  before update on public.practitioner_reviews
  for each row execute function public.set_updated_at();

alter table public.practitioner_reviews enable row level security;
