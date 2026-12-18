const assert = require("node:assert/strict");
const { test } = require("node:test");
const { resolve } = require("node:path");

require("ts-node").register({ project: resolve(__dirname, "../backend/tsconfig.json") });
const { emitClientSideGame } = require("../backend/utils.ts");

const makeGame = (state) => ({
	state,
	userA: { uid: "alice", ships: { A1: "miss" }, bombarded: {}, predicted: {}, turn: true, won: false },
	userB: { uid: "bob", ships: { J10: "miss" }, bombarded: {}, predicted: {}, turn: false, won: false },
});

const getSnapshots = (game) => {
	const snapshots = {};
	const sockets = new Map(["alice", "bob", "outsider"].map((id) => [id, {
		request: { session: { id } },
		emit(event, payload) {
			assert.equal(event, "currentGame");
			snapshots[id] = JSON.parse(JSON.stringify(payload));
		},
	}]));
	emitClientSideGame(game, { sockets });
	return snapshots;
};

test("opponent placements stay private in every unfinished state", () => {
	for (const state of ["WAITING", "PICKING", "STARTED"]) {
		const game = makeGame(state);
		const snapshots = getSnapshots(game);
		assert.deepEqual(snapshots.alice, { state, userA: game.userA });
		assert.deepEqual(snapshots.bob, { state, userB: game.userB });
		assert.equal(snapshots.outsider, undefined);
	}
});

test("both players receive the opponent's full fleet after a win", () => {
	const game = makeGame("FINISHED");
	game.userA.won = true;
	game.userB.bombarded = { J10: "hit" };
	const snapshots = getSnapshots(game);
	assert.deepEqual(snapshots.alice.opponentShips, game.userB.ships);
	assert.deepEqual(snapshots.bob.opponentShips, game.userA.ships);
	assert.equal(snapshots.alice.userB, undefined);
	assert.equal(snapshots.bob.userA, undefined);
	assert.equal(snapshots.outsider, undefined);
});

test("leaving a game also reveals both fleets without requiring a winner", () => {
	const game = makeGame("FINISHED");
	const snapshots = getSnapshots(game);
	assert.deepEqual(snapshots.alice.opponentShips, { J10: "miss" });
	assert.deepEqual(snapshots.bob.opponentShips, { A1: "miss" });
	assert.equal(game.userA.won, false);
	assert.equal(game.userB.won, false);
});

test("the lobby lists only joinable games, without ships or player IDs", () => {
	const { lobbyGames } = require("../backend/utils.ts");
	const games = {
		gWait: makeGame("WAITING"),
		gPick: makeGame("PICKING"),
		gPlay: makeGame("STARTED"),
		gDone: makeGame("FINISHED"),
	};
	const lobby = lobbyGames(games);
	assert.deepEqual(lobby, { gWait: { state: "WAITING" } });
	const sent = JSON.stringify(lobby);
	for (const secret of ["alice", "bob", "A1", "J10"]) assert.ok(!sent.includes(secret), `lobby leaks ${secret}`);
});
