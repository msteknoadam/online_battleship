declare global {
	interface Window {
		socket: Socket;
	}
}

import { io, Socket } from "socket.io-client";
import * as utils from "./utils";
import * as types from "../typings";
import * as CONFIG from "../gameConfig";
import { launchConfetti } from "./confetti";
import { initializeSound } from "./effects";

initializeSound();
let hasReceivedGame = false;

const socket = io("//" + window.location.host, {
	query: { session_id: utils.getCookie("USERDATA") },
});

const getPickedBoxIds = () =>
	Array.prototype.map.call(
		document.querySelectorAll(".playTable .picked button"),
		(button: HTMLButtonElement) => button.innerText
	) as string[];

const updatePickingStatus = (statusText: HTMLSpanElement) => {
	utils.removeButtonIfExists(".confirmButton");
	const pickedBoxIds = getPickedBoxIds();
	const placeToPick = CONFIG.placesToPick - pickedBoxIds.length;
	if (placeToPick > 0) {
		document.body.className = "picking";
		statusText.innerText = `${CONFIG.fleetRuleText} ${placeToPick} more ${placeToPick === 1 ? "box" : "boxes"} to pick.`;
		return;
	}
	document.body.className = "noPicksLeft";
	const fleetError = CONFIG.validateFleet(pickedBoxIds);
	if (fleetError) {
		statusText.innerText = `${fleetError} Click a picked box to remove it.`;
		return;
	}
	statusText.innerText = "Fleet looks good! Confirm your placements.";
	const confirmButton = document.createElement("button");
	confirmButton.innerText = "Confirm Placements";
	confirmButton.className = "confirmButton";
	confirmButton.onclick = () => {
		const pickedButtons: types.pickedButtons = {};
		pickedBoxIds.forEach((boxId) => (pickedButtons[boxId] = "miss"));
		gameSocket.emit("setPlacement", pickedButtons);
	};
	statusText.parentElement.appendChild(confirmButton);
};

const gameSocket = io(
	"//" + window.location.host + `/${location.pathname.replace("/game/", "")}`,
	{
		query: { session_id: utils.getCookie("USERDATA") },
	}
);

window.socket = socket;

socket.on("initialize", (data: string) => {
	utils.removeButtonIfExists(".leaveGame");
	const leaveButton = document.createElement("button");
	leaveButton.innerText = "Leave Game";
	leaveButton.className = "leaveGame";
	leaveButton.onclick = () => {
		socket.emit("leaveGame");
	};
	document.body.querySelector(".topbar").appendChild(leaveButton);
});

socket.on("clientError", (error: string) => {
	utils.error(error);
});

gameSocket.on("clientError", (error: string) => {
	utils.error(error);
});

gameSocket.on("pickSuccessful", () => {
	document.body.className = "pickSuccessful";
	utils.removeButtonIfExists(".confirmButton");
});

gameSocket.on("disconnect", () => {
	hasReceivedGame = false;
});

