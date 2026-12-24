// Education & onboarding layer content for non-gamers (uk / ru / en).
// Written in Coach Liz's warm, supportive, zero-jargon tone so people unfamiliar
// with gamification understand every icon, term, and step without feeling intimidated.

import type { Lang, LocalizedText } from "../shared/types.ts";

export interface TourSlide {
	id: string;
	eyebrow: LocalizedText;
	title: LocalizedText;
	lead: LocalizedText;
	visual: "loop" | "hud" | "lessons" | "rewards";
	bullets: { icon: string; title: LocalizedText; text: LocalizedText }[];
}

export interface HowToStep {
	num: string;
	icon: string;
	title: LocalizedText;
	text: LocalizedText;
}

export interface GlossaryItem {
	id: string;
	icon: string;
	badge?: LocalizedText;
	term: LocalizedText;
	plainName: LocalizedText;
	desc: LocalizedText;
	tip?: LocalizedText;
}

export const TOUR_SLIDES: TourSlide[] = [
	{
		id: "welcome",
		eyebrow: {
			uk: "Крок 1 з 4 • Без складних правил",
			ru: "Шаг 1 из 4 • Без сложных правил",
			en: "Step 1 of 4 • No gaming skills needed",
		},
		title: {
			uk: "ЦЕ НЕ ГРА, А ТВІЙ ДРУЖНІЙ ЩОДЕННИК",
			ru: "ЭТО НЕ ИГРА, А ТВОЙ ДРУЖНЫЙ ДНЕВНИК",
			en: "NOT A GAME — YOUR FRIENDLY TRACKER",
		},
		lead: {
			uk: "Тобі не потрібно знати ігри чи правила. Ігрові дрібниці тут лише для того, щоб було легше не кидати курс і бачити свій реальний прогрес.",
			ru: "Тебе не нужно разбираться в играх. Игровые элементы здесь только для того, чтобы было проще не бросать курс и видеть свой прогресс.",
			en: "You don't need to be a gamer. The small playful elements are simply here to help you stay consistent and celebrate real progress.",
		},
		visual: "loop",
		bullets: [
			{
				icon: "▶️",
				title: { uk: "1. Увімкни активний урок", ru: "1. Включи активный урок", en: "1. Play the active lesson" },
				text: {
					uk: "Він підсвічений червоним. Натисни — відкриється відео, а екран телефону сам не згасне.",
					ru: "Он подсвечен красным. Нажми — откроется видео, а экран телефона сам не погаснет.",
					en: "It's highlighted in red. Tap to open the video — your screen stays awake automatically.",
				},
			},
			{
				icon: "✅",
				title: { uk: "2. Натисни «Виконано»", ru: "2. Нажми «Выполнено»", en: "2. Tap «Completed»" },
				text: {
					uk: "Після відео за 5 секунд відміть, як почувається поперек і кор — ми збережемо урок і нарахуємо бали.",
					ru: "После видео за 5 секунд отметь, как чувствует себя поясница и кор — мы засчитаем урок и начислим баллы.",
					en: "Take 5 seconds to log how your body and lower back feel — we save your workout and award points.",
				},
			},
			{
				icon: "💤",
				title: { uk: "3. Відпочинь і повертайся", ru: "3. Отдохни и возвращайся", en: "3. Rest and come back" },
				text: {
					uk: "Ідеальний темп — 3–4 рази на тиждень. Щодня тренуватися не потрібно!",
					ru: "Идеальный темп — 3–4 раза в неделю. Каждый день тренироваться не нужно!",
					en: "The ideal pace is 3–4 times a week. You do NOT need to train every single day!",
				},
			},
		],
	},
	{
		id: "hud",
		eyebrow: {
			uk: "Крок 2 з 4 • Три значки вгорі екрана",
			ru: "Шаг 2 из 4 • Три значка наверху экрана",
			en: "Step 2 of 4 • The 3 badges at the top",
		},
		title: {
			uk: "ЩО ОЗНАЧАЮТЬ ⚡ XP, 🔥 ТА 🛡️",
			ru: "ЧТО ОЗНАЧАЮТ ⚡ XP, 🔥 И 🛡️",
			en: "WHAT ⚡ XP, 🔥 AND 🛡️ MEAN",
		},
		lead: {
			uk: "Угорі завжди видно три показники. Ти можеш натиснути на будь-який із них у будь-який момент, щоб згадати, що він означає.",
			ru: "Наверху всегда видны три показателя. Можно нажать на любой из них в любой момент, чтобы быстро вспомнить, что он значит.",
			en: "You'll always see three pills at the top. Tap any of them anytime for a quick reminder.",
		},
		visual: "hud",
		bullets: [
			{
				icon: "⚡",
				title: { uk: "XP — це твої бали активності", ru: "XP — это твои баллы активности", en: "XP — your activity points" },
				text: {
					uk: "Як бонуси у кав’ярні: збирай за уроки й заміри, а в Профілі обмінюй на знижку −15% або розбір техніки від Лізи.",
					ru: "Как бонусы в кофейне: копи за уроки и замеры, а в Профиле меняй на скидку −15% или разбор техники от Лизы.",
					en: "Like loyalty points: earn them from workouts and check-ins, then exchange them in Profile for −15% off or a personal technique review.",
				},
			},
			{
				icon: "🔥",
				title: { uk: "Вогник — ритм-серія", ru: "Огонёк — ритм-серия", en: "Flame — your rhythm streak" },
				text: {
					uk: "Рахує тренування поспіль. Головне — займатися хоча б раз на 2–3 дні (до 72 годин), і вогник ростиме.",
					ru: "Считает тренировки подряд. Главное — заниматься хотя бы раз в 2–3 дня (до 72 часов), и огонёк будет расти.",
					en: "Counts consecutive workouts. Train at least once every 2–3 days (within 72h) to keep it growing.",
				},
			},
			{
				icon: "🛡️",
				title: { uk: "Щити — страховка від пропусків", ru: "Щиты — страховка на случай паузы", en: "Shields — your life backup" },
				text: {
					uk: "На старті є 2 щити. Якщо захворіла чи поїхала і пропустила >3 днів — щит сам збереже твій вогник.",
					ru: "На старте уже есть 2 щита. Если заболела, уехала или пропустила >3 дней — щит сам сохранит твой огонёк.",
					en: "You start with 2 shields. If life gets busy for more than 3 days, a shield activates automatically so you never lose your streak.",
				},
			},
		],
	},
	{
		id: "lessons",
		eyebrow: {
			uk: "Крок 3 з 4 • Карта уроків",
			ru: "Шаг 3 из 4 • Карта уроков",
			en: "Step 3 of 4 • Your lesson map",
		},
		title: {
			uk: "УРОКИ, «БОСИ» ТА ПАУЗА «ВІДПОЧИНОК»",
			ru: "УРОКИ, «БОССЫ» И ПАУЗА «ОТДЫХ»",
			en: "LESSONS, «BOSSES» & RECOVERY PAUSE",
		},
		lead: {
			uk: "Курс поділений на 3 етапи від простого дихання до сильного кору. Ось що означають позначки на картках уроків:",
			ru: "Курс разделён на 3 этапа — от мягкого дыхания до сильного кора. Вот что значат метки на карточках уроков:",
			en: "The course has 3 progressive stages, from gentle breathing to a strong core. Here is what the lesson labels mean:",
		},
		visual: "lessons",
		bullets: [
			{
				icon: "👑",
				title: { uk: "«Бос 1» і «Бос 2» — не страшно", ru: "«Босс 1» и «Босс 2» — не страшно", en: "«Boss 1» & «Boss 2» — nothing scary" },
				text: {
					uk: "У відеоіграх «бос» — це фінальний екзамен етапу. У нас це короткі контрольні челенджі (Бос 1 після 3-го уроку, Бос 2 після 6-го уроку, а Фінальний Бос — вже скоро) із подвійними балами XP.",
					ru: "В играх «босс» — это экзамен в конце этапа. У нас это короткие контрольные челленджи (Босс 1 после 3-го урока, Босс 2 после 6-го урока, а Финальный Босс — уже скоро) с двойными баллами XP.",
					en: "In games, a «boss» is a chapter finale. Here they are short focused check-ins (Boss 1 after Lesson 3, Boss 2 after Lesson 6, and Final Boss coming soon) with double XP.",
				},
			},
			{
				icon: "⏳",
				title: { uk: "Пауза «Відпочинок» (16 год)", ru: "Пауза «Отдых» (16 ч)", en: "«Recovery» pause (16h)" },
				text: {
					uk: "Після нового уроку наступний відкривається не одразу — м’язам кору потрібен час на відновлення. Пройдені уроки можна повторювати будь-коли!",
					ru: "После нового урока следующий открывается через паузу — мышцам кора нужно восстановиться. Пройденные уроки можно повторять в любой день!",
					en: "After a new lesson, the next one waits 16h so your core recovers properly. You can always repeat completed lessons!",
				},
			},
			{
				icon: "🔒",
				title: { uk: "Уроки йдуть по черзі", ru: "Уроки открываются по порядку", en: "Step-by-step order" },
				text: {
					uk: "Перший урок повністю безкоштовний. Наступні відкриваються по кроках, щоб техніка була безпечною для спини.",
					ru: "Первый урок полностью бесплатный. Дальше уроки открываются по шагам, чтобы техника была безопасной для спины.",
					en: "Lesson 1 is completely free. Lessons unlock in order to keep your technique safe for your back.",
				},
			},
		],
	},
	{
		id: "rewards",
		eyebrow: {
			uk: "Крок 4 з 4 • Подарунки без стресу",
			ru: "Шаг 4 из 4 • Подарки без стресса",
			en: "Step 4 of 4 • Rewards without pressure",
		},
		title: {
			uk: "СКРИНЯ, РЕЙТИНГ І ТАЄМНИЙ ПРОФІЛЬ",
			ru: "СУНДУК, РЕЙТИНГ И ЛИЧНЫЙ ПРОФИЛЬ",
			en: "CHEST, LEADERBOARD & PRIVATE PROFILE",
		},
		lead: {
			uk: "Три приємні розділи внизу екрана, які перетворюють регулярність на реальну користь для тебе:",
			ru: "Три простых раздела внизу экрана, которые превращают регулярность в приятные бонусы:",
			en: "Three simple tabs at the bottom that turn your consistency into real perks:",
		},
		visual: "rewards",
		bullets: [
			{
				icon: "🎁",
				title: { uk: "Скриня тижня (3 тренування)", ru: "Сундук недели (3 тренировки)", en: "Weekly Chest (3 workouts)" },
				text: {
					uk: "Зроби 3 будь-які уроки за тиждень — і відкриється корисний міні-гайд від Лізи прямо всередині додатку.",
					ru: "Сделай 3 любых урока за неделю — и откроется полезный мини-гайд от Лизы прямо внутри приложения.",
					en: "Finish any 3 workouts in a week to unlock a bonus mini-guide from Liza right inside the app.",
				},
			},
			{
				icon: "🏆",
				title: { uk: "Рейтинг — анонімний і дружній", ru: "Рейтинг — анонимный и без давления", en: "Rating — private & friendly" },
				text: {
					uk: "Можеш поставити будь-який псевдонім. Щопонеділка все починається з нуля — це просто підтримка, а не перегони.",
					ru: "Можно поставить любой псевдоним. Каждый понедельник всё начинается с нуля — это просто поддержка, а не гонка.",
					en: "Set any nickname you like. It resets every Monday — just gentle community motivation, zero pressure.",
				},
			},
			{
				icon: "📏",
				title: { uk: "Трекер талії бачиш лише ти", ru: "Трекер талии видишь только ты", en: "Waist tracker is 100% private" },
				text: {
					uk: "У вкладці «Профіль» можна записувати об’єм талії раз на тиждень (+150 XP) і обмінювати XP на подарунки.",
					ru: "Во вкладке «Профиль» можно записывать объём талии раз в неделю (+150 XP) и обменивать XP на подарки.",
					en: "In Profile, log your waist once a week (+150 XP) and trade your XP for real rewards.",
				},
			},
		],
	},
];

