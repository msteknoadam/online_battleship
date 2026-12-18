import express from "express";
import { Server, Namespace } from "socket.io";
import * as http from "http";
import * as path from "path";
import * as fs from "fs";
import { randomBytes } from "crypto";
import session from "express-session";
import * as utils from "./utils";
import * as types from "../typings";
import * as CONFIG from "../gameConfig";
import { createLogger, format, transports } from "winston";
const PORT = process.env.PORT || 3000;
const logger = createLogger({
	level: "info",
	format: format.combine(
		format.timestamp({
			format: "YYYY-MM-DD HH:mm:ss",
		}),
		format.errors({ stack: true }),
		format.splat(),
		format.json()
	),
	defaultMeta: { service: "BattleShip" },
	transports: [
		//
		// - Write to all logs with level `info` and below to `quick-start-combined.log`.
		// - Write all logs error (and below) to `quick-start-error.log`.
		//
		new transports.File({
			filename: "logs/battleship-error.log",
			level: "error",
		}),
		new transports.File({ filename: "logs/battleship-combined.log" }),
	],
});
const userList: Map<string, string> = new Map();
const app = express();
// Signs the session cookies. Sessions only live in memory and end with the process anyway, so a new
// random secret on every start costs nothing, and nobody can sign a session cookie of their own.
const secretKey = process.env.SESSION_SECRET || randomBytes(32).toString("hex");
const sessionMiddleware = session({
	secret: secretKey,
	resave: false,
	saveUninitialized: true,
});
app.use(sessionMiddleware);
const server = http.createServer(app);
const io = new Server(server);
// Share the express session with Socket.IO (applies to every namespace).
io.engine.use(sessionMiddleware);
let onlineSessions: string[] = [];

const activeGames: types.activeGames = {};
const gameSockets: { [s: string]: Namespace } = {};
const playingUsers: types.playingUsers = {};

setInterval(() => {
	io.emit("onlineCount", onlineSessions.length);
}, 60e3);

