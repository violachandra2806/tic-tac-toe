import { io } from "socket.io-client";

let gameSocket;

export function getGameSocket() {
  gameSocket ??= io({ autoConnect: false, transports: ["websocket"] });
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
      socket.emit(event, payload, (response) => {
        if (response?.error) reject(new Error(response.error));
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