export const HOW_TO_STEPS: HowToStep[] = [
	{
		num: "1",
		icon: "▶️",
		title: {
			uk: "Обери підсвічений урок на вкладці «Шлях»",
			ru: "Выбери подсвеченный урок на вкладке «Путь»",
			en: "Pick the highlighted lesson on «Path»",
		},
		text: {
			uk: "Натисни на велику червону кнопку вгорі або на картку з ▶. Відео відкриється одразу тут (можна також увімкнути на YouTube / ТБ).",
			ru: "Нажми на большую красную кнопку наверху или на карточку с ▶. Видео откроется прямо здесь (или можно включить на YouTube / ТВ).",
			en: "Tap the big red button at the top or the lesson card with ▶. Watch right here or cast to YouTube / TV.",
		},
	},
	{
		num: "2",
		icon: "✅",
		title: {
			uk: "Потренуйся й натисни «Тренування виконано»",
			ru: "Потренируйся и нажми «Тренировка выполнена»",
			en: "Finish the video and tap «Completed»",
		},
		text: {
			uk: "З’явиться коротке опитування на 5 секунд (оцінка навантаження і самопочуття спини). Після нього зарахується урок, бали XP і вогник серії.",
			ru: "Появится короткий опрос на 5 секунд (нагрузка и ощущения в спине). После него засчитается урок, баллы XP и огонёк серии.",
			en: "A 5-second check-in asks about intensity and how your back feels. Submit to lock in the lesson, XP points, and streak.",
		},
	},
	{
		num: "3",
		icon: "💤",
		title: {
			uk: "Займайся в комфортному ритмі 3–4 рази на тиждень",
			ru: "Занимайся в комфортном ритме 3–4 раза в неделю",
			en: "Keep a gentle rhythm: 3–4 times a week",
		},
		text: {
			uk: "Між новими уроками є пауза 16 годин для відновлення. Щоб серія 🔥 не збивалась, достатньо повертатися хоча б раз на 2–3 дні — а якщо не вийшло, виручить щит 🛡️.",
			ru: "Между новыми уроками есть пауза 16 часов на восстановление. Чтобы серия 🔥 не сбивалась, достаточно возвращаться раз в 2–3 дня — а при паузе выручит щит 🛡️.",
			en: "New lessons pause 16h for recovery. Train at least once every 2–3 days to grow your streak 🔥 — and Freeze Shields 🛡️ cover busy weeks.",
		},
	},
	{
		num: "4",
		icon: "🎁",
		title: {
			uk: "Забирай корисні гайди й реальні подарунки",
			ru: "Забирай полезные гайды и реальные подарки",
			en: "Unlock guides & real rewards",
		},
		text: {
			uk: "3 уроки за тиждень відкривають Скриню з гайдом від Лізи. А в «Профілі» ти можеш фіксувати талію (+150 XP/тиж) і міняти XP на знижку −15% чи розбір техніки.",
			ru: "3 урока за неделю открывают Сундук с гайдом от Лизы. А в «Профиле» можно записывать талию (+150 XP/нед) и менять XP на скидку −15% или разбор техники.",
			en: "3 workouts a week open Liza's bonus mini-guide. In Profile, track your waist (+150 XP/wk) and redeem XP for −15% off or a technique review.",
		},
	},
];

