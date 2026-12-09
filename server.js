import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { normalizeAvatarColor, normalizeAvatarEmoji } from "./src/lib/playerAvatar.js";

const dev = !process.argv.includes("--production");
const hostname = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT) || 7000;
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const rooms = new Map();

function cleanName(value) {
  return typeof value === "string" ? value.trim().slice(0, 18) || "Player" : "Player";
}

function roomSnapshot(room) {
  return {
    code: room.code,
    roomName: room.roomName,
    visibility: room.visibility,
    hostId: room.hostId,
    hasPasscode: Boolean(room.passcode),
    maxPlayers: room.maxPlayers,
    maxRounds: room.maxRounds,
    board: room.board,
    status: room.status,
    turn: room.turn,
    winnerId: room.winnerId,
    round: room.round,
    roundMatchesPlayed: room.roundMatchesPlayed,
    roundMatchesTotal: room.players.size - 1,
    tournamentWinnerId: room.tournamentWinnerId,
    players: [...room.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      avatarEmoji: player.avatarEmoji,
      avatarColor: player.avatarColor,
      wins: player.wins,
      losses: player.losses,
      connected: player.connected,
      ready: player.ready,
    })),
    activePlayerIds: [...room.activePlayerIds],
    queuePlayerIds: [...room.queuePlayerIds],
  };
}

function publicRoomsSnapshot() {
  return [...rooms.values()]
    .filter((room) => room.status === "lobby" && room.visibility === "public")
    .map((room) => ({
      code: room.code,
      roomName: room.roomName,
      hostName: room.players.get(room.hostId)?.name || "Player",
      opponentName: [...room.players.values()].find((player) => player.id !== room.hostId)?.name || "Waiting for players",
      playerCount: room.players.size,
      queueCount: room.queuePlayerIds.length,
      maxPlayers: room.maxPlayers,
      hasPasscode: Boolean(room.passcode),
      status: room.status,
    }));
}

function sendRoom(io, room, callback) {
  if (typeof callback === "function") callback({ room: roomSnapshot(room) });
  io.to(room.code).emit("room:update", roomSnapshot(room));
  io.emit("public:rooms", publicRoomsSnapshot());
}

function sendError(callback, message) {
  if (typeof callback === "function") callback({ error: message });
}

function createPlayer(input, socket) {
  return {
    id: input.playerId,
    name: cleanName(input.name),
    avatarEmoji: normalizeAvatarEmoji(input.avatarEmoji),
    avatarColor: normalizeAvatarColor(input.avatarColor),
    wins: 0,
    losses: 0,
    ready: false,
    connected: true,
    socketId: socket.id,
  };
}

function findRoom(code) {
  return rooms.get(typeof code === "string" ? code.trim().toUpperCase() : "");
}

function isValidIdentity(input) {
  return input && typeof input.playerId === "string" && input.playerId.length > 0 && input.playerId.length <= 100;
}

function boardWinner(board) {
  const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  for (const [first, second, third] of lines) {
    if (board[first] && board[first] === board[second] && board[first] === board[third]) return board[first];
  }
  return null;
}

function finishRound(room) {
  const mark = boardWinner(room.board);
  if (mark) {
    const winnerId = room.activePlayerIds[mark === "X" ? 0 : 1];
    const loserId = room.activePlayerIds[mark === "X" ? 1 : 0];
    room.players.get(winnerId).wins += 1;
    room.players.get(loserId).losses += 1;
    room.winnerId = winnerId;
  } else if (room.board.every(Boolean)) {
    room.winnerId = null;
  } else {
    return false;
  }
  room.status = "match-finished";
  return true;
}