const createGame = (creatorUserid: string) => {
	const gameId = "g" + utils.makeid();
	if (!activeGames[gameId]) {
		activeGames[gameId] = {
			userA: {
				uid: creatorUserid,
				ships: {},
				bombarded: {},
				predicted: {},
				turn: true,
				won: false,
			},
			userB: {
				uid: undefined,
				ships: {},
				bombarded: {},
				predicted: {},
				turn: false,
				won: false,
			},
			state: "WAITING",
		};
		const gameNsp = io.of(`/${gameId}`);
		setTimeout(() => {
			if (activeGames[gameId].state === "WAITING") {
				endGame(gameId, activeGames[gameId].userA.uid);
				gameNsp.emit("");
			}
		}, CONFIG.gameTimeoutInMinutes * 6 * 10e3);
		gameNsp.on("connection", (socket) => {
			const activeGame = activeGames[gameId];
			const user =
				activeGame.userA.uid === socket.request.session.id
					? "userA"
					: activeGame.userB.uid === socket.request.session.id
					? "userB"
					: "unauthorized";
			if (user !== "unauthorized") {
				const otherUser = user === "userA" ? "userB" : "userA";
				// console.log(socket.request.session.id);
				utils.emitClientSideGame(activeGame, gameNsp);
				socket.on("setPlacement", (pickedButtons: types.pickedButtons) => {
					if (activeGame.state !== "PICKING") {
						socket.emit("clientError", "Ship placements can only be changed before the game starts.");
						return;
					}
					const fleetError =
						pickedButtons && typeof pickedButtons === "object"
							? CONFIG.validateFleet(Object.keys(pickedButtons))
							: "Invalid placements.";
					if (fleetError) {
						socket.emit("clientError", `Couldn't set your ship placements. ${fleetError}`);
						logger.info(
							`Warning: User ${socket.request.session.id}${
								utils.getUsername(userList, socket.request.session.id)
									? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
									: ""
							} tried to set ${JSON.stringify(pickedButtons)} as their picked buttons which seems not ok.`
						);
					} else {
						if (Object.keys(activeGame[user].ships).length === CONFIG.placesToPick) {
							socket.emit(
								"clientError",
								"You already have sent your placements. Please refresh your page."
							);
							logger.info(
								`Warning: User ${socket.request.session.id}${
									utils.getUsername(userList, socket.request.session.id)
										? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
										: ""
								} tried to run "setPlacement" while that user has already picked placements.`
							);
						} else {
							Object.keys(pickedButtons).forEach((key) => (pickedButtons[key] = "miss"));
							activeGame[user].ships = pickedButtons;
							socket.emit("pickSuccessful");
							logger.info(
								`Info: User #${
									socket.request.session.id
								} successfully set their placements as ${JSON.stringify(pickedButtons)}.`
							);
							if (
								Object.keys(activeGame[user].ships).length === CONFIG.placesToPick &&
								Object.keys(activeGame[user === "userA" ? "userB" : "userA"].ships).length ===
									CONFIG.placesToPick
							) {
								activeGame.state = "STARTED";
								logger.info(`Info: Game #${gameId} has started.`);
							}
							utils.emitClientSideGame(activeGame, gameNsp);
						}
					}
				});
				socket.on("bombCoordinate", (coordinate: string) => {
					if (activeGame.state !== "STARTED") {
						socket.emit("clientError", "You can only fire while the game is in progress.");
						return;
					}
					if (utils.boxIdRegex.test(coordinate)) {
						if (activeGame[user].turn) {
							if (!activeGame[user].predicted[coordinate]) {
								activeGame[user].predicted[coordinate] = activeGame[otherUser].ships[coordinate]
									? "hit"
									: "miss";
								activeGame[otherUser].bombarded[coordinate] = activeGame[otherUser].ships[coordinate]
									? "hit"
									: "miss";
								logger.info(
									`Info: User #${socket.request.session.id} bombed ${coordinate} coordinate successfully.`
								);
								if (
									Object.keys(activeGame[user].predicted).filter(
										(key) => activeGame[user].predicted[key] === "hit"
									).length === CONFIG.placesToPick
								) {
									activeGame[user].turn = false;
									activeGame[otherUser].turn = false;
									activeGame[user].won = true;
									activeGame.state = "FINISHED";
									utils.emitClientSideGame(activeGame, gameNsp);
									socket.emit("gameEnded", "Congratulations! You won!");
									socket.broadcast.emit("gameEnded", `The other user won the game. You lost!`);
									logger.info(
										`Info: User ${socket.request.session.id}${
											utils.getUsername(userList, socket.request.session.id)
												? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
												: ""
										} won game #${gameId}.`
									);
									endGame(gameId, activeGame.userA.uid, activeGame.userB.uid);
								} else {
									activeGame[user].turn = false;
									activeGame[otherUser].turn = true;
									utils.emitClientSideGame(activeGame, gameNsp);
								}
							} else {
								socket.emit(
									"clientError",
									"You have already bombed that coordinate. Please refresh your page."
								);
								logger.info(
									`Warning! User ${socket.request.session.id}${
										utils.getUsername(userList, socket.request.session.id)
											? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
											: ""
									} tried to bomb ${coordinate} which is already bombed.`
								);
							}
						} else {
							socket.emit("clientError", "It's not your turn yet. Please wait for your opponent's move.");
							logger.info(
								`Warning! User ${socket.request.session.id}${
									utils.getUsername(userList, socket.request.session.id)
										? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
										: ""
								} tried to bomb ${coordinate} while it's not that user's turn.`
							);
						}
					} else {
						socket.emit(
							"clientError",
							"The coordinate you provided doesn't seem appropriate. Please try again."
						);
						logger.info(
							`Warning! User ${socket.request.session.id}${
								utils.getUsername(userList, socket.request.session.id)
									? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
									: ""
							} tried to bomb ${coordinate} coordinate which doesn't seem ok.`
						);
					}
				});
			} else {
				logger.info(
					`Warning! User ${socket.request.session.id}${
						utils.getUsername(userList, socket.request.session.id)
							? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
							: ""
					} tried to access to game #${gameId} which is a game that user doesn't belong to.`
				);
			}
		});
		gameSockets[gameId] = gameNsp;
		return gameId;
	} else return createGame(creatorUserid);
};

const endGame = (gameId: string, userAuid: string, userBuid?: string) => {
	try {
		delete playingUsers[userAuid];
		if (userBuid) delete playingUsers[userBuid];
	} catch (e) {
		logger.error(`There has been an error while trying to end the game #${gameId}`);
	}
};

app.get("/", (req, res) => {
	if (!playingUsers[req.session.id]) utils.sendClientPage(res, "index.html");
	else res.send(`<script>location.href = location.origin + '/game/${playingUsers[req.session.id]}'</script>`);
});

app.get("/game/*rest", (req, res) => {
	const requestedGame = req.path.replace("/game/", "");
	if (requestedGame.includes(".")) {
		const filePath = utils.resolveClientFile(requestedGame);
		if (filePath) res.sendFile(filePath);
		else utils.error404(req, res);
	} else {
		if (!activeGames[requestedGame]) utils.error404(req, res);
		else if (
			req.session.id !== activeGames[requestedGame].userA.uid &&
			req.session.id !== activeGames[requestedGame].userB.uid
		)
			utils.error401(req, res);
		else {
			utils.sendClientPage(res, "game.html", 200, (html) => html.replace("{{ gameId }}", requestedGame));
		}
	}
});

app.get(/\.ts$/, (req, res) => {
	utils.sendOpenSourcePage(req, res);
});

