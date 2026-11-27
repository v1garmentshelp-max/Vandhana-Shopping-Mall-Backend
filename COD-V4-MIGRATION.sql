-- V1 Garments COD v4 — run on the same production database, after backup, before deploying backend.
BEGIN;
ALTER TABLE public.return_requests
  ADD COLUMN IF NOT EXISTS refund_exception_reason text,
  ADD COLUMN IF NOT EXISTS refund_exception_note text,
  ADD COLUMN IF NOT EXISTS refund_exception_at timestamptz;
COMMIT;
