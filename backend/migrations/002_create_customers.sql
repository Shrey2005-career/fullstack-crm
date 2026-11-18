CREATE TABLE public.customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
    name text NOT NULL CHECK (name ~ '[^[:space:]]'),
    company text,
    email text,
    phone text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner_id, id)
);

CREATE INDEX customers_owner_created_id_idx
    ON public.customers (owner_id, created_at DESC, id DESC);
