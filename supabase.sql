-- Cole TUDO isto no Supabase: "SQL Editor" > New query > Run. Pode rodar de novo sem problema.

-- 1) Cadastro: só nome + e-mail (+ confirmação de 18 anos)
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  nome text not null,
  email text not null
);
alter table public.clientes add column if not exists maior18_em timestamptz;
create unique index if not exists clientes_email_unico on public.clientes (lower(email));

-- Se a tabela já existia da versão antiga (açaí), libera as colunas que não são mais usadas
do $$
declare c text;
begin
  foreach c in array array['telefone','senha_hash','cep','rua','numero','bairro','cidade','estado'] loop
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='clientes' and column_name=c) then
      execute format('alter table public.clientes alter column %I drop not null', c);
    end if;
  end loop;
end $$;

-- 2) Pedidos
create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pagamento_id text not null unique,      -- id do Pix na Bunni Pay
  pedido_ref text,
  produto_id text,
  produto_nome text,
  valor_centavos integer,
  status text not null default 'aguardando_pagamento',  -- aguardando_pagamento | pago | entregue...
  pago_em timestamptz,
  cliente_nome text
);
alter table public.pedidos add column if not exists cliente_id uuid references public.clientes(id);
alter table public.pedidos add column if not exists cliente_email text;

-- 3) Segurança: ninguém de fora lê ou grava. Só o seu servidor (chave secreta).
alter table public.clientes enable row level security;
alter table public.pedidos enable row level security;
revoke all on table public.clientes from anon, authenticated;
revoke all on table public.pedidos from anon, authenticated;
grant select, insert, update, delete on table public.clientes to service_role;
grant select, insert, update, delete on table public.pedidos to service_role;
