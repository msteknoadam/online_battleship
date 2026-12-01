const COLORS = ["#2f6fed", "#30a46c", "#e5484d", "#f5a524", "#8e4ec6", "#12a594"];
let launched = false;

/** Fires a one-off burst of canvas confetti (once per page load). */
export const launchConfetti = () => {
	if (launched) return;
	launched = true;
	if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const canvas = document.createElement("canvas");
	canvas.className = "confetti";
	document.body.appendChild(canvas);
	const ctx = canvas.getContext("2d");
	const dpr = window.devicePixelRatio || 1;
	const resize = () => {
		canvas.width = window.innerWidth * dpr;
		canvas.height = window.innerHeight * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	};
	resize();
	window.addEventListener("resize", resize);

	const width = window.innerWidth;
	const pieces = Array.from(Array(180).keys()).map((i) => {
		const fromLeft = i % 2 === 0;
		return {
			x: fromLeft ? 0 : width,
			y: window.innerHeight * 0.65,
			vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 9),
			vy: -(9 + Math.random() * 11),
			size: 6 + Math.random() * 6,
			rotation: Math.random() * Math.PI,
			spin: (Math.random() - 0.5) * 0.3,
			color: COLORS[i % COLORS.length],
		};
	});

	const start = performance.now();
	const frame = (now: number) => {
		const elapsed = now - start;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.globalAlpha = Math.max(0, 1 - Math.max(0, elapsed - 3000) / 1500);
		pieces.forEach((p) => {
			p.vy += 0.3;
			p.vx *= 0.99;
			p.x += p.vx;
			p.y += p.vy;
			p.rotation += p.spin;
			ctx.save();
			ctx.translate(p.x, p.y);
			ctx.rotate(p.rotation);
			ctx.fillStyle = p.color;
			ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
			ctx.restore();
		});
		if (elapsed < 4500) requestAnimationFrame(frame);
		else {
			window.removeEventListener("resize", resize);
			canvas.remove();
		}
	};
	requestAnimationFrame(frame);
};
