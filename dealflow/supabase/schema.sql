-- Minimal persistence used by the running app (whole-state JSON document, serialised in-process).
create table if not exists public.dealflow_state (
  id int primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.dealflow_state enable row level security; -- no policies: only the service-role key (server-side) can access
