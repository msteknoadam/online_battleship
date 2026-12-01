type ShotResult = "hit" | "miss";

let audioContext: AudioContext;
let soundEnabled = true;

// Unlock audio from a real gesture so incoming shots can also make a sound.
const unlockAudio = () => {
	if (!soundEnabled) return;
	try {
		const AudioContextClass = window.AudioContext ||
			(window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioContextClass) return;
		if (!audioContext) audioContext = new AudioContextClass();
		if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
	} catch (error) {
		// Audio is optional; unsupported browsers should still be able to play.
	}
};

export const initializeSound = () => {
	const button = document.createElement("button");
	button.className = "soundToggle";
	button.type = "button";
	const updateButton = () => {
		button.textContent = soundEnabled ? "🔊 Sound on" : "🔇 Sound off";
		button.setAttribute("aria-label", "Game sound");
		button.setAttribute("aria-pressed", String(soundEnabled));
	};
	button.onclick = () => {
		soundEnabled = !soundEnabled;
		updateButton();
		if (soundEnabled) unlockAudio();
	};
	updateButton();
	document.querySelector(".topbar").appendChild(button);
	document.addEventListener("pointerdown", unlockAudio, true);
	document.addEventListener("keydown", unlockAudio, true);
};

const playShotSound = (result: ShotResult) => {
	if (!soundEnabled || !audioContext || audioContext.state !== "running") return;
	try {
		const context = audioContext;
		const start = context.currentTime;
		const hit = result === "hit";
		const duration = hit ? 0.38 : 0.22;
		const gain = context.createGain();
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(hit ? 0.18 : 0.12, start + 0.008);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		gain.connect(context.destination);

		// Original short tones with a soft Pop-like splash and a low Basso-like hit.
		const tone = context.createOscillator();
		tone.type = hit ? "triangle" : "sine";
		tone.frequency.setValueAtTime(hit ? 140 : 620, start);
		tone.frequency.exponentialRampToValueAtTime(hit ? 38 : 180, start + duration);
		tone.connect(gain);
		tone.start(start);
		tone.stop(start + duration);

		const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
		const samples = buffer.getChannelData(0);
		for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (hit ? 0.7 : 0.3);
		const noise = context.createBufferSource();
		noise.buffer = buffer;
		const filter = context.createBiquadFilter();
		filter.type = hit ? "lowpass" : "bandpass";
		filter.frequency.setValueAtTime(hit ? 1600 : 2400, start);
		filter.frequency.exponentialRampToValueAtTime(hit ? 100 : 500, start + duration);
		noise.connect(filter);
		filter.connect(gain);
		noise.start(start);
		noise.onended = () => {
			tone.disconnect();
			noise.disconnect();
			filter.disconnect();
			gain.disconnect();
		};
	} catch (error) {
		// A blocked audio device must not interrupt the game state update.
	}
};

export const showShotEffect = (cell: Element, result: ShotResult) => {
	const effect = document.createElement("span");
	effect.className = `shot-effect shot-${result}`;
	effect.textContent = result === "hit" ? "💥" : "💦";
	effect.setAttribute("aria-hidden", "true");
	// Keep effects outside the button: its text is still the coordinate sent to the server.
	cell.appendChild(effect);
	setTimeout(() => effect.remove(), 800);
	playShotSound(result);
};
