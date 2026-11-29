-- Persistent realtime rooms for OBS Browser Source & Overlay Motion Studio sync
CREATE TABLE IF NOT EXISTS public.overlay_rooms (
  room_id text PRIMARY KEY CHECK (room_id ~ '^[a-zA-Z0-9_-]{4,64}$'),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  presets jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure full row values are included in Realtime WAL updates even for large jsonb configs
ALTER TABLE public.overlay_rooms REPLICA IDENTITY FULL;

ALTER TABLE public.overlay_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read overlay_rooms" ON public.overlay_rooms;
DROP POLICY IF EXISTS "Room upsert insert overlay_rooms" ON public.overlay_rooms;
DROP POLICY IF EXISTS "Room upsert update overlay_rooms" ON public.overlay_rooms;

CREATE POLICY "Public read overlay_rooms"
  ON public.overlay_rooms FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Room upsert insert overlay_rooms"
  ON public.overlay_rooms FOR INSERT TO anon, authenticated
  WITH CHECK (
    room_id ~ '^[a-zA-Z0-9_-]{4,64}$'
    AND pg_column_size(config) <= 3000000
    AND pg_column_size(presets) <= 3000000
  );

CREATE POLICY "Room upsert update overlay_rooms"
  ON public.overlay_rooms FOR UPDATE TO anon, authenticated
  USING (room_id ~ '^[a-zA-Z0-9_-]{4,64}$')
  WITH CHECK (
    room_id ~ '^[a-zA-Z0-9_-]{4,64}$'
    AND pg_column_size(config) <= 3000000
    AND pg_column_size(presets) <= 3000000
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'overlay_rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.overlay_rooms;
  END IF;
END
$$;
