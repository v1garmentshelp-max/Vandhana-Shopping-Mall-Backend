BEGIN;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS booking_reference text;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS courier_id text;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS courier_name text;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS parcel jsonb;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS operation jsonb;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS awb_history jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS cancellation_reason text;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.reverse_shipments ADD COLUMN IF NOT EXISTS reassigned_at timestamptz;
CREATE INDEX IF NOT EXISTS reverse_shipments_request_latest ON public.reverse_shipments(request_id,id DESC);
COMMIT;

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema='public' AND table_name='reverse_shipments'
  AND column_name IN ('booking_reference','courier_id','courier_name','parcel','operation','awb_history','cancelled_at','reassigned_at','cancellation_reason')
ORDER BY column_name;
