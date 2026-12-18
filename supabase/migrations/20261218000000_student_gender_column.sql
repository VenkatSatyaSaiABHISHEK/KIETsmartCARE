-- Add optional gender and email columns to students table for Excel import and profile editing
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT;
