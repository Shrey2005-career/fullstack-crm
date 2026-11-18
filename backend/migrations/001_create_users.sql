CREATE TABLE public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_email_canonical CHECK (
        email <> '' AND email = lower(email) AND email !~ '[[:space:]]'
    ),
    CONSTRAINT users_password_hash_argon2id CHECK (
        password_hash LIKE '$argon2id$%'
    )
);
