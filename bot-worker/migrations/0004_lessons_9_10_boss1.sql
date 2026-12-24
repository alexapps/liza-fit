-- Add Deep Core Challenge Lesson 9, Lesson 10, and dedicated Boss 1 (after Stage 1 / Lesson 3).
-- Also update Lesson 3 with Liza's real YouTube title and clear temporary boss flags on Lessons 5 & 8.

-- 1. Temporarily shift order_num on lessons 4..8 to avoid UNIQUE(order_num) collisions when inserting Boss 1 at position 4.
UPDATE core_lessons SET order_num = order_num + 100 WHERE id IN (4, 5, 6, 7, 8);

-- 2. Update Lesson 3 with Liza's real YouTube title and move it into Stage 1 (Lessons 1–3 + Boss 1).
UPDATE core_lessons SET
	stage      = 1,
	title_json = '{"uk":"Урок 3 · Постанова нейтралі тіла та стабілізація тазу","ru":"Урок 3 · Постановка нейтрали тела и стабилизация таза","en":"Lesson 3 · Neutral Body Alignment & Pelvic Stability"}',
	desc_json  = '{"uk":"Постанова нейтралі тіла, її утримання під час руху та впевнена стабілізація тазу.","ru":"Постановка нейтрали тела, её удержание во время движения и уверенная стабилизация таза.","en":"Finding and holding neutral body alignment with steady pelvic stabilization."}',
	equip_json = '{"uk":"Килимок","ru":"Коврик","en":"Mat"}'
WHERE id = 3;

-- 3. Insert dedicated Boss 1 right after Lesson 3 (end of Stage 1: Base & Breath).
INSERT INTO core_lessons (id, order_num, stage, title_json, desc_json, equip_json, video_provider, video_ref, duration_sec, is_free, is_boss, xp_reward, active) VALUES
(11, 4, 1,
 '{"uk":"БОС 1 · Базовий контроль кору","ru":"БОСС 1 · Базовый контроль кора","en":"BOSS 1 · Base Core Control"}',
 '{"uk":"Контрольний челендж після 1-го етапу! 8-хвилинна перевірка базового контролю глибокого кору — подвійні бали +200 XP та бейдж.","ru":"Контрольный челлендж после 1-го этапа! 8-минутная проверка базового контроля глубокого кора — двойные баллы +200 XP и бейдж.","en":"Stage 1 capstone check! An 8-minute test of your base deep core control for double +200 XP and your Boss badge."}',
 '{"uk":"Килимок","ru":"Коврик","en":"Mat"}',
 'youtube', '7E12qi-q6K8', 492, 0, 1, 200, 1);

-- 4. Restore final order_num for Lessons 4..7 (Stage 2) and Lesson 8 (Stage 3), clearing old boss flags on Lessons 5 & 8.
UPDATE core_lessons SET order_num = 5, stage = 2 WHERE id = 4;

UPDATE core_lessons SET
	order_num  = 6,
	stage      = 2,
	is_boss    = 0,
	xp_reward  = 100,
	title_json = '{"uk":"Урок 5 · Ротації в грудній клітині та стабілізація","ru":"Урок 5 · Ротации в грудной клетке и стабилизация","en":"Lesson 5 · Thoracic Rotations & Stability"}',
	desc_json  = '{"uk":"Ротації в грудній клітині та її стабілізація з лавкою і легкою кільцевою резиною для глибокої роботи кору.","ru":"Ротации в грудной клетке и её стабилизация со скамьёй и лёгкой кольцевой резиной для глубокой работы кора.","en":"Thoracic rotations and stability with a bench and light loop band for deep core engagement."}'
WHERE id = 5;

UPDATE core_lessons SET order_num = 7, stage = 2 WHERE id = 6;
UPDATE core_lessons SET order_num = 8, stage = 2 WHERE id = 7;

UPDATE core_lessons SET
	order_num  = 9,
	stage      = 3,
	is_boss    = 0,
	xp_reward  = 100,
	title_json = '{"uk":"Урок 8 · Ротації в планках та привідні м’язи","ru":"Урок 8 · Ротации в планках и приводящие мышцы","en":"Lesson 8 · Plank Rotations & Adductors"}',
	desc_json  = '{"uk":"Ротації в грудному відділі в планках і робота з привідними м’язами з гантелею 2–3 кг та лавкою.","ru":"Ротации в грудном отделе в планках и работа с приводящими мышцами с гантелью 2–3 кг и скамьёй.","en":"Thoracic rotations in planks and adductor work with a 2–3 kg dumbbell and bench."}'
WHERE id = 8;

-- 5. Insert Lesson 9 and Lesson 10 in Stage 3.
INSERT INTO core_lessons (id, order_num, stage, title_json, desc_json, equip_json, video_provider, video_ref, duration_sec, is_free, is_boss, xp_reward, active) VALUES
(9, 10, 3,
 '{"uk":"Урок 9 · Грудний відділ та латеральна стабілізація","ru":"Урок 9 · Грудной отдел и латеральная стабилизация","en":"Lesson 9 · Thoracic Mobility & Lateral Stabilization"}',
 '{"uk":"Глибока робота з грудним відділом і латеральною стабілізацією корпусу з гантелею 2–4 кг, мініболом і лавкою.","ru":"Глубокая работа с грудным отделом и латеральной стабилизацией корпуса с гантелью 2–4 кг, миниболом и скамьёй.","en":"Deep thoracic work and lateral trunk stabilization with a 2–4 kg dumbbell, mini ball and bench."}',
 '{"uk":"Килимок, гантеля 2–4 кг, мінібол, лавка / стілець","ru":"Коврик, гантель 2–4 кг, минибол, скамья / стул","en":"Mat, 2–4 kg dumbbell, mini ball, bench / chair"}',
 'youtube', '4J98EhziIgM', 2198, 0, 0, 100, 1),
(10, 11, 3,
 '{"uk":"Урок 10 · Кор стоячи, грудний відділ та латеральна стабілізація","ru":"Урок 10 · Кор стоя, грудной отдел и латеральная стабилизация","en":"Lesson 10 · Standing Core, Thoracic & Lateral Stability"}',
 '{"uk":"Комплексне функціональне тренування: робота з грудним відділом, кор стоячи та латеральна стабілізація з лавкою, резиною і гантелею.","ru":"Комплексная функциональная тренировка: грудной отдел, кор стоя и латеральная стабилизация со скамьёй, резиной и гантелью.","en":"Full functional flow: thoracic work, standing core and lateral stabilization with a bench, loop band and dumbbell."}',
 '{"uk":"Килимок, лавка / стілець, кільцева резина, гантеля","ru":"Коврик, скамья / стул, кольцевая резина, гантель","en":"Mat, bench / chair, loop band, dumbbell"}',
 'youtube', 'i_xkqYbchrk', 2172, 0, 0, 100, 1);
