import { io } from "socket.io-client";

const GAME_SERVER_URL_KEY = "tic-tac-toe-game-server-url";
let gameSocket;

export function getConfiguredGameServerUrl() {
  if (typeof window !== "undefined") {
    return window.localStorage.getItem(GAME_SERVER_URL_KEY) || process.env.NEXT_PUBLIC_GAME_SERVER_URL || "";
  }
  return process.env.NEXT_PUBLIC_GAME_SERVER_URL || "";
}

export function configureGameServer(url) {
  const cleanUrl = typeof url === "string" ? url.trim().replace(/\/+$/, "") : "";
  if (typeof window !== "undefined") {
    if (cleanUrl) window.localStorage.setItem(GAME_SERVER_URL_KEY, cleanUrl);
    else window.localStorage.removeItem(GAME_SERVER_URL_KEY);
  }

  gameSocket?.disconnect();
  gameSocket = io(cleanUrl || process.env.NEXT_PUBLIC_GAME_SERVER_URL || undefined, {
    autoConnect: false,
    transports: ["websocket"],
  });
  return gameSocket;
}

export function getGameSocket() {
  gameSocket ??= io(getConfiguredGameServerUrl() || undefined, { autoConnect: false, transports: ["websocket"] });
  return gameSocket;
}

function emitRoomAction(event, payload, resultKey = "room") {
  const socket = getGameSocket();
  return new Promise((resolve, reject) => {
    const onConnectError = (error) => {
      socket.off("connect", send);
      reject(error);
    };
    const send = () => {
      socket.off("connect_error", onConnectError);
      socket.timeout(5000).emit(event, payload, (timeoutError, response) => {
        if (timeoutError) reject(new Error("The game server did not respond in time."));
        else if (response?.error) reject(new Error(response.error));
        else if (response?.[resultKey]) resolve(response[resultKey]);
        else reject(new Error("The room did not return a response."));
      });
    };

    if (socket.connected) send();
    else {
      socket.once("connect", send);
      socket.once("connect_error", onConnectError);
      socket.connect();
    }
  });
}

export function getCurrentPlayerId() {
  const key = "tic-tac-toe-player-id";
  let playerId = sessionStorage.getItem(key);
  if (!playerId) {
    playerId = crypto.randomUUID();
    sessionStorage.setItem(key, playerId);
  }
  return playerId;
}

export function createRoom(name, avatarEmoji, avatarColor, playerId, settings) {
  return emitRoomAction("room:create", { name, avatarEmoji, avatarColor, playerId, ...settings });
}

export function getPublicRooms() {
  return emitRoomAction("rooms:list-public", {}, "rooms");
}

export function joinRoom(code, name, avatarEmoji, avatarColor, playerId, passcode = "") {
  return emitRoomAction("room:join", { code, name, avatarEmoji, avatarColor, playerId, passcode });
}

export function setRoomReady(code, playerId, ready) {
  return emitRoomAction("room:ready", { code, playerId, ready });
}

export function startRoom(code, playerId) {
  return emitRoomAction("room:start", { code, playerId });
}

export function makeOnlineMove(code, cellIndex, playerId) {
  return emitRoomAction("game:move", { code, cellIndex, playerId });
}

export function advanceOnlineRound(code, playerId) {
  return emitRoomAction("game:next", { code, playerId });
}

export function returnOnlineRoomToLobby(code, playerId) {
  return emitRoomAction("room:return-to-lobby", { code, playerId });
}