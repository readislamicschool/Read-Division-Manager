-- ============================================================================
-- Optional Sample Seed Data for READ Online Islamic School
-- Run AFTER schema.sql in Supabase SQL Editor if you want demo records.
-- ============================================================================

insert into public.teachers (name, email, specialization, max_divisions, unavailable_times, unavailable_ranges)
values
  ('Ustadh Ahmad Al-Farsi', 'ahmad@readschool.edu', 'Hifz & Tajweed', 5, array[time '10:30:00', time '11:30:00'], '[{"from":"10:30","to":"12:00"}]'::jsonb),
  ('Ustadha Fatima Zahra', 'fatima@readschool.edu', 'Qaida & Level 1-5', 6, array[time '21:00:00'], '[{"from":"13:00","to":"16:00"}]'::jsonb),
  ('Ustadh Bilal Siddiqui', 'bilal@readschool.edu', 'Arabic & Tafsir', 5, array[]::time[], '[{"from":"06:00","to":"09:00"}]'::jsonb),
  ('Ustadha Aisha Rahman', 'aisha@readschool.edu', 'Tajweed & Fiqh', 6, array[]::time[], '[]'::jsonb),
  ('Ustadh Yusuf Mansoor', 'yusuf@readschool.edu', 'Advanced Recitation', 4, array[time '06:30:00'], '[]'::jsonb)
on conflict (email) do nothing;
