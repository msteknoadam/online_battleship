import type { Socket } from "socket.io-client";
import * as types from "../typings";
import { showShotEffect } from "./effects";

export const setCookie = (
	cname: string,
	cvalue: string,
	exdays: number = 1
) => {
	var d = new Date();
	d.setTime(d.getTime() + exdays * 24 * 60 * 60 * 1000);
	var expires = "expires=" + d.toUTCString();
	document.cookie = cname + "=" + cvalue + ";" + expires + ";path=/";
};

export const getCookie = (cname: string) => {
	var name = cname + "=";
	var decodedCookie = decodeURIComponent(document.cookie);
	var ca = decodedCookie.split(";");
	for (var i = 0; i < ca.length; i++) {
		var c = ca[i];
		while (c.charAt(0) == " ") {
			c = c.substring(1);
		}
		if (c.indexOf(name) == 0) {
			return c.substring(name.length, c.length);
		}
	}
	return "";
};

export const insertToArray = (arr: Array<any>, index: number, newItem: any) => [
	...arr.slice(0, index),
	newItem,
	...arr.slice(index)
];

export const error = (error: string) => {
	let errorBox = document.createElement("div");
	errorBox.className = "toast";
	errorBox.innerText = error;
	errorBox.onclick = () => {
		if (errorBox) {
			errorBox.parentElement.removeChild(errorBox);
			errorBox = undefined;
		}
	};
	setTimeout(() => {
		if (errorBox) {
			errorBox.parentElement.removeChild(errorBox);
			errorBox = undefined;
		}
	}, 10e3);
	document.body.appendChild(errorBox);
};

export const addJoinGameButton = (
	gameId: string,
	socket: Socket
) => {
	const joinButton = document.createElement("button");
	joinButton.innerText = `Join Game #${gameId}`;
	joinButton.onclick = () => socket.emit("joinGame", gameId);
	joinButton.className = "joinGame";
	joinButton.title = `${gameId}`;
	document.querySelector(".activeGames").append(joinButton);
};

export const boxIdRegex = /^[A-Z][0-9]+$/;

export const setGameEnded = (optionalMessage: string = "") => {
	const statusText = <HTMLSpanElement>(
		document.querySelector(".topbar .status")
	);
	statusText.innerText = `${optionalMessage} The game has ended. You can now leave this page.`;
	document.body.className = "finished";
	removeButtonIfExists(".confirmButton");
	const leaveButton = document.querySelector<HTMLButtonElement>(".leaveGame");
	if (leaveButton) leaveButton.onclick = () => (location.href = location.origin);
};

export const placeAlreadyPicked = (pickedShips: types.pickedButtons, tableSelector = ".playTable") => {
	Object.keys(pickedShips).forEach((boxId: string) => {
		const el = document.querySelector(`${tableSelector} .boxtd${boxId}`);
		if (!el) return;
		el.classList.add("picked");
		const button = el.querySelector("button");
		button.setAttribute("aria-label", `${boxId}: ship${el.classList.contains("hit") ? " (hit)" : ""}`);
	});
};

export const removeButtonIfExists = (buttonClass: string) => {
	const button = document.querySelector(buttonClass);
	if (button) button.parentElement.removeChild(button);
};

export const setOnlineCount = (onlineCount: number) => {
	(<HTMLSpanElement>(
		document.querySelector(".onlineCount")
	)).innerText = `${onlineCount}`;
};

const placeShots = (tableSelector: string, shots: types.pickedButtons, animate: boolean) => {
	Object.keys(shots).forEach((boxId) => {
		const el = document.querySelector(`${tableSelector} .boxtd${boxId}`);
		if (!el) return;
		const isNewShot = !el.classList.contains("bombed");
		el.classList.add("bombed", shots[boxId]);
		el.querySelector("button").setAttribute("aria-label", `${boxId}: ${shots[boxId]}`);
		if (animate && isNewShot) showShotEffect(el, shots[boxId]);
	});
};

export const placeAlreadyBombed = (shots: types.pickedButtons, animate = false) =>
	placeShots(".playTable", shots, animate);

export const placeAlreadyPredicted = (shots: types.pickedButtons, animate = false) =>
	placeShots(".predictionTable", shots, animate);
