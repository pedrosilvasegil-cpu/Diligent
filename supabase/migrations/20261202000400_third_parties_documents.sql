-- =============================================================================
-- 20261202000400_third_parties_documents.sql
-- Base del primer producto (debida diligencia de terceros): entidad tercero,
-- usuarios del portal externo y documentos en Supabase Storage.
-- La lógica de evaluación, cuestionarios y riesgo llega en etapas posteriores
-- (ver ROADMAP.md).
-- =============================================================================

create type public.third_party_status as enum ('draft', 'in_review', 'approved', 'rejected', 'inactive');
create type public.risk_level as enum ('low', 'medium', 'high', 'critical');

create table public.third_parties (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(name) between 2 and 200),
  tax_id           text check (char_length(tax_id) <= 40),
  country          char(2) check (country ~ '^[A-Z]{2}$'),
  category         text check (char_length(category) <= 80),
  contact_email    extensions.citext,
  status           public.third_party_status not null default 'draft',
  risk_level       public.risk_level,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, tax_id)
);

create index third_parties_org_idx on public.third_parties (organization_id, created_at desc);

create trigger third_parties_set_updated_at
  before update on public.third_parties
  for each row execute function public.set_updated_at();

-- Usuarios externos (personal del tercero) con acceso al portal de terceros.
create table public.third_party_users (
  third_party_id   uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  primary key (third_party_id, user_id),
  foreign key (third_party_id, organization_id)
    references public.third_parties (id, organization_id) on delete cascade
);

create index third_party_users_user_idx on public.third_party_users (user_id);

create or replace function public.is_third_party_user(tp_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.third_party_users u
    join public.organizations o on o.id = u.organization_id
    where u.third_party_id = tp_id
      and u.user_id = (select auth.uid())
      and o.status = 'active'
  );
$$;

-- -----------------------------------------------------------------------------
-- Documentos: metadatos en Postgres, binarios en el bucket privado "documents".
-- Ruta obligatoria: {organization_id}/{third_party_id | 'org'}/{uuid}-{archivo}
-- -----------------------------------------------------------------------------
create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  third_party_id   uuid,
  storage_path     text not null unique,
  file_name        text not null check (char_length(file_name) between 1 and 255),
  mime_type        text not null,
  size_bytes       bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  uploaded_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  foreign key (third_party_id, organization_id)
    references public.third_parties (id, organization_id) on delete cascade,
  check (split_part(storage_path, '/', 1) = organization_id::text),
  check (split_part(storage_path, '/', 2) = coalesce(third_party_id::text, 'org'))
);

create index documents_org_idx on public.documents (organization_id, created_at desc);
create index documents_third_party_idx on public.documents (third_party_id);

-- RLS -------------------------------------------------------------------------
alter table public.third_parties     enable row level security;
alter table public.third_party_users enable row level security;
alter table public.documents         enable row level security;

create policy third_parties_select on public.third_parties
  for select to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.read')
         or public.is_third_party_user(id));
create policy third_parties_insert on public.third_parties
  for insert to authenticated
  with check (public.has_org_permission(organization_id, 'third_parties.manage'));
create policy third_parties_update on public.third_parties
  for update to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.manage'))
  with check (public.has_org_permission(organization_id, 'third_parties.manage'));
create policy third_parties_delete on public.third_parties
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.manage'));

create policy third_party_users_select on public.third_party_users
  for select to authenticated
  using (user_id = (select auth.uid())
         or public.has_org_permission(organization_id, 'third_parties.read'));
create policy third_party_users_write on public.third_party_users
  for all to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.manage'))
  with check (public.has_org_permission(organization_id, 'third_parties.manage'));

create policy documents_select on public.documents
  for select to authenticated
  using (public.has_org_permission(organization_id, 'documents.read')
         or (third_party_id is not null and public.is_third_party_user(third_party_id)));
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (public.has_org_permission(organization_id, 'documents.manage')
         or (third_party_id is not null and public.is_third_party_user(third_party_id)))
  );
create policy documents_delete on public.documents
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'documents.manage'));

-- Auditoría -------------------------------------------------------------------
create trigger audit_third_parties
  after insert or update or delete on public.third_parties
  for each row execute function public.audit_row_change();
create trigger audit_third_party_users
  after insert or delete on public.third_party_users
  for each row execute function public.audit_row_change('user_id');
create trigger audit_documents
  after insert or delete on public.documents
  for each row execute function public.audit_row_change();

-- -----------------------------------------------------------------------------
-- Supabase Storage: bucket privado y políticas por organización.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 26214400,
  array['application/pdf','image/png','image/jpeg',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
on conflict (id) do nothing;

-- Convierte un segmento de ruta a uuid sin lanzar error si no es válido.
create or replace function public.try_uuid(value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

create or replace function public.can_access_document_path(object_name text, write_access boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with parts as (
    select public.try_uuid(split_part(object_name, '/', 1)) as org_id,
           split_part(object_name, '/', 2) as scope
  )
  select coalesce((
    select case
      when p.org_id is null then false
      when public.has_org_permission(p.org_id,
             case when write_access then 'documents.manage' else 'documents.read' end) then true
      when p.scope <> 'org' and public.try_uuid(p.scope) is not null then exists (
        select 1 from public.third_party_users u
        join public.organizations o on o.id = u.organization_id
        where u.third_party_id = public.try_uuid(p.scope)
          and u.organization_id = p.org_id
          and u.user_id = (select auth.uid())
          and o.status = 'active'
      )
      else false
    end
    from parts p
  ), false);
$$;

create policy documents_bucket_select on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name, false));
create policy documents_bucket_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and public.can_access_document_path(name, true));
create policy documents_bucket_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and public.has_org_permission(public.try_uuid(split_part(name, '/', 1)), 'documents.manage'));
