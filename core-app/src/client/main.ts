import "./styles.css";
import type {
	AppStateResponse,
	Lang,
	LeaderboardResponse,
	LessonPublic,
	StartLessonResponse,
} from "../shared/types.ts";
import { api, ClientApiError } from "./api.ts";
import { AVATARS, BADGES, loc, STAGES, tr } from "./i18n.ts";
import { platform } from "./platform.ts";
import { drawStoryCard } from "./story.ts";

type Tab = "path" | "rating" | "profile";

let lang: Lang = platform.getInitialLang();
let tab: Tab = "path";
let state: AppStateResponse | null = null;
let leaderboard: LeaderboardResponse | null = null;
let toastTimer: number | undefined;
let watchInterval: number | undefined;
let activeWatchPct = 0;

function esc(s: string): string {
	return s
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

function fmtDur(sec: number): string {
	const m = Math.floor(sec / 60);
	const s = sec % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtRemaining(ms: number): string {
	const mins = Math.max(1, Math.ceil(ms / 60000));
	const h = Math.floor(mins / 60);
	const m = mins % 60;
	return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function showToast(msg: string) {
	const el = document.getElementById("toast");
	if (!el) return;
	el.textContent = msg;
	el.classList.add("show");
	window.clearTimeout(toastTimer);
	toastTimer = window.setTimeout(() => el.classList.remove("show"), 3200);
}

function burstConfetti() {
	const canvas = document.getElementById("confettiCanvas") as HTMLCanvasElement | null;
	if (!canvas) return;
	canvas.width = window.innerWidth;
	canvas.height = window.innerHeight;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const colors = ["#ef4038", "#f5b041", "#2ecc71", "#fff8ef", "#38bdf8"];
	const parts = Array.from({ length: 65 }, () => ({
		x: canvas.width / 2 + (Math.random() - 0.5) * 90,
		y: canvas.height * 0.4,
		vx: (Math.random() - 0.5) * 11,
		vy: -Math.random() * 11 - 3,
		size: Math.random() * 6 + 4,
		color: colors[Math.floor(Math.random() * colors.length)],
		rot: Math.random() * 6,
		vr: (Math.random() - 0.5) * 0.25,
		life: 1,
	}));
	const tick = () => {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		let alive = false;
		for (const p of parts) {
			p.x += p.vx;
			p.y += p.vy;
			p.vy += 0.32;
			p.rot += p.vr;
			p.life -= 0.016;
			if (p.life > 0) {
				alive = true;
				ctx.save();
				ctx.globalAlpha = Math.max(0, p.life);
				ctx.translate(p.x, p.y);
				ctx.rotate(p.rot);
				ctx.fillStyle = p.color;
				ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
				ctx.restore();
			}
		}
		if (alive) requestAnimationFrame(tick);
		else ctx.clearRect(0, 0, canvas.width, canvas.height);
	};
	requestAnimationFrame(tick);
}

function mountShell() {
	const root = document.getElementById("app")!;
	root.innerHTML = `
		<canvas id="confettiCanvas"></canvas>
		<div class="toast" id="toast"></div>
		<div class="app-shell" id="shell"></div>
		<div class="sheet-backdrop" id="sheetBackdrop">
			<div class="sheet" id="sheetContent"></div>
		</div>
	`;
	document.getElementById("sheetBackdrop")!.addEventListener("click", (e) => {
		if ((e.target as HTMLElement).id === "sheetBackdrop") closeSheet();
	});
}

function openSheet(html: string) {
	document.getElementById("sheetContent")!.innerHTML = `<div class="sheet-handle"></div>${html}`;
	document.getElementById("sheetBackdrop")!.classList.add("open");
}

function closeSheet() {
	window.clearInterval(watchInterval);
	watchInterval = undefined;
	void platform.keepAwake(false);
	document.getElementById("sheetBackdrop")!.classList.remove("open");
	document.getElementById("sheetContent")!.innerHTML = "";
}

function renderOpenInTelegram(botUsername = "coach_liz_bot") {
	document.getElementById("shell")!.innerHTML = `
		<div class="center-screen">
			<div class="hero-card" style="max-width:400px;text-align:center;">
				<div class="brand-mark" style="margin:0 auto 12px;width:46px;height:46px;font-size:20px;">CL</div>
				<h2 style="margin-bottom:8px;">${tr(lang, "openTg.title")}</h2>
				<p class="desc">${tr(lang, "openTg.desc")}</p>
				<a class="btn-primary" style="text-decoration:none;" href="https://t.me/${esc(botUsername)}?start=core">${tr(lang, "openTg.btn")}</a>
			</div>
		</div>
	`;
}

function renderOnboarding() {
	let goal = "flat_belly";
	let reminderSlot = "08:30";
	let accepted = false;

	const draw = () => {
		document.getElementById("shell")!.innerHTML = `
			<header class="topbar">
				<div class="brand">
					<div class="brand-mark">CL</div>
					<div>
						<div class="brand-title">DEEP CORE CHALLENGE</div>
						<div class="brand-sub">Coach Liz Fitness</div>
					</div>
				</div>
				<div class="lang-switch">
					${(["uk", "ru", "en"] as Lang[]).map((l) => `<button class="lang-btn ${l === lang ? "active" : ""}" data-lang="${l}">${l === "uk" ? "UA" : l.toUpperCase()}</button>`).join("")}
				</div>
			</header>
			<main class="content" style="max-width:520px;margin:0 auto;width:100%;">
				<div class="hero-card">
					<div class="eyebrow"><span>⚡ ${tr(lang, "ob.eyebrow")}</span></div>
					<h2>${tr(lang, "ob.title")}</h2>
				</div>
				<div class="card">
					<div style="font-size:13px;font-weight:700;">${tr(lang, "ob.q1")}</div>
					<div class="choice-list">
						${[
							["flat_belly", "ob.g1"],
							["strong_back", "ob.g2"],
							["back_in_shape", "ob.g3"],
						]
							.map(
								([val, key]) =>
									`<button class="choice-btn ${goal === val ? "selected" : ""}" data-goal="${val}">${tr(lang, key)}</button>`,
							)
							.join("")}
					</div>
					<div style="font-size:13px;font-weight:700;">${tr(lang, "ob.q2")}</div>
					<div class="choice-list">
						${[
							["08:30", "ob.r1"],
							["13:00", "ob.r2"],
							["19:30", "ob.r3"],
							["none", "ob.r4"],
						]
							.map(
								([val, key]) =>
									`<button class="choice-btn ${reminderSlot === val ? "selected" : ""}" data-slot="${val}">${tr(lang, key)}</button>`,
							)
							.join("")}
					</div>
					<label class="disclaimer-box">
						<input type="checkbox" id="obDisc" ${accepted ? "checked" : ""}>
						<span>${tr(lang, "ob.disclaimer")}</span>
					</label>
					<button class="btn-primary" id="obSubmit" ${accepted ? "" : "disabled"}>${tr(lang, "ob.cta")}</button>
				</div>
			</main>
		`;

		bindLangButtons(() => draw());
		document.querySelectorAll<HTMLButtonElement>("[data-goal]").forEach((b) => {
			b.onclick = () => {
				goal = b.dataset.goal!;
				platform.hapticSelect();
				draw();
			};
		});
		document.querySelectorAll<HTMLButtonElement>("[data-slot]").forEach((b) => {
			b.onclick = () => {
				reminderSlot = b.dataset.slot!;
				platform.hapticSelect();
				draw();
			};
		});
		const chk = document.getElementById("obDisc") as HTMLInputElement;
		chk.onchange = () => {
			accepted = chk.checked;
			(document.getElementById("obSubmit") as HTMLButtonElement).disabled = !accepted;
		};
		document.getElementById("obSubmit")!.onclick = async () => {
			const btn = document.getElementById("obSubmit") as HTMLButtonElement;
			btn.disabled = true;
			try {
				const res = await api.onboarding({
					goal,
					reminderSlot,
					timezone: platform.getTimezone(),
					disclaimerAccepted: true,
				});
				platform.hapticNotify("success");
				if (res.xpAwarded > 0) burstConfetti();
				await refreshState();
				showToast(`⚡ +${res.xpAwarded} XP!`);
			} catch (e) {
				btn.disabled = false;
				showToast(e instanceof Error ? e.message : "Error");
			}
		};
	};

	draw();
}

function renderMain() {
	if (!state) return;
	if (!state.profile.onboarded) {
		renderOnboarding();
		return;
	}
	const p = state.profile;
	const shell = document.getElementById("shell")!;
	shell.innerHTML = `
		<header class="topbar">
			<div class="brand">
				<div class="brand-mark">CL</div>
				<div>
					<div class="brand-title">DEEP CORE CHALLENGE</div>
					<div class="brand-sub">@${esc(state.botUsername)}</div>
				</div>
			</div>
			<div class="lang-switch">
				${(["uk", "ru", "en"] as Lang[]).map((l) => `<button class="lang-btn ${l === lang ? "active" : ""}" data-lang="${l}">${l === "uk" ? "UA" : l.toUpperCase()}</button>`).join("")}
			</div>
		</header>
		<div class="hud">
			<button class="stat-pill xp" id="hudXp">⚡ ${p.xpTotal} XP</button>
			<button class="stat-pill streak" id="hudStreak">🔥 ${p.streakCount}</button>
			<button class="stat-pill shield" id="hudShield">🛡️ ${p.freezesLeft}</button>
		</div>
		<main class="content" id="mainArea">
			${tab === "path" ? renderPathHtml(state) : tab === "rating" ? renderRatingHtml(state) : renderProfileHtml(state)}
		</main>
		<nav class="bottom-nav">
			<button class="nav-item ${tab === "path" ? "active" : ""}" data-tab="path"><span class="ico">🔥</span><span>${tr(lang, "nav.path")}</span></button>
			<button class="nav-item ${tab === "rating" ? "active" : ""}" data-tab="rating"><span class="ico">🏆</span><span>${tr(lang, "nav.rating")}</span></button>
			<button class="nav-item ${tab === "profile" ? "active" : ""}" data-tab="profile"><span class="ico">✨</span><span>${tr(lang, "nav.profile")}</span></button>
		</nav>
	`;

	bindLangButtons(() => renderMain());
	document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) => {
		b.onclick = async () => {
			tab = b.dataset.tab as Tab;
			platform.hapticSelect();
			if (tab === "rating") {
				leaderboard = await api.getLeaderboard().catch(() => leaderboard);
			}
			renderMain();
		};
	});
	document.getElementById("hudXp")!.onclick = () => {
		tab = "profile";
		renderMain();
	};
	document.getElementById("hudStreak")!.onclick = () => showToast(tr(lang, "streak.info"));
	document.getElementById("hudShield")!.onclick = () =>
		showToast(tr(lang, "shield.info", { n: p.freezesLeft }));

	bindTabHandlers();
}

function renderPathHtml(s: AppStateResponse): string {
	const doneCount = s.lessons.filter((l) => l.status === "done").length;
	const pct = s.lessons.length ? Math.round((doneCount / s.lessons.length) * 100) : 0;
	const next = s.lessons.find((l) => l.status !== "done") ?? null;
	const chestUnlocked = s.profile.weeklyWorkouts >= 3;

	let heroTitle = tr(lang, "hero.titleNext");
	let heroDesc = tr(lang, "hero.descNext");
	let cta = tr(lang, "hero.ctaNext");
	if (doneCount === 0) {
		heroTitle = tr(lang, "hero.titleStart");
		heroDesc = tr(lang, "hero.descStart");
		cta = tr(lang, "hero.ctaStart");
	} else if (!next) {
		heroTitle = tr(lang, "hero.titleDone");
		heroDesc = tr(lang, "hero.descDone");
		cta = tr(lang, "hero.ctaRepeat");
	} else if (next.status === "paywall") {
		cta = tr(lang, "hero.ctaUnlock");
	}

	const sidebar = `
		<div class="path-sidebar">
			<section class="hero-card">
				<div class="eyebrow">
					<span>${tr(lang, "hero.eyebrow")}</span>
					<span class="chip ${s.hasFullAccess ? "free" : "pro"}">${s.hasFullAccess ? tr(lang, "hero.paidBadge") : tr(lang, "hero.trialBadge")}</span>
				</div>
				<h2>${heroTitle}</h2>
				<p class="desc">${heroDesc}</p>
				<div class="progress-meta"><span>${tr(lang, "hero.prog")}</span><span>${doneCount} / ${s.lessons.length} (${pct}%)</span></div>
				<div class="progress-bar"><div class="progress-fill" style="width:${Math.max(pct, doneCount ? 8 : 0)}%"></div></div>
				<button class="btn-primary" id="heroCta">${cta}</button>
			</section>
			<button class="chest-banner" id="chestBtn">
				<div class="chest-icon">${chestUnlocked ? "🎁" : "🧰"}</div>
				<div style="flex:1;min-width:0;">
					<div style="font-size:12.5px;font-weight:700;">${tr(lang, "chest.title")}</div>
					<div style="font-size:11px;color:#d6c5b3;margin-top:2px;">${chestUnlocked ? tr(lang, "chest.subOpen") : tr(lang, "chest.subPending")}</div>
				</div>
				<span class="chest-badge ${chestUnlocked ? "" : "pending"}">${chestUnlocked ? tr(lang, "chest.open") : `${Math.min(s.profile.weeklyWorkouts, 3)} / 3`}</span>
			</button>
		</div>
	`;

	const stagesHtml = STAGES.map((st) => {
		const list = s.lessons.filter((l) => l.stage === st.id);
		const stDone = list.filter((l) => l.status === "done").length;
		return `
			<section class="stage-block">
				<div class="stage-header">
					<div>
						<div class="stage-tag">${loc(lang, st.tag)}</div>
						<h3 class="stage-title">${loc(lang, st.title)}</h3>
					</div>
					<span class="stage-count">${stDone} / ${list.length}</span>
				</div>
				<div class="lesson-list">
					${list.map((l) => renderLessonRow(l)).join("")}
				</div>
			</section>
		`;
	}).join("");

	return `
		<div class="path-layout">
			${sidebar}
			<div>
				${stagesHtml}
				<div class="soon-card">
					<strong>✨ ${tr(lang, "soon.title")}</strong>
					${tr(lang, "soon.desc")}
				</div>
			</div>
		</div>
	`;
}

function renderLessonRow(l: LessonPublic): string {
	const icon =
		l.status === "done"
			? "✓"
			: l.isBoss
				? "👑"
				: l.status === "paywall"
					? "🔒"
					: l.status === "cooldown"
						? "⏳"
						: l.status === "current"
							? "▶"
							: String(l.orderNum);

	const right =
		l.status === "done"
			? "↻"
			: l.status === "current"
				? "→"
				: l.status === "paywall"
					? "🔓"
					: l.status === "cooldown"
						? "💤"
						: "🔒";

	let chips = "";
	if (l.isFree && l.status !== "done") chips += `<span class="chip free">${tr(lang, "chip.free")}</span>`;
	if (l.isBoss) chips += `<span class="chip boss">${tr(lang, "chip.boss")} +${l.xpReward} XP</span>`;
	if (l.status === "paywall") chips += `<span class="chip pro">${tr(lang, "chip.pro")}</span>`;
	if (l.status === "cooldown") chips += `<span class="chip cool">${tr(lang, "chip.cool")}</span>`;

	return `
		<button class="lesson-card ${l.status} ${l.isBoss ? "boss" : ""}" data-lesson="${l.id}">
			<div class="node-circle">${icon}</div>
			<div class="lesson-body">
				<div class="lesson-top">
					<span class="lesson-name">${esc(loc(lang, l.title))}</span>
					${chips}
				</div>
				<div class="lesson-meta">
					<span>⏱ ${fmtDur(l.durationSec)}</span>
					<span>•</span>
					<span>⚡ +${l.xpReward} XP</span>
					${l.lastDifficulty ? `<span>• 🔥 ${l.lastDifficulty}/5</span>` : ""}
				</div>
			</div>
			<span style="font-size:16px;color:var(--ink-muted);">${right}</span>
		</button>
	`;
}

function renderRatingHtml(s: AppStateResponse): string {
	const lb = leaderboard;
	const entries = lb?.entries ?? [];
	const me = lb?.me;
	const reacted = lb?.reactedTodayTo;

	const rows = entries.length
		? entries
				.map((r) => {
					const canReact = r.rank <= 3 && !r.isMe && !reacted;
					return `
						<div class="lb-row ${r.isMe ? "me" : ""}">
							<div class="lb-rank">${r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : r.rank}</div>
							<div class="lb-avatar">${esc(r.avatar)}</div>
							<div class="lb-name">
								<strong>${esc(r.nickname)} ${r.isMe ? `<span style="color:var(--red);font-size:11px;">${tr(lang, "lb.you")}</span>` : ""}</strong>
								<small>🔥 ${r.streakCount}</small>
							</div>
							${
								canReact
									? `<div class="react-btns">
											<button class="react-btn" data-react="${esc(r.userId)}" data-emoji="👏">👏</button>
											<button class="react-btn" data-react="${esc(r.userId)}" data-emoji="🔥">🔥</button>
										</div>`
									: ""
							}
							<div class="lb-xp">${r.xpWeekly} XP</div>
						</div>
					`;
				})
				.join("")
		: `<p class="desc">${tr(lang, "lb.empty")}</p>`;

	const sticky = me
		? `<div class="sticky-me">
				<div style="display:flex;justify-content:space-between;font-weight:800;margin-bottom:3px;">
					<span>${esc(s.profile.avatar)} #${me.rank} ${esc(s.profile.nickname)}</span>
					<span style="color:var(--gold);">⚡ ${me.xpWeekly} XP</span>
				</div>
				<div style="color:#d6cac2;">
					${
						me.xpToNext !== null && me.nextRank !== null
							? tr(lang, "lb.stickyDelta", { rank: me.nextRank, xp: me.xpToNext })
							: tr(lang, "lb.stickyTop")
					}
				</div>
			</div>`
		: "";

	return `
		<div class="card">
			<div class="eyebrow"><span>🏆 ${tr(lang, "lb.title")}</span><span>${esc(lb?.weekKey ?? s.profile.weekKey)}</span></div>
			<p class="desc" style="margin-bottom:6px;">${tr(lang, "lb.sub")}</p>
			${!reacted && entries.some((e) => e.rank <= 3 && !e.isMe) ? `<div style="font-size:11px;color:var(--gold);margin-bottom:10px;">✨ ${tr(lang, "lb.reactHint")}</div>` : ""}
			${rows}
		</div>
		${sticky}
		<div class="card">
			<div style="font-size:12.5px;font-weight:700;">${tr(lang, "lb.nickTitle")}</div>
			<div class="avatar-picker">
				${AVATARS.map((a) => `<button class="ava-opt ${a === s.profile.avatar ? "selected" : ""}" data-ava="${a}">${a}</button>`).join("")}
			</div>
			<div class="input-row">
				<input type="text" id="nickInput" maxlength="24" value="${esc(s.profile.nickname)}">
				<button class="btn-secondary" id="saveNickBtn" style="width:auto;padding:0 14px;">${tr(lang, "lb.save")}</button>
			</div>
		</div>
	`;
}

function renderProfileHtml(s: AppStateResponse): string {
	const p = s.profile;
	const doneCount = s.lessons.filter((l) => l.status === "done").length;
	const lastM = s.measurements[0];
	const firstM = s.measurements[s.measurements.length - 1];
	const diff = s.measurements.length >= 2 ? (lastM.waistCm - firstM.waistCm).toFixed(1) : null;

	const rewardDiscount = s.rewards.find((r) => r.rewardId === "discount_15");
	const rewardReview = s.rewards.find((r) => r.rewardId === "video_review");

	return `
		<div class="card">
			<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
				<div style="width:54px;height:54px;border-radius:16px;background:var(--red-soft);border:1px solid rgba(239,64,56,0.45);display:grid;place-items:center;font-size:26px;">${esc(p.avatar)}</div>
				<div style="flex:1;min-width:0;">
					<div class="eyebrow"><span>${tr(lang, "prof.level")} ${p.level}</span><span>${s.hasFullAccess ? "PRO" : "TRIAL"}</span></div>
					<h2 style="font-size:20px;">${esc(p.nickname)}</h2>
				</div>
			</div>
			<div class="grid-2">
				<div class="kpi-box"><div class="kpi-val" style="color:var(--gold)">⚡ ${p.xpTotal}</div><div class="kpi-lbl">${tr(lang, "prof.totalXp")}</div></div>
				<div class="kpi-box"><div class="kpi-val">${doneCount} / ${s.lessons.length}</div><div class="kpi-lbl">${tr(lang, "prof.done")}</div></div>
				<div class="kpi-box"><div class="kpi-val" style="color:#ff8a65">🔥 ${p.streakCount}</div><div class="kpi-lbl">${tr(lang, "prof.streak")}</div></div>
				<div class="kpi-box"><div class="kpi-val" style="color:var(--blue)">🛡️ ${p.freezesLeft}</div><div class="kpi-lbl">${tr(lang, "prof.shields")}</div></div>
			</div>
			<button class="btn-primary" id="openStoryBtn">${tr(lang, "prof.storyBtn")}</button>
		</div>

		<div class="card">
			<div class="eyebrow" style="margin-bottom:10px;"><span>🏅 ${tr(lang, "prof.badges")}</span><span>${s.badges.length} / ${BADGES.length}</span></div>
			<div class="badges-grid">
				${BADGES.map((b) => {
					const ok = s.badges.includes(b.id);
					return `<div class="badge-item ${ok ? "unlocked" : "locked"}" title="${esc(loc(lang, b.desc))}">
						<div class="badge-ico">${b.ico}</div>
						<div class="badge-name">${esc(loc(lang, b.name))}</div>
					</div>`;
				}).join("")}
			</div>
		</div>

		<div class="card">
			<div class="eyebrow"><span>📏 ${tr(lang, "prof.waistTitle")}</span></div>
			<p class="desc" style="margin-bottom:8px;">${tr(lang, "prof.waistSub")}</p>
			${lastM ? `<div style="font-size:12.5px;color:var(--green);font-weight:700;margin-bottom:8px;">${lastM.waistCm} см ${diff !== null ? `(${Number(diff) > 0 ? "+" : ""}${diff} см)` : ""}</div>` : ""}
			<div class="input-row">
				<input type="number" step="0.5" min="40" max="180" id="waistInput" placeholder="${tr(lang, "prof.waistPh")}">
				<button class="btn-secondary" id="saveWaistBtn" style="width:auto;padding:0 14px;">${tr(lang, "prof.waistSave")}</button>
			</div>
		</div>

		<div class="card">
			<div class="eyebrow"><span>🎁 ${tr(lang, "prof.shopTitle")}</span><span>${p.xpTotal} XP</span></div>
			<div class="xp-breakdown" style="margin-top:8px;">
				<div class="xp-line"><span>${tr(lang, "prof.tier1Title")}</span><strong>1000 XP</strong></div>
				${
					rewardDiscount
						? `<div class="promo-box"><div class="promo-code">${esc(rewardDiscount.promoCode)}</div></div>`
						: `<button class="btn-secondary" style="margin-top:8px;" data-claim="discount_15" ${p.xpTotal < 1000 ? "disabled" : ""}>${tr(lang, "prof.claim")} (${Math.min(p.xpTotal, 1000)}/1000)</button>`
				}
			</div>
			<div class="xp-breakdown">
				<div class="xp-line"><span>${tr(lang, "prof.tier2Title")}</span><strong>1800 XP</strong></div>
				${
					rewardReview
						? `<div class="promo-box"><div class="promo-code">${esc(rewardReview.promoCode)}</div></div>`
						: `<button class="btn-secondary" style="margin-top:8px;" data-claim="video_review" ${p.xpTotal < 1800 ? "disabled" : ""}>${tr(lang, "prof.claim")} (${Math.min(p.xpTotal, 1800)}/1800)</button>`
				}
			</div>
		</div>

		<div class="card">
			<button class="btn-danger" id="deleteAccBtn">${tr(lang, "prof.deleteBtn")}</button>
		</div>
	`;
}

function bindLangButtons(onChange: () => void) {
	document.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((b) => {
		b.onclick = () => {
			lang = b.dataset.lang as Lang;
			platform.saveLang(lang);
			platform.hapticSelect();
			onChange();
		};
	});
}

function bindTabHandlers() {
	if (!state) return;
	const s = state;

	const heroCta = document.getElementById("heroCta");
	if (heroCta) {
		heroCta.onclick = () => {
			const next = s.lessons.find((l) => l.status !== "done") ?? s.lessons[s.lessons.length - 1];
			if (next) void handleLessonClick(next);
		};
	}

	const chestBtn = document.getElementById("chestBtn");
	if (chestBtn) {
		chestBtn.onclick = () => {
			if (s.profile.weeklyWorkouts >= 3) {
				openSheet(`
					<div class="sheet-head">
						<div><div class="eyebrow"><span>🎁 WEEKLY CHEST</span></div><h3 style="font-size:18px;">${tr(lang, "guide.title")}</h3></div>
						<button class="close-btn" id="closeSheet">✕</button>
					</div>
					<div class="xp-breakdown" style="line-height:1.65;">${tr(lang, "guide.body")}</div>
					<button class="btn-primary" id="okGuide">💛</button>
				`);
				document.getElementById("closeSheet")!.onclick = closeSheet;
				document.getElementById("okGuide")!.onclick = closeSheet;
			} else {
				showToast(`🧰 ${Math.max(0, 3 - s.profile.weeklyWorkouts)} / 3`);
			}
		};
	}

	document.querySelectorAll<HTMLButtonElement>("[data-lesson]").forEach((b) => {
		b.onclick = () => {
			const l = s.lessons.find((x) => x.id === Number(b.dataset.lesson));
			if (l) void handleLessonClick(l);
		};
	});

	document.querySelectorAll<HTMLButtonElement>("[data-react]").forEach((b) => {
		b.onclick = async () => {
			try {
				const res = await api.reactLeaderboard(b.dataset.react!, b.dataset.emoji as "👏" | "🔥");
				platform.hapticNotify("success");
				showToast(`${b.dataset.emoji} +${res.xpAwarded} XP!`);
				leaderboard = await api.getLeaderboard();
				await refreshState();
			} catch (e) {
				showToast(e instanceof Error ? e.message : "Error");
			}
		};
	});

	document.querySelectorAll<HTMLButtonElement>("[data-ava]").forEach((b) => {
		b.onclick = async () => {
			platform.hapticSelect();
			await api.updateProfile({ avatar: b.dataset.ava });
			await refreshState();
		};
	});

	const saveNick = document.getElementById("saveNickBtn");
	if (saveNick) {
		saveNick.onclick = async () => {
			const val = (document.getElementById("nickInput") as HTMLInputElement).value.trim();
			if (!val) return;
			await api.updateProfile({ nickname: val });
			platform.hapticNotify("success");
			leaderboard = await api.getLeaderboard().catch(() => leaderboard);
			await refreshState();
			showToast("✅");
		};
	}

	const saveWaist = document.getElementById("saveWaistBtn");
	if (saveWaist) {
		saveWaist.onclick = async () => {
			const cm = Number((document.getElementById("waistInput") as HTMLInputElement).value);
			if (!Number.isFinite(cm) || cm < 40 || cm > 180) return showToast("⚠️ 40–180 см");
			try {
				const res = await api.addMeasurement({ waistCm: cm });
				platform.hapticNotify("success");
				if (res.xpAwarded > 0) burstConfetti();
				await refreshState();
				showToast(res.xpAwarded > 0 ? `📏 +${res.xpAwarded} XP!` : `📏 ${cm} см`);
			} catch (e) {
				showToast(e instanceof Error ? e.message : "Error");
			}
		};
	}

	document.querySelectorAll<HTMLButtonElement>("[data-claim]").forEach((b) => {
		b.onclick = async () => {
			try {
				const res = await api.claimReward(b.dataset.claim as "discount_15" | "video_review");
				platform.hapticNotify("success");
				burstConfetti();
				await refreshState();
				showToast(`🎁 ${res.reward.promoCode}`);
			} catch (e) {
				showToast(e instanceof Error ? e.message : "Error");
			}
		};
	});

	const storyBtn = document.getElementById("openStoryBtn");
	if (storyBtn) storyBtn.onclick = () => openStorySheet();

	const delBtn = document.getElementById("deleteAccBtn");
	if (delBtn) {
		delBtn.onclick = async () => {
			if (!window.confirm(tr(lang, "prof.deleteConfirm"))) return;
			await api.deleteAccount();
			showToast("Deleted");
			await boot();
		};
	}
}

async function handleLessonClick(lesson: LessonPublic) {
	if (!state) return;
	if (lesson.status === "paywall") {
		openPaywallSheet();
		return;
	}
	if (lesson.status === "locked") {
		platform.hapticNotify("warning");
		showToast(tr(lang, "lesson.lockedMsg"));
		return;
	}
	if (lesson.status === "cooldown" && state.profile.nextUnlockAt) {
		openCooldownSheet(state.profile.nextUnlockAt - Date.now());
		return;
	}

	try {
		const startData = await api.startLesson(lesson.id);
		openLessonPlayerSheet(lesson, startData);
	} catch (e) {
		if (e instanceof ClientApiError) {
			if (e.code === "paywall_required") return openPaywallSheet();
			if (e.code === "cooldown_active") {
				return openCooldownSheet(Number(e.payload.nextUnlockAt ?? Date.now()) - Date.now());
			}
		}
		showToast(e instanceof Error ? e.message : "Error");
	}
}

function openLessonPlayerSheet(lesson: LessonPublic, start: StartLessonResponse) {
	activeWatchPct = 0;
	void platform.keepAwake(true);

	const startedAt = Date.now();
	watchInterval = window.setInterval(() => {
		if (document.visibilityState === "visible") {
			const elapsedSec = (Date.now() - startedAt) / 1000;
			activeWatchPct = Math.min(100, Math.round((elapsedSec / Math.max(60, start.durationSec)) * 100));
		}
	}, 5000);

	const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(start.videoRef)}?rel=0&modestbranding=1&playsinline=1`;
	const ytUrl = `https://youtu.be/${encodeURIComponent(start.videoRef)}`;

	openSheet(`
		<div class="sheet-head">
			<div>
				<div class="eyebrow"><span>${lesson.isBoss ? "👑 BOSS" : `CORE #${lesson.orderNum}`}</span><span>⏱ ${fmtDur(lesson.durationSec)}</span></div>
				<h3 style="font-size:18px;">${esc(loc(lang, lesson.title))}</h3>
			</div>
			<button class="close-btn" id="closeSheet">✕</button>
		</div>
		<div class="video-box">
			<iframe src="${embedUrl}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
		</div>
		<p class="desc" style="margin-bottom:8px;">${esc(loc(lang, lesson.desc))}</p>
		<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--ink-muted);margin-bottom:8px;">
			<span>🧘‍♀️ ${tr(lang, "lesson.equip")}: <strong style="color:var(--cream)">${esc(loc(lang, lesson.equip))}</strong></span>
			<button id="openYtBtn" style="color:var(--blue);font-weight:700;">${tr(lang, "lesson.watchYt")}</button>
		</div>
		<div style="font-size:11px;color:var(--green);margin-bottom:12px;">${tr(lang, "lesson.awakeOn")}</div>
		<button class="btn-primary" id="toCheckinBtn">
			${start.isRepeat ? tr(lang, "lesson.repeatBtn") : `${tr(lang, "lesson.completeBtn")} (+${lesson.xpReward} XP)`}
		</button>
	`);

	document.getElementById("closeSheet")!.onclick = closeSheet;
	document.getElementById("openYtBtn")!.onclick = () => platform.openExternal(ytUrl);
	document.getElementById("toCheckinBtn")!.onclick = () => openCheckinSheet(lesson, start.isRepeat);
}

function openCheckinSheet(lesson: LessonPublic, isRepeat: boolean) {
	let diff = 4;
	let feel = 1;
	const emojis = ["😌", "🙂", "💪", "🔥", "🌋"];

	openSheet(`
		<div class="sheet-head">
			<div><div class="eyebrow"><span>⚡ ${tr(lang, "cp.title")}</span></div><h3 style="font-size:18px;">${esc(loc(lang, lesson.title))}</h3></div>
			<button class="close-btn" id="closeSheet">✕</button>
		</div>
		<div style="font-size:13px;font-weight:700;">${tr(lang, "cp.q1")}</div>
		<div class="rate-grid">
			${[1, 2, 3, 4, 5].map((n) => `<button class="rate-btn ${n === diff ? "selected" : ""}" data-diff="${n}"><small>${emojis[n - 1]}</small>${n}</button>`).join("")}
		</div>
		<div style="font-size:13px;font-weight:700;">${tr(lang, "cp.q2")}</div>
		<div class="choice-list">
			<button class="choice-btn selected" data-feel="1">${tr(lang, "cp.f1")}</button>
			<button class="choice-btn" data-feel="2">${tr(lang, "cp.f2")}</button>
			<button class="choice-btn" data-feel="3">${tr(lang, "cp.f3")}</button>
		</div>
		<button class="btn-primary" id="submitCompleteBtn">${tr(lang, "cp.submit")}</button>
	`);

	document.getElementById("closeSheet")!.onclick = closeSheet;
	document.querySelectorAll<HTMLButtonElement>("[data-diff]").forEach((b) => {
		b.onclick = () => {
			diff = Number(b.dataset.diff);
			platform.hapticSelect();
			document.querySelectorAll("[data-diff]").forEach((x) => x.classList.toggle("selected", x === b));
		};
	});
	document.querySelectorAll<HTMLButtonElement>("[data-feel]").forEach((b) => {
		b.onclick = () => {
			feel = Number(b.dataset.feel);
			platform.hapticSelect();
			document.querySelectorAll("[data-feel]").forEach((x) => x.classList.toggle("selected", x === b));
		};
	});
	document.getElementById("submitCompleteBtn")!.onclick = async () => {
		const btn = document.getElementById("submitCompleteBtn") as HTMLButtonElement;
		btn.disabled = true;
		try {
			platform.hapticImpact("medium");
			const res = await api.completeLesson(lesson.id, {
				difficulty: diff,
				feeling: feel,
				watchPct: activeWatchPct,
			});
			platform.hapticNotify("success");
			await refreshState();
			burstConfetti();

			const unlockedBadges = res.newBadges
				.map((id) => BADGES.find((b) => b.id === id))
				.filter((b): b is (typeof BADGES)[number] => Boolean(b));

			openSheet(`
				<div style="text-align:center;">
					<div style="font-size:44px;margin-bottom:6px;">${lesson.isBoss ? "👑" : "🔥"}</div>
					<h2 style="font-size:24px;margin-bottom:4px;">${tr(lang, "cel.title")}</h2>
					<div style="font-size:12.5px;color:var(--ink-muted);">${esc(loc(lang, lesson.title))}</div>
				</div>
				<div class="xp-breakdown">
					<div class="xp-line"><span>${isRepeat ? tr(lang, "cel.repeat") : tr(lang, "cel.base")}</span><strong>+${res.breakdown.base} XP</strong></div>
					${res.breakdown.streak ? `<div class="xp-line"><span>${tr(lang, "cel.streak")} (🔥 ${res.profile.streakCount})</span><strong>+${res.breakdown.streak} XP</strong></div>` : ""}
					${res.breakdown.earlyBird ? `<div class="xp-line"><span>${tr(lang, "cel.early")}</span><strong>+${res.breakdown.earlyBird} XP</strong></div>` : ""}
					<div class="xp-line total"><span>${tr(lang, "cel.total")}</span><span>+${res.xpEarned} XP</span></div>
				</div>
				${res.shieldUsed ? `<div style="font-size:12.5px;text-align:center;color:var(--blue);margin-bottom:10px;">${tr(lang, "cel.shieldUsed")}</div>` : ""}
				${unlockedBadges.length ? `<div class="promo-box" style="margin-bottom:12px;">🏅 ${unlockedBadges.map((b) => `${b.ico} ${esc(loc(lang, b.name))}`).join(" · ")}</div>` : ""}
				<div style="display:flex;flex-direction:column;gap:8px;">
					<button class="btn-primary" id="celStoryBtn">${tr(lang, "cel.storyBtn")}</button>
					<button class="btn-secondary" id="celDoneBtn">${tr(lang, "cel.doneBtn")}</button>
				</div>
			`);
			document.getElementById("celStoryBtn")!.onclick = () => openStorySheet();
			document.getElementById("celDoneBtn")!.onclick = () => {
				closeSheet();
				if (lesson.orderNum === 1 && state && !state.hasFullAccess) {
					window.setTimeout(() => openPaywallSheet(), 250);
				}
			};
		} catch (e) {
			btn.disabled = false;
			showToast(e instanceof Error ? e.message : "Error");
		}
	};
}

function openPaywallSheet() {
	if (!state) return;
	const s = state;
	const buyUrl = `https://t.me/${encodeURIComponent(s.botUsername)}?start=core`;
	const termsUrl = `${s.siteUrl.replace(/\/+$/, "")}/offer.html`;

	openSheet(`
		<div class="sheet-head">
			<div><div class="eyebrow"><span>🔓 DEEP CORE CHALLENGE</span></div><h3 style="font-size:20px;">${tr(lang, "pay.title")}</h3></div>
			<button class="close-btn" id="closeSheet">✕</button>
		</div>
		<p class="desc">${tr(lang, "pay.desc")}</p>
		<div class="xp-breakdown">
			<div class="xp-line"><span>${tr(lang, "pay.rankLine")}</span><strong style="color:var(--gold);">⚡ ${s.profile.xpTotal} XP${s.weeklyRank ? ` • #${s.weeklyRank}` : ""}</strong></div>
			<div class="xp-line"><span>${tr(lang, "pay.timer")}</span><strong>🔥 ${s.profile.streakCount}</strong></div>
		</div>
		<div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
			${
				platform.billingMode === "external"
					? `<button class="btn-primary" id="payBotBtn">${tr(lang, "pay.buyBot")}</button>`
					: ""
			}
			${
				!s.profile.shareShieldClaimed
					? `<button class="btn-secondary" id="shareShieldBtn">${tr(lang, "pay.shareShield")}</button>`
					: ""
			}
		</div>
		<div style="text-align:center;margin-top:12px;font-size:11px;">
			<a href="${esc(termsUrl)}" target="_blank" rel="noopener" style="color:var(--ink-muted);">${tr(lang, "pay.terms")}</a>
		</div>
	`);

	document.getElementById("closeSheet")!.onclick = closeSheet;
	const payBtn = document.getElementById("payBotBtn");
	if (payBtn) payBtn.onclick = () => platform.openTelegramLink(buyUrl);

	const shieldBtn = document.getElementById("shareShieldBtn");
	if (shieldBtn) {
		shieldBtn.onclick = async () => {
			await api.claimShareShield().catch(() => {});
			await refreshState();
			openStorySheet();
			showToast("🛡️ +1!");
		};
	}
}

function openCooldownSheet(remainingMs: number) {
	openSheet(`
		<div class="sheet-head">
			<div><div class="eyebrow"><span>⏳ RECOVERY</span></div><h3 style="font-size:19px;">${tr(lang, "cool.title")}</h3></div>
			<button class="close-btn" id="closeSheet">✕</button>
		</div>
		<p class="desc">${tr(lang, "cool.desc", { time: fmtRemaining(remainingMs) })}</p>
		<button class="btn-primary" id="coolOk">${tr(lang, "cool.ok")}</button>
	`);
	document.getElementById("closeSheet")!.onclick = closeSheet;
	document.getElementById("coolOk")!.onclick = closeSheet;
}

function openStorySheet() {
	if (!state) return;
	const s = state;
	const doneCount = s.lessons.filter((l) => l.status === "done").length;

	openSheet(`
		<div class="sheet-head">
			<div><div class="eyebrow"><span>📸 STORIES</span></div><h3 style="font-size:19px;">${tr(lang, "story.title")}</h3></div>
			<button class="close-btn" id="closeSheet">✕</button>
		</div>
		<p class="desc" style="margin-bottom:6px;">${tr(lang, "story.sub")}</p>
		<div class="story-preview-wrap"><canvas id="storyCanvas" width="1080" height="1920"></canvas></div>
		<button class="btn-primary" id="dlStoryBtn">${tr(lang, "story.download")}</button>
	`);
	document.getElementById("closeSheet")!.onclick = closeSheet;

	const canvas = document.getElementById("storyCanvas") as HTMLCanvasElement;
	drawStoryCard(canvas, {
		lang,
		completedCount: doneCount,
		totalLessons: s.lessons.length,
		xpTotal: s.profile.xpTotal,
		streakCount: s.profile.streakCount,
		nickname: s.profile.nickname,
		avatar: s.profile.avatar,
	});
	document.getElementById("dlStoryBtn")!.onclick = () => {
		const a = document.createElement("a");
		a.download = `deep-core-${doneCount}of${s.lessons.length}.png`;
		a.href = canvas.toDataURL("image/png");
		a.click();
		platform.hapticNotify("success");
	};
}

async function refreshState() {
	state = await api.getState();
	renderMain();
}

async function boot() {
	platform.init();
	mountShell();

	if (!platform.initData) {
		const cfg = await api.getConfig().catch(() => null);
		renderOpenInTelegram(cfg?.botUsername ?? "coach_liz_bot");
		return;
	}

	try {
		await refreshState();
	} catch (e) {
		if (e instanceof ClientApiError && e.status === 401) {
			renderOpenInTelegram();
			return;
		}
		document.getElementById("shell")!.innerHTML = `
			<div class="center-screen"><div class="card">Error: ${esc(e instanceof Error ? e.message : String(e))}</div></div>
		`;
	}
}

void boot();