gameSocket.on("currentGame", (activeGame: types.clientSideGame) => {
	// console.log(activeGame);
	const statusText = <HTMLSpanElement>(
		document.querySelector(".topbar .status")
	);
	const user = activeGame.userA ? "userA" : "userB";
	if (activeGame.state === "WAITING") {
		statusText.innerText = "Waiting for some opponent to join.";
		document.body.className = "waiting";
	} else if (activeGame.state === "PICKING") {
		if (
			Object.keys(activeGame[user].ships).length === CONFIG.placesToPick
		) {
			utils.placeAlreadyPicked(activeGame[user].ships);
			statusText.innerText = `Your ship placements are confirmed. Please wait until your opponent confirms aswell.`;
			document.body.className = "pickSuccessful";
		} else {
			updatePickingStatus(statusText);
			document.body
				.querySelectorAll("table.playTable button")
				.forEach((button: HTMLButtonElement) => {
					button.onclick = () => {
						button.parentElement.classList.toggle("picked");
						updatePickingStatus(statusText);
					};
				});
		}
	} else if (activeGame.state === "STARTED") {
		utils.placeAlreadyPicked(activeGame[user].ships);
		utils.placeAlreadyBombed(activeGame[user].bombarded, hasReceivedGame);
		utils.placeAlreadyPredicted(activeGame[user].predicted, hasReceivedGame);
		utils.removeButtonIfExists(".confirmButton");
		if (activeGame[user].turn) {
			document.body.className = "started turn";
			statusText.innerText =
				"It's your turn! Click to a button on prediction table to bomb that coordinate.";
		} else {
			document.body.className = "started noTurn";
			statusText.innerText =
				"It's your opponent's turn. Please wait while the other user is choosing a coordinate to bomb.";
		}
		document
			.querySelectorAll(`.predictionTable button:not([class=bombed])`)
			.forEach((button: HTMLButtonElement) => {
				button.onclick = () => {
					gameSocket.emit("bombCoordinate", button.innerText);
				};
			});
	} else if (activeGame.state === "FINISHED") {
		utils.placeAlreadyBombed(activeGame[user].bombarded, hasReceivedGame);
		utils.placeAlreadyPredicted(activeGame[user].predicted, hasReceivedGame);
		utils.placeAlreadyPicked(activeGame[user].ships);
		utils.placeAlreadyPicked(activeGame.opponentShips || {}, ".predictionTable");
		utils.setGameEnded(
			activeGame[user].won
				? "Congratulations! You won!"
				: "The other user won the game. You lost!"
		);
		document.body.className = "finished";
		if (activeGame[user].won) launchConfetti();
	}
	hasReceivedGame = true;
});

gameSocket.on("gameEnded", (message?: string) => {
	utils.setGameEnded(message);
});

socket.on("onlineCount", (onlineCount: number) => {
	utils.setOnlineCount(onlineCount);
});

const columns = "ABCDEFGHIJ".split("");
const rows = Array.from(Array(11).keys()).slice(1);

const playTable = document.createElement("table");
playTable.className = "playTable";
const predictionTable = document.createElement("table");
predictionTable.className = "predictionTable";
for (let i = 0; i < rows.length + 1; i++) {
	const rowEl = document.createElement("tr");
	rowEl.className = `row${i}`;
	playTable.appendChild(rowEl);
	predictionTable.appendChild(rowEl.cloneNode(true));
	if (i === 0) {
		const playTableText = document.createElement("th");
		playTableText.innerText = "Play Table";
		const predictionTableText = document.createElement("th");
		predictionTableText.innerText = "Prediction Table";
		playTable.querySelector(`.row0`).appendChild(playTableText);
		predictionTable.querySelector(`.row0`).appendChild(predictionTableText);
	}
}
for (let i = 1; i < (columns.length + 1) * (rows.length + 1); i++) {
	const rowNum = Math.floor(i / (rows.length + 1));
	const columnTag = columns[(i % (rows.length + 1)) - 1];
	if (i <= columns.length) {
		// console.log(`Column Header: ${columnTag}`);
		const columnEl = document.createElement("th");
		columnEl.innerText = columnTag;
		columnEl.className = `columnth${columnTag}`;
		playTable.querySelector(`.row0`).appendChild(columnEl);
		predictionTable
			.querySelector(`.row0`)
			.appendChild(columnEl.cloneNode(true));
	} else if (i > columns.length && i % (rows.length + 1) === 0) {
		// console.log(`Row Header: ${rowNum}`);
		const rowEl = document.createElement("th");
		rowEl.innerText = `${rowNum}`;
		rowEl.className = `rowth${rowNum}`;
		playTable.querySelector(`.row${rowNum}`).appendChild(rowEl);
		predictionTable
			.querySelector(`.row${rowNum}`)
			.appendChild(rowEl.cloneNode(true));
	} else {
		const boxId = `${columnTag}${rowNum}`;
		// console.log(`Normal Box: ${boxId}`);
		const boxEl = document.createElement("td");
		const boxButton = document.createElement("button");
		boxEl.className = `boxtd${boxId}`;
		boxButton.className = `boxbutton${boxId}`;
		boxButton.innerText = boxId;
		boxEl.appendChild(boxButton);
		playTable.querySelector(`.row${rowNum}`).appendChild(boxEl);
		predictionTable
			.querySelector(`.row${rowNum}`)
			.appendChild(boxEl.cloneNode(true));
	}
}
document.body.appendChild(playTable);
document.body.appendChild(predictionTable);