app.get(/^\/node_modules/, (req, res) => {
	utils.sendOpenSourcePage(req, res);
});

app.get("/{*rest}", (req, res) => {
	const filePath = utils.resolveClientFile(req.path);
	if (!filePath) return utils.error404(req, res);
	fs.exists(filePath, (exists) => {
		if (exists) res.sendFile(filePath);
		else utils.error404(req, res);
	});
});

io.on("connection", (socket) => {
	if (!onlineSessions.includes(socket.request.session.id)) onlineSessions.push(socket.request.session.id);
	socket.emit("initialize", `Hello ${utils.getUsername(userList, socket.request.session.id)}`);

	// Everyone gets this list, so it holds only the games waiting for a player: no ships, no player IDs.
	socket.emit("activeGames", utils.lobbyGames(activeGames));
	socket.emit("onlineCount", onlineSessions.length);

	socket.on("createGame", () => {
		const gameId = createGame(socket.request.session.id);
		socket.emit("gameCreateSuccessful", gameId);
		socket.broadcast.emit("gameCreated", gameId);
		playingUsers[socket.request.session.id] = gameId;
		logger.info(
			`Info: User ${socket.request.session.id}${
				utils.getUsername(userList, socket.request.session.id)
					? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
					: ""
			} successfully created game #${gameId}`
		);
	});
	socket.on("setUsername", (newUsername: string) => {
		userList.set(socket.request.session.id, newUsername);
		logger.info(`User #${socket.request.session.id} changed his username to ${newUsername}`);
	});
	socket.on("joinGame", (gameId: string) => {
		if (!activeGames[gameId]) {
			socket.emit(
				"clientError",
				"There has been an error while trying to join the game. It seems like that game doesn't exist."
			);
			logger.info(
				`Warning! User ${socket.request.session.id}${
					utils.getUsername(userList, socket.request.session.id)
						? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
						: ""
				} tried to join to game #${gameId} which doesn't exist.`
			);
		} else if (activeGames[gameId].state !== "WAITING") {
			socket.emit("clientError", "Sorry, this game is already full/finished.");
			logger.info(
				`Warning: User ${socket.request.session.id}${
					utils.getUsername(userList, socket.request.session.id)
						? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
						: ""
				} tried to join to game #${gameId} which is already full.`
			);
		} else if (activeGames[gameId].userA.uid === socket.request.session.id) socket.emit("redirectJoin", gameId);
		else if (playingUsers[socket.request.session.id])
			socket.emit("redirectJoin", playingUsers[socket.request.session.id]);
		else {
			activeGames[gameId].userB.uid = socket.request.session.id;
			activeGames[gameId].state = "PICKING";
			socket.emit("joinSuccess", gameId);
			socket.broadcast.emit("gameClosedForJoin", gameId);
			playingUsers[socket.request.session.id] = gameId;
			utils.emitClientSideGame(activeGames[gameId], gameSockets[gameId]);
			logger.info(
				`Info: User ${socket.request.session.id}${
					utils.getUsername(userList, socket.request.session.id)
						? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
						: ""
				} successfully joined to the game #${gameId}`
			);
		}
	});

	socket.on("leaveGame", () => {
		const gameId = playingUsers[socket.request.session.id];
		if (gameId) {
			const gameSocket = gameSockets[gameId];
			const user = activeGames[gameId].userA.uid === socket.request.session.id ? "userA" : "userB";
			const otherUser = user === "userA" ? "userB" : "userA";
			activeGames[gameId].state = "FINISHED";
			activeGames[gameId].userA.turn = false;
			activeGames[gameId].userB.turn = false;
			utils.emitClientSideGame(activeGames[gameId], gameSocket);
			gameSocket.emit("gameEnded", `User ${user} left the game.`);
			logger.info(
				`Info: User #${activeGames[gameId][user].uid} and #${activeGames[gameId][otherUser].uid} successfully left the game #${gameId}`
			);
			delete playingUsers[activeGames[gameId].userA.uid];
			if (activeGames[gameId].userB.uid) delete playingUsers[activeGames[gameId].userB.uid];
		} else {
			socket.emit("clientError", "You aren't currently playing any games.");
			logger.info(
				`Warning: User ${socket.request.session.id}${
					utils.getUsername(userList, socket.request.session.id)
						? `Username: ${utils.getUsername(userList, socket.request.session.id)}`
						: ""
				} tried to run "leaveGame" command while that user is not in any games at the moment.`
			);
		}
	});

	socket.on("disconnect", () => {
		onlineSessions = onlineSessions.filter((val) => val !== socket.request.session.id);
	});
});

// Set HOST=127.0.0.1 to only accept connections from a local reverse proxy.
const HOST = process.env.HOST;
server.listen(Number(PORT), HOST, () => {
	console.log(`Listening on ${HOST || "*"}:${PORT}`);
});