function advanceRound(room) {
  const [firstPlayerId, secondPlayerId] = room.activePlayerIds;
  const championId = room.winnerId || firstPlayerId;
  const loserId = room.winnerId ? room.activePlayerIds.find((id) => id !== championId) : secondPlayerId;
  if (loserId) room.queuePlayerIds.push(loserId);
  room.roundMatchesPlayed += 1;

  if (room.roundMatchesPlayed >= room.players.size - 1) {
    if (room.round >= room.maxRounds) {
      room.tournamentWinnerId = room.winnerId;
      room.status = "complete";
      return;
    }
    room.round += 1;
    room.roundMatchesPlayed = 0;
  }

  const challengerId = room.queuePlayerIds.shift();
  if (!challengerId) {
    room.tournamentWinnerId = championId;
    room.status = "complete";
    return;
  }

  room.activePlayerIds = [championId, challengerId];
  room.board = Array(9).fill(null);
  room.turn = "X";
  room.winnerId = null;
  room.status = "playing";
}

app.prepare().then(() => {
  const server = createServer((request, response) => handle(request, response));
  const io = new Server(server, { transports: ["websocket"] });

  io.on("connection", (socket) => {
    socket.on("room:create", (input, callback) => {
      if (!isValidIdentity(input)) return sendError(callback, "A player identity is required.");
      let code;
      do {
        code = Math.random().toString(36).slice(2, 8).toUpperCase();
      } while (code.length !== 6 || rooms.has(code));

      const player = createPlayer(input, socket);
      const maxPlayers = Number.isInteger(Number(input.maxPlayers))
        ? Math.min(8, Math.max(2, Number(input.maxPlayers)))
        : 8;
      const maxRounds = Number.isInteger(Number(input.maxRounds))
        ? Math.min(50, Math.max(1, Number(input.maxRounds)))
        : 1;
      const room = {
        code,
        roomName: typeof input.roomName === "string" ? input.roomName.trim().slice(0, 32) || `${player.name}'s room` : `${player.name}'s room`,
        hostId: player.id,
        passcode: typeof input.passcode === "string" ? input.passcode.trim().slice(0, 32) : "",
        maxPlayers,
        maxRounds,
        visibility: input.visibility === "private" ? "private" : "public",
        players: new Map([[player.id, player]]),
        activePlayerIds: [],
        queuePlayerIds: [],
        board: Array(9).fill(null),
        turn: "X",
        status: "lobby",
        winnerId: null,
        tournamentWinnerId: null,
        round: 1,
        roundMatchesPlayed: 0,
      };
      rooms.set(code, room);
      socket.join(code);
      sendRoom(io, room, callback);
    });

    socket.on("rooms:list-public", (input, callback) => {
      if (typeof callback === "function") callback({ rooms: publicRoomsSnapshot() });
    });

    socket.on("room:join", (input, callback) => {
      if (!isValidIdentity(input)) return sendError(callback, "A player identity is required.");
      const room = findRoom(input.code);
      if (!room) return sendError(callback, "That room code was not found.");

      let player = room.players.get(input.playerId);
      if (room.status !== "lobby" && !player) return sendError(callback, "This room has already started.");
      if (!player && room.passcode && input.passcode !== room.passcode) return sendError(callback, "That room passcode is incorrect.");
      if (!player && room.players.size >= room.maxPlayers) return sendError(callback, "This room is full.");
      if (player) {
        player.name = cleanName(input.name);
        player.avatarEmoji = normalizeAvatarEmoji(input.avatarEmoji);
        player.avatarColor = normalizeAvatarColor(input.avatarColor);
        player.connected = true;
        player.socketId = socket.id;
      } else {
        player = createPlayer(input, socket);
        room.players.set(player.id, player);
      }
      socket.join(room.code);
      sendRoom(io, room, callback);
    });

    socket.on("room:ready", (input, callback) => {
      const room = findRoom(input?.code);
      if (!room) return sendError(callback, "That room was not found.");
      if (room.status !== "lobby") return sendError(callback, "This room has already started.");
      const player = room.players.get(input.playerId);
      if (!player || !player.connected) return sendError(callback, "You are not connected to this room.");
      player.ready = Boolean(input.ready);
      sendRoom(io, room, callback);
    });

    socket.on("room:start", (input, callback) => {
      const room = findRoom(input?.code);
      if (!room) return sendError(callback, "That room was not found.");
      if (input.playerId !== room.hostId) return sendError(callback, "Only the room host can start the game.");
      if (room.status !== "lobby") return sendError(callback, "This room has already started.");
      if (room.players.size < 2) return sendError(callback, "At least two players are needed to start.");
      const participants = [...room.players.values()];
      if (participants.some((player) => !player.connected || !player.ready)) {
        return sendError(callback, "Every connected player must be ready before starting.");
      }

      room.activePlayerIds = participants.slice(0, 2).map((player) => player.id);
      room.queuePlayerIds = participants.slice(2).map((player) => player.id);
      room.board = Array(9).fill(null);
      room.turn = "X";
      room.winnerId = null;
      room.tournamentWinnerId = null;
      room.round = 1;
      room.roundMatchesPlayed = 0;
      room.status = "playing";
      sendRoom(io, room, callback);
    });

    socket.on("game:move", (input, callback) => {
      const room = findRoom(input?.code);
      if (!room) return sendError(callback, "That room is no longer available.");
      if (room.status !== "playing") return sendError(callback, "This match is not accepting moves.");
      if (room.activePlayerIds.length !== 2 || !room.activePlayerIds.every((id) => room.players.get(id)?.connected)) {
        return sendError(callback, "Waiting for both players to connect.");
      }
      const mark = room.activePlayerIds[room.turn === "X" ? 0 : 1];
      if (mark !== input.playerId) return sendError(callback, "It is not your turn.");
      if (!Number.isInteger(input.cellIndex) || input.cellIndex < 0 || input.cellIndex > 8 || room.board[input.cellIndex]) {
        return sendError(callback, "That board position is not available.");
      }

      room.board[input.cellIndex] = room.turn;
      const finished = finishRound(room);
      if (!finished) room.turn = room.turn === "X" ? "O" : "X";
      sendRoom(io, room, callback);
    });

    socket.on("game:next", (input, callback) => {
      const room = findRoom(input?.code);
      if (!room) return sendError(callback, "That room is no longer available.");
      if (room.status !== "match-finished") return sendError(callback, "This match has not finished yet.");
      if (room.winnerId && !room.activePlayerIds.includes(input.playerId)) return sendError(callback, "Only a current player can advance the match.");
      if (room.winnerId && room.winnerId !== input.playerId) return sendError(callback, "The winner advances the next match.");
      if (!room.winnerId && input.playerId !== room.hostId) return sendError(callback, "Only the host can advance a drawn match.");
      advanceRound(room);
      sendRoom(io, room, callback);
    });

    socket.on("room:return-to-lobby", (input, callback) => {
      const room = findRoom(input?.code);
      if (!room) return sendError(callback, "That room was not found.");
      if (input.playerId !== room.hostId) return sendError(callback, "Only the room host can return everyone to the lobby.");

      const finalMatch = room.status === "match-finished"
        && room.roundMatchesPlayed + 1 >= room.players.size - 1
        && room.round >= room.maxRounds;
      if (room.status !== "complete" && !finalMatch) {
        return sendError(callback, "The tournament must be complete before returning to the lobby.");
      }
      if (finalMatch) advanceRound(room);

      for (const player of room.players.values()) player.ready = false;
      room.activePlayerIds = [];
      room.queuePlayerIds = [];
      room.board = Array(9).fill(null);
      room.turn = "X";
      room.winnerId = null;
      room.tournamentWinnerId = null;
      room.round = 1;
      room.roundMatchesPlayed = 0;
      room.status = "lobby";
      sendRoom(io, room, callback);
    });

    socket.on("disconnect", () => {
      for (const room of rooms.values()) {
        for (const player of room.players.values()) {
          if (player.socketId === socket.id) {
            player.connected = false;
            player.ready = false;
            player.socketId = null;
            sendRoom(io, room);
          }
        }
      }
      io.emit("public:rooms", publicRoomsSnapshot());
    });
  });

  server.listen(port, hostname, () => {
    console.log(`> Ready on http://localhost:${port}`);
  });
}).catch((error) => {
  console.error(error);
  process.exit(1);
});