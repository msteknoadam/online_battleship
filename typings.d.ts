export type gamePlayer = {
	uid: string | undefined;
	ships: {
		[s: string]: "hit" | "miss";
	};
	bombarded: {
		[s: string]: "hit" | "miss";
	};
	predicted: {
		[s: string]: "hit" | "miss";
	};
	turn: boolean;
	won: boolean;
};

export type activeGame = {
	userA: gamePlayer & { uid: string };
	userB: gamePlayer;
	state: "WAITING" | "PICKING" | "STARTED" | "FINISHED";
};

export type activeGames = {
	[s: string]: activeGame;
};

// Each player receives only their own state until the match is finished.
export type clientSideGame = {
	state: activeGame["state"];
	userA?: gamePlayer;
	userB?: gamePlayer;
	opponentShips?: pickedButtons;
};

export type playingUsers = {
	[s: string]: string;
};

// What every visitor sees in the lobby: the games waiting for a second player, and nothing else.
export type lobbyGames = {
	[s: string]: { state: "WAITING" };
};

export type pickedButtons = {
	[s: string]: "hit" | "miss";
};