export const GLOSSARY_ITEMS: GlossaryItem[] = [
	{
		id: "xp",
		icon: "⚡",
		term: { uk: "XP (бали активності)", ru: "XP (баллы активности)", en: "XP (activity points)" },
		plainName: { uk: "Бонусні бали за твої зусилля", ru: "Бонусные баллы за твои усилия", en: "Bonus points for showing up" },
		desc: {
			uk: "У перекладі з ігор XP — це «досвід». Тут це просто твої бали за кожен урок (+100…200 XP), повтор (+25 XP), ранкове тренування до 11:00 (+30 XP) і щотижневий замір талії (+150 XP).",
			ru: "В играх XP означает «опыт». Здесь это просто твои баллы за каждый урок (+100…200 XP), повтор (+25 XP), утреннюю тренировку до 11:00 (+30 XP) и замер талии (+150 XP).",
			en: "Short for «experience points». Here they're simply points you earn for lessons (+100–200 XP), repeats (+25 XP), morning sessions before 11:00 (+30 XP), and weekly waist logs (+150 XP).",
		},
		tip: {
			uk: "Навіщо збирати: у Профілі 1000 XP міняються на знижку −15%, а 1800 XP — на персональний розбір техніки від Лізи.",
			ru: "Зачем копить: в Профиле 1000 XP меняются на скидку −15%, а 1800 XP — на персональный разбор техники от Лизы.",
			en: "Why collect them: trade 1000 XP in Profile for −15% off, or 1800 XP for a personal technique review by Liza.",
		},
	},
	{
		id: "streak",
		icon: "🔥",
		term: { uk: "Ритм-серія (вогник)", ru: "Ритм-серия (огонёк)", en: "Rhythm Streak (flame)" },
		plainName: { uk: "Скільки тренувань поспіль ти у ритмі", ru: "Сколько тренировок подряд ты в ритме", en: "Consecutive workouts in rhythm" },
		desc: {
			uk: "Число біля вогника показує, скільки тренувань ти виконала без довгих перерв. На відміну від суворих додатків, займатися щодня НЕ потрібно — вікно між тренуваннями аж 72 години (3 дні).",
			ru: "Число у огонька показывает, сколько тренировок ты сделала без долгих перерывов. В отличие от жёстких приложений, заниматься каждый день НЕ нужно — окно между тренировками целых 72 часа (3 дня).",
			en: "Shows how many workouts you've done without long gaps. Unlike strict apps, you don't need daily workouts — you have a healthy 72-hour (3-day) window between sessions.",
		},
		tip: {
			uk: "Кожне нове тренування в серії додає від +20 до +100 бонусних XP.",
			ru: "Каждая новая тренировка в серии добавляет от +20 до +100 бонусных XP.",
			en: "Each new lesson in your streak adds +20 to +100 bonus XP.",
		},
	},
	{
		id: "shield",
		icon: "🛡️",
		term: { uk: "Щит заморозки", ru: "Щит заморозки", en: "Freeze Shield" },
		plainName: { uk: "Автоматична страховка серії", ru: "Автоматическая страховка серии", en: "Automatic streak backup" },
		desc: {
			uk: "Якщо життя внесло корективи (поїздка, втома, хвороба) і минуло більше 72 годин — щит спрацює сам під час наступного твого тренування й збереже вогник 🔥, щоб він не обнулився.",
			ru: "Если жизнь внесла коррективы (поездка, усталость, болезнь) и прошло больше 72 часов — щит сработает сам на следующей тренировке и сохранит твой огонёк 🔥, чтобы он не обнулился.",
			en: "If life gets busy (travel, fatigue, illness) for over 72 hours, a shield triggers automatically on your next workout to protect your streak 🔥 from resetting.",
		},
		tip: {
			uk: "На старті кожна учасниця отримує 2 щити. Ще +1 щит можна отримати, поділившись карткою прогресу.",
			ru: "На старте у каждой участницы есть 2 щита. Ещё +1 щит можно получить за карточку прогресса в Stories.",
			en: "Every member starts with 2 shields, plus you can claim +1 extra shield by sharing a progress card.",
		},
	},
	{
		id: "boss",
		icon: "👑",
		term: { uk: "Бос-урок (Бос 1, Бос 2 і Фінальний Бос)", ru: "Босс-урок (Босс 1, Босс 2 и Финальный Босс)", en: "Boss Workout (Boss 1, Boss 2 & Final Boss)" },
		plainName: { uk: "Коротка контрольна перевірка етапу", ru: "Короткая контрольная проверка этапа", en: "Short stage check-in workout" },
		desc: {
			uk: "Це просто грайлива назва для спеціальних підсумкових відео від Лізи: «Бос 1» (8 хв після 3-го уроку), «Бос 2» (11 хв після 6-го уроку) та майбутній Фінальний Бос. Ти перевіряєш, як зміцнів центр, і отримуєш подвійні бали (+200 XP) та бейдж.",
			ru: "Это просто игривое название для специальных итоговых видео от Лизы: «Босс 1» (8 мин после 3-го урока), «Босс 2» (11 мин после 6-го урока) и будущий Финальный Босс. Ты проверяешь, как окреп центр, и получаешь двойные баллы (+200 XP) и бейдж.",
			en: "Just a playful name for Liza's stage check-in videos: «Boss 1» (8 min after Lesson 3), «Boss 2» (11 min after Lesson 6), plus the upcoming Final Boss. Test your core control for double XP (+200 XP) and a badge.",
		},
	},
	{
		id: "cooldown",
		icon: "⏳",
		term: { uk: "Позначка «Відпочинок»", ru: "Метка «Отдых»", en: "«Recovery» label" },
		plainName: { uk: "Здорова пауза між новими уроками", ru: "Здоровая пауза между новыми уроками", en: "Healthy rest between new lessons" },
		desc: {
			uk: "Після завершення нового уроку наступний відкриється через 16 годин. Це зроблено спеціально, щоб не перевантажити поперек і дати глибоким м’язам кору зміцніти.",
			ru: "После нового урока следующий откроется через 16 часов. Это сделано специально, чтобы не перегрузить поясницу и дать глубоким мышцам кора окрепнуть.",
			en: "After finishing a new lesson, the next one unlocks in 16 hours. This prevents lower-back overload and lets deep core muscles strengthen.",
		},
		tip: {
			uk: "У день відпочинку можна будь-коли повторити вже пройдений урок за +25 XP.",
			ru: "Во время паузы всегда можно повторить любой уже пройденный урок за +25 XP.",
			en: "During recovery, you can still repeat any completed lesson for +25 XP.",
		},
	},
	{
		id: "chest",
		icon: "🧰",
		term: { uk: "Скриня тижня", ru: "Сундук недели", en: "Weekly Chest" },
		plainName: { uk: "Бонусний гайд за 3 уроки на тиждень", ru: "Бонусный гайд за 3 урока в неделю", en: "Bonus guide for 3 weekly workouts" },
		desc: {
			uk: "Щотижня (з понеділка по неділю) виконай будь-які 3 тренування — навіть повтори рахуються! Скриня відкриється, і ти зможеш прочитати корисний міні-гайд від Лізи.",
			ru: "Каждую неделю (с понедельника по воскресенье) сделай любые 3 тренировки — повторы тоже считаются! Сундук откроется, и ты прочитаешь полезный мини-гайд от Лизы.",
			en: "Complete any 3 workouts in a week (Mon–Sun, repeats count too!) to unlock Liza's bonus mini-guide inside the app.",
		},
	},
	{
		id: "badges",
		icon: "🏅",
		term: { uk: "Ачівки та бейджі", ru: "Ачивки и бейджи", en: "Achievements & Badges" },
		plainName: { uk: "Пам’ятні значки за твої кроки", ru: "Памятные значки за твои шаги", en: "Keepsake milestones" },
		desc: {
			uk: "Маленькі нагороди в Профілі за різні події: перше тренування, заняття вранці («Рання пташка») чи ввечері, серія з 3 уроків, екватор курсу або замір талії.",
			ru: "Маленькие значки в Профиле за приятные вехи: первую тренировку, занятие утром («Ранняя пташка») или вечером, серию из 3 уроков, экватор курса или замер талии.",
			en: "Little milestones in your Profile: first workout, morning («Early Bird») or evening sessions, a 3-workout streak, halfway mark, or logging your waist.",
		},
		tip: {
			uk: "Натисни на будь-який значок у Профілі, щоб дізнатися, як його отримати.",
			ru: "Нажми на любой значок в Профиле, чтобы увидеть, за что он выдаётся.",
			en: "Tap any badge in Profile to see how to unlock it.",
		},
	},
	{
		id: "leaderboard",
		icon: "🏆",
		term: { uk: "Рейтинг тижня і реакції 👏🔥", ru: "Рейтинг недели и реакции 👏🔥", en: "Weekly Rating & Cheers 👏🔥" },
		plainName: { uk: "Дружня дошка регулярності", ru: "Дружеская доска регулярности", en: "Friendly consistency board" },
		desc: {
			uk: "Показує, хто найбільш регулярно тренується цього тижня. Щонеділі о 23:59 рейтинг оновлюється з нуля. Ти можеш змінити ім’я на анонімний нік у самому низу вкладки «Рейтинг».",
			ru: "Показывает самых регулярных участниц этой недели. Каждое воскресенье в 23:59 рейтинг обнуляется. Ты можешь сменить имя на анонимный ник в самом низу вкладки «Рейтинг».",
			en: "Highlights consistency for the current week and resets every Sunday at 23:59 UTC. You can set an anonymous nickname at the bottom of the Rating tab.",
		},
		tip: {
			uk: "Натисни 👏 або 🔥 біля лідерок топ-3, щоб підтримати їх — за це дають +5 XP раз на день.",
			ru: "Нажми 👏 или 🔥 рядом с участницами топ-3, чтобы поддержать их — за это начисляют +5 XP раз в день.",
			en: "Tap 👏 or 🔥 next to Top-3 members to cheer them on and get +5 XP once a day.",
		},
	},
	{
		id: "checkin",
		icon: "✅",
		term: { uk: "Міні-чекпоїнт", ru: "Мини-чекпоинт", en: "Quick Check-in" },
		plainName: { uk: "Коротка відмітка після відео", ru: "Короткая отметка после видео", en: "5-second post-workout note" },
		desc: {
			uk: "Просте запитання після кнопки «Тренування виконано»: оціни складність від 1 до 5 і відміть, як почувається тіло. Це допомагає тобі бачити, як урок стає легшим із часом.",
			ru: "Два простых вопроса после кнопки «Тренировка выполнена»: оцени нагрузку от 1 до 5 и отметь самочувствие. Так ты сама увидишь, как тело становится сильнее.",
			en: "Two quick taps after «Workout Completed»: rate intensity 1–5 and note how your body feels so you can see lessons getting easier over time.",
		},
	},
	{
		id: "level",
		icon: "📊",
		term: { uk: "Рівень профілю", ru: "Уровень профиля", en: "Profile Level" },
		plainName: { uk: "Сходинка твого загального прогресу", ru: "Ступенька твоего общего прогресса", en: "Your overall progress step" },
		desc: {
			uk: "Кожні 250 XP твій рівень у Профілі росте на +1. Він ніколи не знижується і не зникає — це твоя особиста скарбничка всіх зусиль.",
			ru: "Каждые 250 XP твой уровень в Профиле растёт на +1. Он никогда не сгорает и не снижается — это твоя личная копилка всех усилий.",
			en: "Every 250 XP raises your Profile Level by +1. It never resets or goes down — it's a permanent record of your effort.",
		},
	},
];

