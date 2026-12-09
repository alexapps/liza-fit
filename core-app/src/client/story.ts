// Client-side 1080x1920 vertical Stories progress card generator (<canvas>).

import type { Lang } from "../shared/types.ts";

export interface StoryCardData {
	lang: Lang;
	completedCount: number;
	totalLessons: number;
	xpTotal: number;
	streakCount: number;
	nickname: string;
	avatar: string;
}

function roundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

export function drawStoryCard(canvas: HTMLCanvasElement, data: StoryCardData): void {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const W = 1080;
	const H = 1920;

	const bg = ctx.createLinearGradient(0, 0, W, H);
	bg.addColorStop(0, "#1c1311");
	bg.addColorStop(0.5, "#140e0c");
	bg.addColorStop(1, "#271512");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, W, H);

	const glow = ctx.createRadialGradient(850, 320, 40, 850, 320, 620);
	glow.addColorStop(0, "rgba(239, 64, 56, 0.42)");
	glow.addColorStop(1, "rgba(239, 64, 56, 0)");
	ctx.fillStyle = glow;
	ctx.fillRect(0, 0, W, H);

	ctx.fillStyle = "#ef4038";
	ctx.font = "800 38px 'Open Sans', sans-serif";
	ctx.fillText("COACH LIZ FITNESS", 96, 210);

	ctx.fillStyle = "#fff8ef";
	ctx.font = "italic 800 112px 'Open Sans', sans-serif";
	ctx.fillText("DEEP CORE", 96, 360);
	ctx.fillStyle = "#ef4038";
	ctx.fillText("CHALLENGE", 96, 480);

	roundRect(ctx, 88, 590, 904, 760, 48);
	ctx.fillStyle = "rgba(255, 248, 239, 0.06)";
	ctx.fill();
	ctx.lineWidth = 3;
	ctx.strokeStyle = "rgba(239, 64, 56, 0.55)";
	ctx.stroke();

	ctx.fillStyle = "#fff8ef";
	ctx.font = "italic 800 170px 'Open Sans', sans-serif";
	ctx.fillText(`${data.completedCount} / ${data.totalLessons}`, 150, 820);

	ctx.fillStyle = "#c9bcb3";
	ctx.font = "700 42px 'Open Sans', sans-serif";
	const subtitle =
		data.lang === "en"
			? "WORKOUTS COMPLETED"
			: data.lang === "uk"
				? "ТРЕНУВАНЬ ПРОЙДЕНО"
				: "ТРЕНИРОВОК ПРОЙДЕНО";
	ctx.fillText(subtitle, 150, 895);

	roundRect(ctx, 150, 955, 780, 30, 15);
	ctx.fillStyle = "rgba(255,248,239,0.12)";
	ctx.fill();
	const ratio = data.totalLessons > 0 ? data.completedCount / data.totalLessons : 0;
	const fillW = Math.max(40, Math.round(ratio * 780));
	roundRect(ctx, 150, 955, fillW, 30, 15);
	const barG = ctx.createLinearGradient(150, 0, 930, 0);
	barG.addColorStop(0, "#ef4038");
	barG.addColorStop(1, "#f5b041");
	ctx.fillStyle = barG;
	ctx.fill();

	ctx.fillStyle = "#f5b041";
	ctx.font = "800 66px 'Open Sans', sans-serif";
	ctx.fillText(`⚡ ${data.xpTotal} XP`, 150, 1130);

	ctx.fillStyle = "#ff8a65";
	ctx.fillText(`🔥 ${data.streakCount}`, 620, 1130);

	ctx.fillStyle = "#a69891";
	ctx.font = "600 36px 'Open Sans', sans-serif";
	ctx.fillText(`${data.avatar} ${data.nickname}`, 150, 1265);

	roundRect(ctx, 88, 1500, 904, 150, 36);
	ctx.fillStyle = "#ef4038";
	ctx.fill();
	ctx.fillStyle = "#ffffff";
	ctx.font = "800 46px 'Open Sans', sans-serif";
	ctx.textAlign = "center";
	ctx.fillText("@coach_liz__  •  coachliz.fitness", W / 2, 1592);
	ctx.textAlign = "left";
}
