-- Asesmen Awal Digital Skill — tabel penyimpanan jawaban siswa
-- Jalankan di Supabase SQL Editor (project produksi). Non-destruktif (idempotent).
-- Endpoint /api/akademik?op=digital-skill-assessment memakai kunci server-only;
-- browser tidak pernah mengakses tabel ini langsung.

create table if not exists public.digital_skill_assessments (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null check (academic_year ~ '^\d{4}/\d{4}$'),
  nis text not null check (char_length(nis) between 1 and 20),
  student_name text not null check (char_length(student_name) between 1 and 160),
  class_name text not null check (char_length(class_name) between 1 and 32),
  identity_method text not null check (identity_method in ('nisn+nama','nis+nama')),
  answers jsonb not null,
  domain_scores jsonb not null,
  knowledge_correct smallint not null check (knowledge_correct between 0 and 4),
  consent_version text not null,
  submitted_at timestamptz not null default now(),
  constraint digital_skill_assessments_unique_per_year unique (academic_year, nis)
);

create index if not exists digital_skill_assessments_class_idx
  on public.digital_skill_assessments (academic_year, class_name);

alter table public.digital_skill_assessments enable row level security;
revoke all on table public.digital_skill_assessments from anon, authenticated;
-- Append-only: tidak ada update/delete dari aplikasi. Koreksi dilakukan admin lewat SQL Editor.
grant select, insert on table public.digital_skill_assessments to service_role;

comment on table public.digital_skill_assessments is
  'Jawaban Asesmen Awal Digital Skill SMAN 1 Sooko. Satu baris per siswa per tahun ajaran (immutable). Akses hanya lewat API server.';