export type HudTopic = "xp" | "streak" | "shield";

export function getHudExplainer(
	lang: Lang,
	topic: HudTopic,
	ctx: { xpTotal: number; streakCount: number; freezesLeft: number; level: number },
): {
	icon: string;
	eyebrow: string;
	title: string;
	currentLine: string;
	paragraphs: string[];
	ctaLabel?: string;
} {
	if (topic === "xp") {
		const toDiscount = Math.max(0, 1000 - ctx.xpTotal);
		const map = {
			uk: {
				eyebrow: "ЩО ТАКЕ XP?",
				title: "ТВОЇ БАЛИ АКТИВНОСТІ",
				currentLine: `Зараз у тебе ⚡ ${ctx.xpTotal} XP (Рівень ${ctx.level})`,
				paragraphs: [
					"XP — це просто бонусні бали за кожну твою дію: проходження уроку (+100…200 XP), ранкові заняття до 11:00 (+30 XP), повтори (+25 XP) і щотижневий замір талії (+150 XP).",
					toDiscount > 0
						? `До першого подарунка (знижка −15% на наступний курс) залишилось ${toDiscount} XP. Обміняти бали можна у вкладці «Профіль».`
						: "У тебе вже достатньо балів, щоб забрати подарунок у вкладці «Профіль»! 🎁",
				],
				ctaLabel: "Відкрити подарунки в Профілі 🎁",
			},
			ru: {
				eyebrow: "ЧТО ТАКОЕ XP?",
				title: "ТВОИ БАЛЛЫ АКТИВНОСТИ",
				currentLine: `Сейчас у тебя ⚡ ${ctx.xpTotal} XP (Уровень ${ctx.level})`,
				paragraphs: [
					"XP — это просто бонусные баллы за каждое твоё действие: прохождение урока (+100…200 XP), утреннее занятие до 11:00 (+30 XP), повтор (+25 XP) и замер талии (+150 XP).",
					toDiscount > 0
						? `До первого подарка (скидка −15% на следующий курс) осталось ${toDiscount} XP. Обменять баллы можно во вкладке «Профиль».`
						: "У тебя уже хватает баллов, чтобы забрать подарок во вкладке «Профиль»! 🎁",
				],
				ctaLabel: "Открыть подарки в Профиле 🎁",
			},
			en: {
				eyebrow: "WHAT IS XP?",
				title: "YOUR ACTIVITY POINTS",
				currentLine: `You currently have ⚡ ${ctx.xpTotal} XP (Level ${ctx.level})`,
				paragraphs: [
					"XP are simply bonus points you earn for showing up: completing a lesson (+100–200 XP), morning workouts before 11:00 (+30 XP), repeats (+25 XP), and weekly waist logs (+150 XP).",
					toDiscount > 0
						? `${toDiscount} XP left until your first real reward (−15% off your next course) in the Profile tab.`
						: "You already have enough XP to claim a reward in the Profile tab! 🎁",
				],
				ctaLabel: "Open Rewards in Profile 🎁",
			},
		};
		return { icon: "⚡", ...map[lang] };
	}

	if (topic === "streak") {
		const map = {
			uk: {
				eyebrow: "ЩО ОЗНАЧАЄ ВОГНИК?",
				title: "ТВОЯ РИТМ-СЕРІЯ",
				currentLine: `Зараз твоя серія: 🔥 ${ctx.streakCount}`,
				paragraphs: [
					"Вогник показує, скільки тренувань поспіль ти тримаєш здоровий ритм.",
					"Важливо: займатися щодня НЕ потрібно! Достатньо робити тренування хоча б раз на 2–3 дні (до 72 годин), щоб м’язи встигали відновитися, а серія росла й давала до +100 бонусних XP.",
				],
			},
			ru: {
				eyebrow: "ЧТО ОЗНАЧАЕТ ОГОНЁК?",
				title: "ТВОЯ РИТМ-СЕРИЯ",
				currentLine: `Сейчас твоя серия: 🔥 ${ctx.streakCount}`,
				paragraphs: [
					"Огонёк показывает, сколько тренировок подряд ты держишь здоровый ритм.",
					"Важно: заниматься каждый день НЕ нужно! Достаточно тренироваться хотя бы раз в 2–3 дня (до 72 часов), чтобы мышцы успевали восстановиться, а серия росла и давала до +100 бонусных XP.",
				],
			},
			en: {
				eyebrow: "WHAT IS THE FLAME?",
				title: "YOUR RHYTHM STREAK",
				currentLine: `Current streak: 🔥 ${ctx.streakCount}`,
				paragraphs: [
					"The flame counts how many workouts in a row you've kept a healthy rhythm.",
					"Important: you do NOT need to train every day! Working out at least once every 2–3 days (within 72 hours) keeps your streak growing and adds up to +100 bonus XP.",
				],
			},
		};
		return { icon: "🔥", ...map[lang] };
	}

	const map = {
		uk: {
			eyebrow: "НАВІЩО ПОТРІБНІ ЩИТИ?",
			title: "ЩИТИ ЗАМОРОЗКИ",
			currentLine: `У тебе є 🛡️ ${ctx.freezesLeft} щит(ів)`,
			paragraphs: [
				"Щит заморозки — це твоя страховка на випадок відрядження, втоми чи завантаженого тижня.",
				"Якщо між тренуваннями минуло більше 72 годин (3 днів), щит спрацює автоматично під час наступного уроку і не дасть твоєму вогнику 🔥 обнулитися. Натискати нічого не потрібно!",
			],
		},
		ru: {
			eyebrow: "ЗАЧЕМ НУЖНЫ ЩИТЫ?",
			title: "ЩИТЫ ЗАМОРОЗКИ",
			currentLine: `У тебя есть 🛡️ ${ctx.freezesLeft} щит(а/ов)`,
			paragraphs: [
				"Щит заморозки — это твоя страховка на случай поездки, усталости или загруженной недели.",
				"Если между тренировками прошло больше 72 часов (3 дней), щит сработает сам на следующем уроке и не даст твоему огоньку 🔥 обнулиться. Нажимать ничего не нужно!",
			],
		},
		en: {
			eyebrow: "WHAT ARE SHIELDS?",
			title: "FREEZE SHIELDS",
			currentLine: `You have 🛡️ ${ctx.freezesLeft} shield(s)`,
			paragraphs: [
				"A Freeze Shield is your built-in safety net for travel, tiredness, or a busy week.",
				"If more than 72 hours (3 days) pass between workouts, a shield activates automatically on your next session so your flame 🔥 never resets. Nothing to tap!",
			],
		},
	};
	return { icon: "🛡️", ...map[lang] };
}
