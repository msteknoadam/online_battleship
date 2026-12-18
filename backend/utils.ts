import { Request, Response } from "express";
import { readFile, statSync } from "fs";
import { join, resolve, sep } from "path";
import type { Namespace } from "socket.io";
import type { Session, SessionData } from "express-session";
import * as types from "../typings";

declare module "http" {
	interface IncomingMessage {
		// Set by the express-session middleware attached via io.engine.use()
		session: Session & Partial<SessionData>;
	}
}

type colorTypes = "red" | "yellow" | "green" | "black";

const colors: { [c in colorTypes]: string } = {
	red: "\x1B[31m",
	yellow: "\x1B[33m",
	green: "\x1B[32m",
	black: "\x1B[39m",
};

const clientDir = join(__dirname, "..", "client");

/**
 * Appends ?v=<file mtime> to local .js/.css references, so browsers (and Cloudflare's
 * browser cache TTL) fetch fresh copies after every deploy instead of stale cached ones.
 */
export const versionAssets = (html: string) =>
	html.replace(/(src|href)="((?:\.?\/)?)([\w.-]+\.(?:js|css))"/g, (match, attr, prefix, file) => {
		try {
			const version = Math.round(statSync(join(clientDir, file)).mtimeMs).toString(36);
			return `${attr}="${prefix}${file}?v=${version}"`;
		} catch (e) {
			return match;
		}
	});

/** Sends an HTML page with versioned asset links; the page itself is always revalidated. */
export const sendHtml = (res: Response, html: string, status: number = 200) => {
	res.status(status).set("Cache-Control", "no-cache").send(versionAssets(html));
};

export const sendClientPage = (
	res: Response,
	file: string,
	status: number = 200,
	transform: (html: string) => string = (html) => html
) => {
	readFile(join(clientDir, file), (err, data) => {
		if (err) return res.sendStatus(500);
		sendHtml(res, transform(data.toString()), status);
	});
};

const escapeHtml = (text: string) =>
	text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const error404 = (req: Request, res: Response) => {
	sendClientPage(res, "404.html", 404, (html) => html.replace("{{ req.path }}", escapeHtml(req.path)));
};

/** Resolves a request path inside the client directory; returns null if it escapes it. */
export const resolveClientFile = (requestPath: string): string | null => {
	const filePath = resolve(clientDir, "." + sep + requestPath);
	return filePath.startsWith(clientDir + sep) ? filePath : null;
};

export const error401 = (req: Request, res: Response) => {
	sendClientPage(res, "401.html", 401);
};

export const sendOpenSourcePage = (req: Request, res: Response) => {
	sendClientPage(res, "openSource.html");
};

export const makeid = (length: number = 15) => {
	var result = "";
	var characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
	var charactersLength = characters.length;
	for (var i = 0; i < length; i++) {
		result += characters.charAt(Math.floor(Math.random() * charactersLength));
	}
	return result;
};

export const emitClientSideGame = (activeGame: types.activeGame, gameSocket: Namespace) => {
	gameSocket.sockets.forEach((socket) => {
		const sessionId = socket.request.session.id;
		if (sessionId !== activeGame.userA.uid && sessionId !== activeGame.userB.uid) return;
		const user = sessionId === activeGame.userA.uid ? "userA" : "userB";
		const otherUser = user === "userA" ? "userB" : "userA";
		const clientSideGame: types.clientSideGame = {
			state: activeGame.state,
			[user]: activeGame[user],
		};
		if (activeGame.state === "FINISHED") {
			clientSideGame.opponentShips = activeGame[otherUser].ships;
		}
		socket.emit("currentGame", clientSideGame);
	});
};

/** The lobby's list of joinable games. Ships and player (session) IDs never leave the server. */
export const lobbyGames = (activeGames: types.activeGames): types.lobbyGames => {
	const lobby: types.lobbyGames = {};
	Object.keys(activeGames).forEach((gameId) => {
		if (activeGames[gameId].state === "WAITING") lobby[gameId] = { state: "WAITING" };
	});
	return lobby;
};

export const coloredConsoleLog = (text: string, color: colorTypes = "black") => {
	console.log(`${colors[color]}${text}${colors.black}`);
};

export const boxIdRegex = /^[A-Z][0-9]+$/;

export const getUsername = (userList: Map<string, string>, userId: string): string => {
	return userList.get(userId) || userId;
};
