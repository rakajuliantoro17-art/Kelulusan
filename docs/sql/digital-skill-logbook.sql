-- Digital Kelas logbook database + private storage setup
-- Apply this script in the Supabase SQL Editor for the production project.
-- Logbook API uses the existing signed Kesiswaan session and a server-only
-- Supabase secret/service-role key. Never put that key in browser code.

create table if not exists public.digital_skill_logbooks (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null,
  class_name text not null check (char_length(class_name) between 1 and 32),
  meeting_no integer not null check (meeting_no between 1 and 500),
  topic text not null check (char_length(topic) between 1 and 180),
  learning_objectives text not null default '',
  activities text not null default '',
  attendance_count integer not null default 0 check (attendance_count between 0 and 100),
  outcomes text not null default '',
  obstacles text not null default '',
  follow_up text not null default '',
  trainer_username text not null,
  trainer_name text not null,
  attachment_path text,
  attachment_name text,
  attachment_mime text,
  attachment_size integer check (attachment_size is null or attachment_size between 1 and 3145728),
  created_at timestamptz not null default now()
);

create index if not exists digital_skill_logbooks_date_class_idx
  on public.digital_skill_logbooks (meeting_date desc, class_name);

create index if not exists digital_skill_logbooks_trainer_idx
  on public.digital_skill_logbooks (trainer_username, meeting_date desc);

alter table public.digital_skill_logbooks enable row level security;

-- The web app does not query this table directly. All reads/writes pass
-- through the server endpoint, which validates the signed role and class list.
revoke all on table public.digital_skill_logbooks from anon, authenticated;
grant select, insert on table public.digital_skill_logbooks to service_role;

comment on table public.digital_skill_logbooks is
  'Append-only Digital Skills Programme trainer logbooks; access through signed server API only.';

-- Attachments are private by design. Only the server API issues short-lived
-- signed download URLs after validating the Kesiswaan session and class scope.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'digital-kelas-logbook',
  'digital-kelas-logbook',
  false,
  3145728,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
