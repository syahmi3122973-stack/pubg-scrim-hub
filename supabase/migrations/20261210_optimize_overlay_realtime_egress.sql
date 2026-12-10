-- Reduce Supabase Realtime Postgres WAL egress on overlay_rooms:
-- Live updates travel over Cloudflare Durable Objects (or Supabase Broadcast fallback),
-- so Postgres no longer needs to emit full old+new 40KB WAL rows on every score click.
ALTER TABLE public.overlay_rooms REPLICA IDENTITY DEFAULT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'overlay_rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.overlay_rooms;
  END IF;
END
$$;
