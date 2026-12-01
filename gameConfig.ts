export const shipLengths = [5, 4, 3, 3];
export const placesToPick = shipLengths.reduce((sum, length) => sum + length, 0);
export const gameTimeoutInMinutes = 5;

export const columns = "ABCDEFGHIJ";
export const rowCount = 10;
export const fleetRuleText = "Place ships of 5, 4, 3 and 3 boxes, each in a straight horizontal or vertical line.";

/**
 * Checks that the picked boxes (e.g. ["A1", "A2", ...]) can be split into straight
 * horizontal/vertical ships matching `shipLengths`. Ships may touch each other.
 * Returns an error message, or null when the fleet is valid.
 */
export const validateFleet = (boxIds: string[]): string | null => {
	if (boxIds.length !== placesToPick) return `You need to pick exactly ${placesToPick} boxes.`;

	const taken: { [key: string]: boolean } = {};
	const cells: { col: number; row: number }[] = [];
	for (let i = 0; i < boxIds.length; i++) {
		const match = /^([A-Z])(\d+)$/.exec(boxIds[i]);
		const col = match ? columns.indexOf(match[1]) : -1;
		const row = match ? parseInt(match[2], 10) : -1;
		if (col < 0 || row < 1 || row > rowCount) return `Invalid box: ${boxIds[i]}`;
		const key = `${col},${row}`;
		if (taken[key]) return `Duplicate box: ${boxIds[i]}`;
		taken[key] = true;
		cells.push({ col, row });
	}
	// Reading order (top-to-bottom, left-to-right): the first unused cell is always the
	// top/left end of whichever ship covers it, so only "right" and "down" need trying.
	cells.sort((a, b) => a.row - b.row || a.col - b.col);

	const used: { [key: string]: boolean } = {};
	const solve = (remaining: number[]): boolean => {
		if (remaining.length === 0) return true;
		let start: { col: number; row: number } | undefined;
		for (let i = 0; i < cells.length; i++) {
			if (!used[`${cells[i].col},${cells[i].row}`]) {
				start = cells[i];
				break;
			}
		}
		if (!start) return false;
		const directions = [
			[1, 0],
			[0, 1],
		];
		for (let li = 0; li < remaining.length; li++) {
			const length = remaining[li];
			if (remaining.indexOf(length) !== li) continue; // skip duplicate lengths
			for (let d = 0; d < directions.length; d++) {
				const keys: string[] = [];
				for (let step = 0; step < length; step++) {
					const key = `${start.col + directions[d][0] * step},${start.row + directions[d][1] * step}`;
					if (!taken[key] || used[key]) break;
					keys.push(key);
				}
				if (keys.length !== length) continue;
				keys.forEach((key) => (used[key] = true));
				if (solve(remaining.slice(0, li).concat(remaining.slice(li + 1)))) return true;
				keys.forEach((key) => delete used[key]);
			}
		}
		return false;
	};

	return solve(shipLengths.slice()) ? null : `Invalid layout. ${fleetRuleText}`;
};
