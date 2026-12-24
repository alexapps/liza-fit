-- Add Boss 2 after Lesson 6 (end of Stage 2) and 2 bonus Freeze ("Заморозка") mobility practices.
-- Also add `lesson_type` ('main' | 'freeze') so Freeze recovery videos stay server-gated without
-- affecting main lesson progression or triggering the 16-hour cooldown.

ALTER TABLE core_lessons ADD COLUMN lesson_type TEXT NOT NULL DEFAULT 'main';

-- 1. Temporarily shift order_num on lessons 7..10 to avoid UNIQUE(order_num) collisions when inserting Boss 2 at position 8.
UPDATE core_lessons SET order_num = order_num + 100 WHERE id IN (7, 8, 9, 10);

-- 2. Insert Boss 2 right after Lesson 6 (end of Stage 2: Stability, Rotations & Boss 2).
INSERT INTO core_lessons (id, order_num, stage, title_json, desc_json, equip_json, video_provider, video_ref, duration_sec, is_free, is_boss, xp_reward, active, lesson_type) VALUES
(12, 8, 2,
 '{"uk":"БОС 2 · Контроль та латеральна стабілізація","ru":"БОСС 2 · Контроль и латеральная стабилизация","en":"BOSS 2 · Control & Lateral Stabilization"}',
 '{"uk":"Контрольний челендж після 2-го етапу! 11-хвилинна перевірка контролю корпусу та латеральної стабілізації — подвійні бали +200 XP та бейдж.","ru":"Контрольный челлендж после 2-го этапа! 11-минутная проверка контроля корпуса и латеральной стабилизации — двойные баллы +200 XP и бейдж.","en":"Stage 2 capstone check! An 11-minute test of trunk control and lateral stabilization for double +200 XP and your Boss badge."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', 'cz3D_KkFbRg', 694, 0, 1, 200, 1, 'main');

-- 3. Restore final order_num for Lessons 7..10 in Stage 3 (leading up to Final Boss — Coming Soon).
UPDATE core_lessons SET order_num = 9,  stage = 3 WHERE id = 7;
UPDATE core_lessons SET order_num = 10, stage = 3 WHERE id = 8;
UPDATE core_lessons SET order_num = 11, stage = 3 WHERE id = 9;
UPDATE core_lessons SET order_num = 12, stage = 3 WHERE id = 10;

-- 4. Insert 2 bonus Freeze ("Заморозка") thoracic mobility & recovery practices.
INSERT INTO core_lessons (id, order_num, stage, title_json, desc_json, equip_json, video_provider, video_ref, duration_sec, is_free, is_boss, xp_reward, active, lesson_type) VALUES
(13, 101, 0,
 '{"uk":"Заморозка 1 · МФР рол і мобільність грудного відділу","ru":"Заморозка 1 · МФР ролл и мобильность грудного отдела","en":"Freeze 1 · Foam Roller MFR & Thoracic Mobility"}',
 '{"uk":"М’яка практика відновлення з ролом для міофасціального релізу та розкриття грудного відділу. Доступна навіть у паузі між уроками — перше проходження дарує +1 🛡️ щит заморозки та +50 XP.","ru":"Мягкая практика восстановления с роллом для миофасциального релиза и раскрытия грудного отдела. Доступна даже в паузе между уроками — первое прохождение дарит +1 🛡️ щит заморозки и +50 XP.","en":"Gentle recovery session with a foam roller for myofascial release and thoracic mobility. Available anytime (even during cooldown) — first completion awards +1 🛡️ Freeze Shield and +50 XP."}',
 '{"uk":"Килимок, рол для МФР","ru":"Коврик, ролл для МФР","en":"Mat, MFR foam roller"}',
 'youtube', 'IsFuIu6NyM8', 1008, 0, 0, 50, 1, 'freeze'),
(14, 102, 0,
 '{"uk":"Заморозка 2 · Гантеля 1–2 кг, йога-блок і мобільність","ru":"Заморозка 2 · Гантель 1–2 кг, йога-блок и мобильность","en":"Freeze 2 · 1–2 kg Dumbbell, Yoga Block & Mobility"}',
 '{"uk":"М’яка практика на мобільність грудного відділу з легкою гантелею та йога-блоком для днів відновлення. Доступна навіть у паузі між уроками — перше проходження дарує +1 🛡️ щит заморозки та +50 XP.","ru":"Мягкая практика на мобильность грудного отдела с лёгкой гантелью и йога-блоком для дней восстановления. Доступна даже в паузе между уроками — первое прохождение дарит +1 🛡️ щит заморозки и +50 XP.","en":"Gentle thoracic mobility session with a 1–2 kg dumbbell and yoga block for recovery days. Available anytime (even during cooldown) — first completion awards +1 🛡️ Freeze Shield and +50 XP."}',
 '{"uk":"Килимок, гантеля 1–2 кг, йога-блок","ru":"Коврик, гантель 1–2 кг, йога-блок","en":"Mat, 1–2 kg dumbbell, yoga block"}',
 'youtube', 'B4UHf32vdj4', 957, 0, 0, 50, 1, 'freeze');
