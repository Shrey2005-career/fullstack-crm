CREATE TABLE public.leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    title text NOT NULL CHECK (title ~ '[^[:space:]]'),
    stage text NOT NULL DEFAULT 'new'
        CHECK (stage IN ('new', 'qualified', 'proposal', 'won', 'lost')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT leads_owner_customer_fk FOREIGN KEY (owner_id, customer_id)
        REFERENCES public.customers (owner_id, id) ON DELETE RESTRICT
);

CREATE INDEX leads_owner_created_id_idx
    ON public.leads (owner_id, created_at DESC, id DESC);
CREATE INDEX leads_owner_stage_created_id_idx
    ON public.leads (owner_id, stage, created_at DESC, id DESC);
CREATE INDEX leads_owner_customer_idx ON public.leads (owner_id, customer_id);
