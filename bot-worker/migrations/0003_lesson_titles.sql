-- Update Deep Core Challenge lessons 1, 4, 5, 6, 7, 8 with Liza's real YouTube titles & equipment.
-- Lessons 2 & 3 keep draft copy until Liza updates them.

UPDATE core_lessons SET
	title_json = '{"uk":"Урок 1 · Дихання, мобільність грудного відділу та стабілізація таза","ru":"Урок 1 · Дыхание, мобильность грудного отдела и стабилизация таза","en":"Lesson 1 · Breathing, Thoracic Mobility & Pelvic Stability"}',
	desc_json  = '{"uk":"Дихання, мобільність грудного відділу та стабілізація таза — м’який базовий старт для глибокого кору.","ru":"Дыхание, мобильность грудного отдела и стабилизация таза — мягкий базовый старт для глубокого кора.","en":"Breathing, thoracic mobility and pelvic stability — a mindful foundation for your deep core."}',
	equip_json = '{"uk":"Килимок","ru":"Коврик","en":"Mat"}'
WHERE id = 1;

UPDATE core_lessons SET
	title_json = '{"uk":"Урок 4 · Привідні м’язи та стабілізація корпусу","ru":"Урок 4 · Приводящие мышцы и стабилизация корпуса","en":"Lesson 4 · Adductors & Core Stabilization"}',
	desc_json  = '{"uk":"Робота з привідними м’язами стегна та стабілізація корпусу з мініболом для глибокого включення центру.","ru":"Работа с приводящими мышцами бедра и стабилизация корпуса с миниболом для глубокого включения центра.","en":"Inner thigh (adductor) engagement and trunk stabilization with a mini ball for deep core activation."}',
	equip_json = '{"uk":"Килимок, мінібол","ru":"Коврик, минибол","en":"Mat, mini ball"}'
WHERE id = 4;

UPDATE core_lessons SET
	title_json = '{"uk":"Урок 5 · МІНІ-БОС: Ротації в грудній клітині та стабілізація","ru":"Урок 5 · МИНИ-БОСС: Ротации в грудной клетке и стабилизация","en":"Lesson 5 · MINI-BOSS: Thoracic Rotations & Stability"}',
	desc_json  = '{"uk":"Контрольний челендж середини курсу! Ротації в грудній клітині та її стабілізація з лавкою і легкою кільцевою резиною — подвійні XP.","ru":"Контрольный челлендж середины курса! Ротации в грудной клетке и её стабилизация с лавкой и лёгкой кольцевой резиной — двойные XP.","en":"Mid-course capstone! Thoracic rotations and stability with a bench and light loop band — double XP."}',
	equip_json = '{"uk":"Килимок, лавка / стілець, легка кільцева резина","ru":"Коврик, скамья / стул, лёгкая кольцевая резина","en":"Mat, bench / chair, light loop band"}'
WHERE id = 5;

UPDATE core_lessons SET
	title_json = '{"uk":"Урок 6 · Робота з кором стоячи, рівновага та таз","ru":"Урок 6 · Работа с кором стоя, равновесие и таз","en":"Lesson 6 · Standing Core, Balance & Pelvic Control"}',
	desc_json  = '{"uk":"Робота з кором стоячи, розвиток рівноваги та стабілізація таза з легкою кільцевою резиною і лавкою.","ru":"Работа с кором стоя, развитие равновесия и стабилизация таза с лёгкой кольцевой резиной и скамьёй.","en":"Standing core work, balance training and pelvic stabilization with a light loop band and bench."}',
	equip_json = '{"uk":"Килимок, легка кільцева резина, лавка / стілець","ru":"Коврик, лёгкая кольцевая резина, скамья / стул","en":"Mat, light loop band, bench / chair"}'
WHERE id = 6;

UPDATE core_lessons SET
	title_json = '{"uk":"Урок 7 · Утримання ребер та ротації з гантелею","ru":"Урок 7 · Удержание рёбер и ротации с гантелью","en":"Lesson 7 · Rib Control & Weighted Thoracic Rotations"}',
	desc_json  = '{"uk":"Утримання ребер, ротації в грудному відділі з вагою та стабілізація корпусу з гантелею 2–4 кг.","ru":"Удержание рёбер, ротации в грудном отделе с весом и стабилизация корпуса с гантелью 2–4 кг.","en":"Rib-cage control, weighted thoracic rotations and trunk stability with a 2–4 kg dumbbell."}',
	equip_json = '{"uk":"Килимок, гантеля 2–4 кг","ru":"Коврик, гантель 2–4 кг","en":"Mat, 2–4 kg dumbbell"}'
WHERE id = 7;

UPDATE core_lessons SET
	title_json = '{"uk":"Урок 8 · ФІНАЛЬНИЙ БОС: Ротації в планках та привідні м’язи","ru":"Урок 8 · ФИНАЛЬНЫЙ БОСС: Ротации в планках и приводящие мышцы","en":"Lesson 8 · FINAL BOSS: Plank Rotations & Adductors"}',
	desc_json  = '{"uk":"Фінальне випробування курсу! Ротації в грудному відділі в планках і робота з привідними м’язами з гантелею 2–3 кг та лавкою — +250 XP і корона.","ru":"Финальное испытание курса! Ротации в грудном отделе в планках и работа с приводящими мышцами с гантелью 2–3 кг и скамьёй — +250 XP и корона.","en":"The capstone challenge! Thoracic rotations in planks and adductor work with a 2–3 kg dumbbell and bench — +250 XP and Finisher crown."}',
	equip_json = '{"uk":"Килимок, гантеля 2–3 кг, лавка / стілець","ru":"Коврик, гантель 2–3 кг, скамья / стул","en":"Mat, 2–3 kg dumbbell, bench / chair"}'
WHERE id = 8;
