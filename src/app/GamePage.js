"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  Copy,
  Crown,
  DoorOpen,
  LoaderCircle,
  Medal,
  Plus,
  RotateCcw,
  UsersRound,
  Wifi,
  WifiOff,
} from "lucide-react";
import PlayerModal from "../components/PlayerModal";
import { Avatar, AvatarFallback } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { advanceOnlineRound, configureGameServer, createRoom, getConfiguredGameServerUrl, getCurrentPlayerId, getGameSocket, getPublicRooms, joinRoom, makeOnlineMove, returnOnlineRoomToLobby, setRoomReady, startRoom } from "../services/gameService";
import { getGameResult, getNextMark } from "../services/gameRules";
import { AVATAR_COLORS, DEFAULT_AVATAR_COLOR, DEFAULT_AVATAR_EMOJI } from "../lib/playerAvatar";

const emptyBoard = () => Array(9).fill(null);
const winningLines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

const previewBoard = ["X", "X", "X", "O", "O", null, null, null, null];


function makeLocalPlayer(id, name, avatarEmoji = DEFAULT_AVATAR_EMOJI, avatarColor = DEFAULT_AVATAR_COLOR) {
  return { id, name, avatarEmoji, avatarColor, wins: 0, losses: 0, connected: true };
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

function ProfileAvatar({ player, size = "size-11" }) {
  return (
    <Avatar className={size}>
      <AvatarFallback style={{ backgroundColor: player.avatarColor || DEFAULT_AVATAR_COLOR }} className="text-2xl text-white">
        {player.avatarEmoji || DEFAULT_AVATAR_EMOJI}
      </AvatarFallback>
    </Avatar>
  );
}

function PandaMark({ mark, className = "" }) {
  const isX = mark === "X";
  return (
    <Image
      src={isX ? "/images/panda_X.jpg" : "/images/panda_O.jpg"}
      alt={`Panda ${isX ? "X" : "O"}`}
      width={512}
      height={512}
      className={`object-contain ${className}`}
    />
  );
}

function InlineNotice({ children }) {
  return <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/20 bg-red-50 px-3 py-2 text-sm text-destructive">{children}</div>;
}

export default function GamePage() {
  const [mode, setMode] = useState("local");
  const [board, setBoard] = useState(emptyBoard);
  const [turn, setTurn] = useState("X");
  const [room, setRoom] = useState(null);
  const [playerId, setPlayerId] = useState(null);
  const [localPlayers, setLocalPlayers] = useState(() => [
    makeLocalPlayer("local-player-1", "Player 1"),
    makeLocalPlayer("local-player-2", "Player 2", "🐯", AVATAR_COLORS[0].value),
  ]);
  const [localActiveIds, setLocalActiveIds] = useState(["local-player-1", "local-player-2"]);
  const [localQueueIds, setLocalQueueIds] = useState([]);
  const [localRound, setLocalRound] = useState(1);
  const [localWinnerId, setLocalWinnerId] = useState(null);
  const [localRoundFinished, setLocalRoundFinished] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [hasStarted, setHasStarted] = useState(true);
  const [offlinePlayerCount, setOfflinePlayerCount] = useState(2);
  const [randomizeFirstTurn, setRandomizeFirstTurn] = useState(true);
  const [error, setError] = useState("");
  const [onlineServerHelp, setOnlineServerHelp] = useState(false);
  const [isCheckingOnline, setIsCheckingOnline] = useState(false);
  const [onlineServerError, setOnlineServerError] = useState("");
  const [gameServerUrl, setGameServerUrl] = useState(() => getConfiguredGameServerUrl());
  const [isSecurePage, setIsSecurePage] = useState(false);
  const [socketRevision, setSocketRevision] = useState(0);
  const [copied, setCopied] = useState(false);
  const [publicRooms, setPublicRooms] = useState([]);
  const [selectedRoomCode, setSelectedRoomCode] = useState("");
  const roomRef = useRef(null);
  const playerIdRef = useRef(null);

  const players = room?.players ?? localPlayers;
  const activePlayerIds = room?.activePlayerIds ?? localActiveIds;
  const queuePlayerIds = room?.queuePlayerIds ?? localQueueIds;
  const playerById = useMemo(() => new Map(players.map((player) => [player.id, player])), [players]);
  const activePlayers = activePlayerIds.map((id) => playerById.get(id)).filter(Boolean);
  const queuePlayers = queuePlayerIds.map((id) => playerById.get(id)).filter(Boolean);
  const rankedPlayers = useMemo(() => [...players].sort((first, second) => second.wins - first.wins || first.losses - second.losses || first.name.localeCompare(second.name)), [players]);
  const result = useMemo(() => getGameResult(board), [board]);
  const winnerId = room?.winnerId ?? localWinnerId;
  const roundFinished = room ? room.status === "match-finished" || room.status === "complete" : localRoundFinished;
  const isFinalMatchOfRound = Boolean(room && room.roundMatchesPlayed + 1 >= room.roundMatchesTotal);
  const willCompleteTournament = Boolean(room && room.status === "match-finished" && isFinalMatchOfRound && room.round >= room.maxRounds);
  const shouldReturnToLobby = Boolean(room && (room.status === "complete" || willCompleteTournament));
  const tournamentFinished = room?.status === "complete" || willCompleteTournament;
  const isDraw = roundFinished && !winnerId;
  const winner = winnerId ? playerById.get(winnerId) : undefined;
  const isActivePlayer = room && playerId ? activePlayerIds[turn === "X" ? 0 : 1] === playerId : false;
  const queuePosition = mode === "online" && playerId ? queuePlayerIds.indexOf(playerId) + 1 : 0;
  const bothPlayersConnected = activePlayers.length === 2 && activePlayers.every((player) => player.connected);
  const isMyTurn = mode === "local" || Boolean(isActivePlayer && bothPlayersConnected);
  const waitingForPlayers = mode === "online" && room?.status === "lobby";
  const isRoomHost = Boolean(room && playerId && room.hostId === playerId);
  const allRoomPlayersReady = Boolean(room && room.players.length >= 2 && room.players.every((player) => player.connected && player.ready));
  const advanceButtonDisabled = Boolean(room && (shouldReturnToLobby ? !isRoomHost : winnerId ? winnerId !== playerId : !isRoomHost));
  const advanceButtonText = !room
    ? localWinnerId && localQueueIds.length ? "Next match · next challenger" : "Play again"
    : shouldReturnToLobby
      ? isRoomHost ? "Back to lobby" : "Waiting for host to return to lobby"
      : winnerId
      ? winnerId !== playerId
        ? `Waiting for ${winner?.name ?? "the winner"} to continue`
        : "Play Again"
      : isRoomHost ? "Play Again" : "Waiting for host to continue";

  useEffect(() => { roomRef.current = room; }, [room]);
  useEffect(() => { playerIdRef.current = playerId; }, [playerId]);

  useEffect(() => {
    if (!roundFinished || !winnerId || typeof window === "undefined") return undefined;
    let cancelled = false;

    void import("canvas-confetti").then(({ default: fireConfetti }) => {
      if (cancelled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const fireCannon = (angle, origin) => {
        const sharedOptions = {
          colors: ["#e4572e", "#f4b942", "#2a9d8f", "#367bc7", "#8a5cf6", "#f16c9b"],
          decay: 0.94,
          disableForReducedMotion: true,
          gravity: 0.82,
          origin,
          shapes: ["square", "circle"],
          ticks: 320,
          zIndex: 60,
        };

        fireConfetti({ ...sharedOptions, angle: 90, particleCount: 14, spread: 94, startVelocity: 34 });
        fireConfetti({ ...sharedOptions, angle, particleCount: 42, spread: 48, startVelocity: 60 });
      };

      fireCannon(45, { x: 0.02, y: 0.97 });
      fireCannon(135, { x: 0.98, y: 0.97 });
    }).catch(() => {});

    return () => { cancelled = true; };
  }, [roundFinished, winnerId]);

  useEffect(() => {
    const socket = getGameSocket();
    const onRoomUpdate = (updatedRoom) => {
      roomRef.current = updatedRoom;
      setRoom(updatedRoom);
      setBoard(updatedRoom.board);
      setTurn(updatedRoom.turn);
    };
    const onConnect = () => {
      const currentRoom = roomRef.current;
      const currentPlayerId = playerIdRef.current;
      const currentPlayer = currentRoom?.players.find((player) => player.id === currentPlayerId);
      if (currentRoom && currentPlayerId && currentPlayer) {
        joinRoom(currentRoom.code, currentPlayer.name, currentPlayer.avatarEmoji, currentPlayer.avatarColor, currentPlayerId).catch((joinError) => {
          setError(joinError.message || "Could not reconnect to the room.");
        });
      }
    };

    socket.on("room:update", onRoomUpdate);
    socket.on("connect", onConnect);
    return () => {
      socket.off("room:update", onRoomUpdate);
      socket.off("connect", onConnect);
    };
  }, [socketRevision]);

  useEffect(() => {
    const savedRoomCode = sessionStorage.getItem("tic-tac-toe-room-code");
    const savedPlayerId = getCurrentPlayerId();
    if (savedRoomCode) {
      const savedName = sessionStorage.getItem("tic-tac-toe-player-name") || "Player";
      const savedAvatarEmoji = sessionStorage.getItem("tic-tac-toe-player-avatar-emoji") || DEFAULT_AVATAR_EMOJI;
      const savedAvatarColor = sessionStorage.getItem("tic-tac-toe-player-avatar-color") || DEFAULT_AVATAR_COLOR;
      const savedPasscode = sessionStorage.getItem("tic-tac-toe-room-passcode") || "";
      playerIdRef.current = savedPlayerId;
      setPlayerId(savedPlayerId);
      joinRoom(savedRoomCode, savedName, savedAvatarEmoji, savedAvatarColor, savedPlayerId, savedPasscode).then((restoredRoom) => {
        roomRef.current = restoredRoom;
        setRoom(restoredRoom);
        setBoard(restoredRoom.board);
        setTurn(restoredRoom.turn);
        setMode("online");
        setHasStarted(true);
        setDialog(null);
      }).catch(() => sessionStorage.removeItem("tic-tac-toe-room-code"));
    }
  }, []);

  useEffect(() => {
    if (mode !== "online" || room?.code) return;
    const socket = getGameSocket();
    const onPublicRooms = (updatedRooms) => setPublicRooms(updatedRooms);
    socket.on("public:rooms", onPublicRooms);
    getPublicRooms().then(setPublicRooms).catch(() => setPublicRooms([]));
    return () => socket.off("public:rooms", onPublicRooms);
  }, [mode, room?.code]);

  const statusText = winner
    ? `${winner.name} wins the match.`
    : isDraw
      ? "Draw game. The same players can play again."
      : queuePosition > 0
        ? `You are next in queue position ${queuePosition}.`
        : waitingForPlayers
          ? "Waiting for Player 2 to join the room."
          : mode === "online" && !room
            ? "Create a room or join with a code to start."
            : mode === "online" && activePlayers.some((player) => !player.connected)
              ? "Waiting for both players to connect."
              : mode === "online" && !isMyTurn
                ? "WAITING_OPPONENT"
                : mode === "online"
                  ? "YOUR_TURN"
                  : "TURN";

  function resetOfflineGame(randomizeTurn = randomizeFirstTurn) {
    setBoard(emptyBoard());
    setTurn(randomizeTurn && Math.random() < 0.5 ? "O" : "X");
    setLocalWinnerId(null);
    setLocalRoundFinished(false);
  }

  function startLocalGame() {
    getGameSocket().disconnect();
    sessionStorage.removeItem("tic-tac-toe-room-code");
    roomRef.current = null;
    playerIdRef.current = null;
    setRoom(null);
    setPlayerId(null);
    setSelectedRoomCode("");
    setMode("local");
    setHasStarted(false);
    setLocalRound(1);
    resetOfflineGame(false);
    setOfflinePlayerCount(Math.max(2, Math.min(4, localPlayers.length || 2)));
    setDialog("offline-setup");
    setError("");
  }

  function chooseOfflineSetup() {
    setMode("local");
    setOfflinePlayerCount(Math.max(2, Math.min(4, localPlayers.length || 2)));
    setDialog("offline-setup");
    setError("");
    setOnlineServerHelp(false);
  }

  function startOfflineGame({ playerCount, randomizeFirstTurn: shouldRandomize }) {
    getGameSocket().disconnect();
    sessionStorage.removeItem("tic-tac-toe-room-code");
    roomRef.current = null;
    playerIdRef.current = null;
    setRoom(null);
    setPlayerId(null);
    setSelectedRoomCode("");

    const avatarOptions = [["🐼", DEFAULT_AVATAR_COLOR], ["🐯", AVATAR_COLORS[0].value], ["🐸", AVATAR_COLORS[2].value], ["🦊", AVATAR_COLORS[3].value]];
    const nextPlayers = Array.from({ length: playerCount }, (_, index) => {
      const [avatarEmoji, avatarColor] = avatarOptions[index % avatarOptions.length];
      return makeLocalPlayer(crypto.randomUUID(), `Player ${index + 1}`, avatarEmoji, avatarColor);
    });
    setLocalPlayers(nextPlayers);
    setLocalActiveIds(nextPlayers.slice(0, 2).map((player) => player.id));
    setLocalQueueIds(nextPlayers.slice(2).map((player) => player.id));
    setLocalRound(1);
    setLocalWinnerId(null);
    setLocalRoundFinished(false);
    setBoard(emptyBoard());
    setTurn(shouldRandomize && Math.random() < 0.5 ? "O" : "X");
    setRandomizeFirstTurn(shouldRandomize);
    setMode("local");
    setHasStarted(true);
    setDialog(null);
    setError("");
  }

  function choosePlayMode(selectedMode) {
    if (selectedMode === "offline") {
      chooseOfflineSetup();
      return;
    }
    setMode("online");
    setDialog("online-lobby");
    setError("");
  }

  function backToStart() {
    setMode("local");
    setHasStarted(true);
    setDialog(null);
    setError("");
    setOnlineServerHelp(false);
  }

  function closePlayerDialog() {
    if (!hasStarted) {
      backToStart();
      return;
    }
    setDialog(null);
  }

  function switchToOnline() {
    if (onlineServerHelp) return;
    setError("");
    setOnlineServerError("");
    setGameServerUrl(getConfiguredGameServerUrl());
    setIsSecurePage(window.location.protocol === "https:");
    setDialog(null);
    setOnlineServerHelp(true);
  }

  async function connectToGameServer(url) {
    setIsCheckingOnline(true);
    setOnlineServerError("");
    try {
      if (typeof url === "string") {
        const cleanUrl = url.trim().replace(/\/+$/, "");
        if (cleanUrl) {
          let parsedUrl;
          try {
            parsedUrl = new URL(cleanUrl);
          } catch {
            throw new Error("Enter a valid backend URL, such as https://your-server.example.com.");
          }
          const currentHttpOrigin = typeof window !== "undefined"
            && window.location.protocol === "http:"
            && parsedUrl.protocol === "http:"
            && parsedUrl.origin === window.location.origin;
          if (parsedUrl.protocol !== "https:" && !currentHttpOrigin) {
            throw new Error("Use an HTTPS backend URL. HTTP is allowed only for the current site origin.");
          }
          if (parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
            throw new Error("Enter the backend base URL only, without a path such as /socket.io.");
          }
        }

        configureGameServer(cleanUrl);
        setSocketRevision((revision) => revision + 1);
        setGameServerUrl(cleanUrl || getConfiguredGameServerUrl());
      }

      setPublicRooms(await getPublicRooms());
      setOnlineServerHelp(false);
      setMode("online");
      if (!room) setDialog("online-lobby");
    } catch (connectionError) {
      setOnlineServerHelp(true);
      setOnlineServerError(connectionError.message || "Could not connect to that Socket.IO backend.");
      if (typeof url !== "string") setGameServerUrl(getConfiguredGameServerUrl());
    } finally {
      setIsCheckingOnline(false);
    }
  }

  function openJoinDialog(roomCode = "") {
    if (room) getGameSocket().disconnect();
    sessionStorage.removeItem("tic-tac-toe-room-code");
    roomRef.current = null;
    playerIdRef.current = null;
    setRoom(null);
    setPlayerId(null);
    setSelectedRoomCode(roomCode);
    setHasStarted(false);
    setDialog("online-lobby");
    setError("");
  }

  async function handleRoomReady() {
    if (!room || !playerId) return;
    try {
      const updatedRoom = await setRoomReady(room.code, playerId, !playerById.get(playerId)?.ready);
      roomRef.current = updatedRoom;
      setRoom(updatedRoom);
    } catch (readyError) {
      setError(readyError.message || "Could not update your ready status.");
    }
  }

  async function handleStartRoom() {
    if (!room || !playerId) return;
    try {
      const updatedRoom = await startRoom(room.code, playerId);
      roomRef.current = updatedRoom;
      setRoom(updatedRoom);
      setBoard(updatedRoom.board);
      setTurn(updatedRoom.turn);
    } catch (startError) {
      setError(startError.message || "The game could not start.");
    }
  }

  async function handleBackToLobby() {
    if (!room || !playerId || !isRoomHost) return;
    try {
      const updatedRoom = await returnOnlineRoomToLobby(room.code, playerId);
      roomRef.current = updatedRoom;
      setRoom(updatedRoom);
      setBoard(updatedRoom.board);
      setTurn(updatedRoom.turn);
    } catch (lobbyError) {
      setError(lobbyError.message || "Could not return everyone to the lobby.");
    }
  }

  async function handleMove(index) {
    if (board[index] || roundFinished || !isMyTurn || waitingForPlayers) return;
    if (mode === "online" && room && playerId) {
      try {
        const updatedRoom = await makeOnlineMove(room.code, index, playerId);
        roomRef.current = updatedRoom;
        setRoom(updatedRoom);
        setBoard(updatedRoom.board);
        setTurn(updatedRoom.turn);
      } catch (moveError) {
        setError(moveError.message || "That move could not be made.");
      }
      return;
    }

    const nextBoard = [...board];
    nextBoard[index] = turn;
    setBoard(nextBoard);
    const nextResult = getGameResult(nextBoard);
    if (nextResult.winner) {
      const winningPlayerId = localActiveIds[turn === "X" ? 0 : 1];
      const losingPlayerId = localActiveIds[turn === "X" ? 1 : 0];
      setLocalWinnerId(winningPlayerId);
      setLocalRoundFinished(true);
      setLocalPlayers((current) => current.map((player) => player.id === winningPlayerId
        ? { ...player, wins: player.wins + 1 }
        : player.id === losingPlayerId ? { ...player, losses: player.losses + 1 } : player));
    } else if (nextResult.isDraw) {
      setLocalRoundFinished(true);
    } else {
      setTurn(getNextMark(turn));
    }
  }

  async function advanceRound() {
    if (mode === "online" && room && playerId) {
      try {
        const updatedRoom = await advanceOnlineRound(room.code, playerId);
        roomRef.current = updatedRoom;
        setRoom(updatedRoom);
        setBoard(updatedRoom.board);
        setTurn(updatedRoom.turn);
      } catch (advanceError) {
        setError(advanceError.message || "The next match could not start.");
      }
      return;
    }

    if (localWinnerId) {
      const loserId = localActiveIds.find((id) => id !== localWinnerId);
      if (localQueueIds.length && loserId) {
        setLocalActiveIds([localWinnerId, localQueueIds[0]]);
        setLocalQueueIds((current) => [...current.slice(1), loserId]);
      } else {
        setLocalActiveIds([localWinnerId, ...localActiveIds.filter((id) => id !== localWinnerId)]);
      }
    }
    setLocalRound((current) => current + 1);
    resetOfflineGame();
  }

  async function copyRoomCode() {
    if (!room) return;
    await navigator.clipboard.writeText(room.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function submitPlayerAction({ action, name, avatarEmoji, avatarColor, roomCode, passcode, roomName, maxPlayers, maxRounds, visibility }) {
    if (dialog === "local-queue") {
      const queuedPlayer = makeLocalPlayer(crypto.randomUUID(), name || `Player ${players.length + 1}`);
      setLocalPlayers((current) => [...current, queuedPlayer]);
      setLocalQueueIds((current) => [...current, queuedPlayer.id]);
      setDialog(null);
      return;
    }

    const currentPlayerId = getCurrentPlayerId();
    const playerName = name || `Player ${players.length + 1}`;
    const joinedRoom = action === "create"
      ? await createRoom(playerName, avatarEmoji, avatarColor, currentPlayerId, { roomName, passcode, maxPlayers, maxRounds, visibility })
      : await joinRoom(roomCode, playerName, avatarEmoji, avatarColor, currentPlayerId, passcode);
    roomRef.current = joinedRoom;
    playerIdRef.current = currentPlayerId;
    sessionStorage.setItem("tic-tac-toe-room-code", joinedRoom.code);
    sessionStorage.setItem("tic-tac-toe-player-name", playerName);
    sessionStorage.setItem("tic-tac-toe-player-avatar-emoji", avatarEmoji);
    sessionStorage.setItem("tic-tac-toe-player-avatar-color", avatarColor);
    sessionStorage.setItem("tic-tac-toe-room-passcode", passcode || "");
    setRoom(joinedRoom);
    setPlayerId(currentPlayerId);
    setBoard(joinedRoom.board);
    setTurn(joinedRoom.turn);
    setMode("online");
    setHasStarted(true);
    setDialog(null);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 sm:px-6">
      <div className="flex flex-1 flex-col items-center gap-8 py-8 sm:py-10">
        <section className="flex w-full flex-col items-center gap-4 text-center">
          <h1 className="text-3xl font-black leading-tight text-primary sm:text-4xl">TIC TAC TOE</h1>
          {hasStarted && (
            <>
              <div className="flex rounded-lg bg-secondary p-1">
                <Button variant={mode === "local" && !onlineServerHelp ? "default" : "ghost"} size="sm" onClick={chooseOfflineSetup}>Pass &amp; play</Button>
                <Button variant={mode === "online" || onlineServerHelp ? "default" : "ghost"} size="sm" disabled={isCheckingOnline} onClick={switchToOnline}>
                  {isCheckingOnline ? <><LoaderCircle className="size-4 animate-spin" />Checking server</> : "Online room"}
                </Button>
              </div>
              {!onlineServerHelp && <div className="flex flex-wrap justify-center gap-3">
                {mode === "local" ? (
                  <>
                    <Button onClick={() => resetOfflineGame()}><RotateCcw className="size-4" />Reset round</Button>
                    <Button variant="outline" onClick={() => { setDialog("local-queue"); setError(""); }}><UsersRound className="size-4" />Add queue player</Button>
                  </>
                ) : room ? (
                  <>
                    <Button variant="outline" onClick={startLocalGame}><DoorOpen className="size-4" />Quit room</Button>
                    <Button onClick={() => openJoinDialog()}><ArrowUpRight className="size-4" />Join another room</Button>
                  </>
                ) : (
                  <>
                    <Button onClick={() => { setDialog("online-lobby"); setError(""); }}><UsersRound className="size-4" />Create a room</Button>
                    <Button variant="outline" onClick={() => { setSelectedRoomCode(""); setDialog("online-lobby"); setError(""); }}>Join with code</Button>
                  </>
                )}
              </div>}
            </>
          )}
          {error && <InlineNotice>{error}</InlineNotice>}
          {onlineServerHelp && <div role="alert" className="w-full max-w-2xl rounded-md border border-amber-300 bg-amber-50 p-4 text-left text-sm text-foreground">
            <p className="font-bold">Choose how to connect online</p>
            <p className="mt-1 text-muted-foreground">Enter the HTTPS base URL of a compatible Node.js Socket.IO backend. The online lobby opens only after the connection is verified. This game does not use API keys.</p>
            <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); void connectToGameServer(gameServerUrl); }}>
              <label className="block space-y-2 text-sm font-medium" htmlFor="game-server-url">Backend URL</label>
              <Input id="game-server-url" type="url" inputMode="url" autoComplete="url" placeholder="https://your-server.example.com" value={gameServerUrl} onChange={(event) => setGameServerUrl(event.target.value)} aria-describedby="game-server-url-help" />
              <p id="game-server-url-help" className="text-xs text-muted-foreground">Use the base URL only, without /socket.io. Cloud backends must use HTTPS; HTTP is allowed only for this same site origin. This field is editable, saved in this browser, and can be changed whenever your backend URL changes.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={isCheckingOnline || !gameServerUrl.trim()}>
                  {isCheckingOnline ? <><LoaderCircle className="size-4 animate-spin" />Checking connection</> : "Connect and continue"}
                </Button>
                {!isSecurePage && <Button type="button" variant="outline" disabled={isCheckingOnline} onClick={() => void connectToGameServer(window.location.origin)}>Connect to local server</Button>}
                <Button type="button" variant="ghost" disabled={isCheckingOnline} onClick={() => { setOnlineServerHelp(false); setOnlineServerError(""); setMode("local"); setDialog(null); }}>Continue offline</Button>
              </div>
            </form>
            {onlineServerError && <p role="status" className="mt-2 text-sm font-semibold text-destructive">{onlineServerError}</p>}
            <p className="mt-4 text-muted-foreground">To run a local server:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Clone the repository: <code className="rounded bg-white px-1">git clone https://github.com/violachandra2806/tic-tac-toe.git</code></li>
              <li>Open the project folder: <code className="rounded bg-white px-1">cd tic-tac-toe</code></li>
              <li>Install packages: <code className="rounded bg-white px-1">npm install</code></li>
              <li>Start the app and socket server: <code className="rounded bg-white px-1">npm run dev</code></li>
              <li>Open <code className="rounded bg-white px-1">http://localhost:7000</code>, choose Online room, then select Connect to local server.</li>
            </ol>
            <p className="mt-2 text-muted-foreground">Keep the terminal running. No API key is used. You may instead deploy the Node.js service and set <code className="rounded bg-white px-1">NEXT_PUBLIC_GAME_SERVER_URL</code> in Vercel. Keep one server instance because room data is stored in memory.</p>
          </div>}
        </section>

        {hasStarted && !onlineServerHelp ? (
        <section className="grid w-full max-w-6xl grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)_minmax(0,1fr)]">
          {room?.status === "lobby" ? (
            <Card className="w-full lg:col-start-2">
              <CardContent className="flex flex-col items-center gap-5 p-5 text-center sm:p-7">
                <div className="flex flex-col items-center gap-2">
                  <Badge variant={room.visibility === "public" ? "success" : "muted"}>{room.visibility === "public" ? "PUBLIC ROOM" : "PRIVATE ROOM"}</Badge>
                  <CardTitle className="text-2xl font-black">{room.roomName}</CardTitle>
                  <CardDescription>{room.players.length}/{room.maxPlayers} players · {room.maxRounds} tournament {room.maxRounds === 1 ? "round" : "rounds"}</CardDescription>
                  <button type="button" onClick={() => void copyRoomCode()} aria-label={`Copy room code ${room.code}`} className="group inline-flex items-center gap-2 py-1 text-sm transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                    <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Room code</span>
                    <span className="rounded border border-border bg-secondary px-2.5 py-1 font-mono text-lg font-black tracking-[0.16em] text-foreground">{room.code}</span>
                    <Copy className={`size-4 ${copied ? "text-emerald-700" : "text-muted-foreground group-hover:text-primary"}`} aria-hidden="true" />
                  </button>
                  {room.hasPasscode && <p className="text-xs text-muted-foreground">Passcode protection is enabled.</p>}
                </div>

                <div className="w-full max-w-md divide-y divide-border border-y border-border">
                  {room.players.map((player) => (
                    <div key={player.id} className="flex items-center gap-3 py-3 text-left">
                      <ProfileAvatar player={player} size="size-10" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{player.name}{player.id === room.hostId ? " · Host" : ""}</p>
                        <p className="text-xs text-muted-foreground">{!player.connected ? "Disconnected" : player.ready ? "Ready" : "Not ready"}</p>
                      </div>
                      <span className={`size-2.5 rounded-full ${player.connected && player.ready ? "bg-primary" : "bg-muted-foreground/40"}`} aria-hidden="true" />
                    </div>
                  ))}
                </div>

                <div className="flex w-full max-w-md flex-col gap-3">
                  <Button variant={playerById.get(playerId)?.ready ? "secondary" : "outline"} onClick={() => void handleRoomReady()} disabled={!playerById.get(playerId)?.connected}>
                    {playerById.get(playerId)?.ready ? "Ready · click to change" : "I’m ready"}
                  </Button>
                  {isRoomHost ? (
                    <Button onClick={() => void handleStartRoom()} disabled={!allRoomPlayersReady}>
                      {allRoomPlayersReady ? "Start tournament" : "Waiting for everyone to be ready"}
                    </Button>
                  ) : <p className="text-xs text-muted-foreground">The host can start once everyone is ready.</p>}
                  {error && <InlineNotice>{error}</InlineNotice>}
                </div>
              </CardContent>
            </Card>
          ) : (
          <>
          <Card className="w-full lg:col-start-2">
            <CardContent className="flex flex-col items-center gap-5 p-5 text-center sm:p-7">
              <div className="flex flex-col items-center gap-2">
                {room && <Badge variant={room.visibility === "public" ? "success" : "muted"}>{room.visibility === "public" ? "PUBLIC ROOM" : "PRIVATE ROOM"}</Badge>}
                <CardTitle className="text-2xl font-black uppercase tracking-wide">Round {room ? room.round : localRound}</CardTitle>
                <CardDescription>{room ? `Match ${Math.min(room.roundMatchesPlayed + 1, room.roundMatchesTotal)} of ${room.roundMatchesTotal} · Winner stays on` : "Winner stays on. The next player steps up."}</CardDescription>
                {room && <button type="button" onClick={() => void copyRoomCode()} aria-label={`Copy room code ${room.code}`} className="group inline-flex items-center gap-2 py-1 text-sm transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                  <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Room code</span>
                  <span className="rounded border border-border bg-secondary px-2.5 py-1 font-mono text-lg font-black tracking-[0.16em] text-foreground">{room.code}</span>
                  <Copy className={`size-4 ${copied ? "text-emerald-700" : "text-muted-foreground group-hover:text-primary"}`} aria-hidden="true" />
                </button>}
              </div>

              {roundFinished && winner ? (
                <div className="winner-banner-arrive flex w-full max-w-[470px] items-center justify-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-left shadow-sm" aria-live="polite">
                  <Crown className="size-6 shrink-0 fill-amber-400 text-amber-600" aria-hidden="true" />
                  <ProfileAvatar player={winner} size="size-12 ring-2 ring-amber-200" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black uppercase text-amber-700">{tournamentFinished ? "Tournament champion" : "Round winner"}</p>
                    <p className="winner-name-breathe truncate text-xl font-black text-foreground sm:text-2xl">{winner.name}</p>
                    <p className="text-xs text-amber-800">Victory! {tournamentFinished ? "Top of the leaderboard." : "Ready for the next match."}</p>
                  </div>
                </div>
              ) : (
                <p className={`flex min-h-7 items-center justify-center gap-2 text-center text-sm font-bold ${statusText === "YOUR_TURN" || statusText === "TURN" ? "rounded-full bg-emerald-50 px-3 text-emerald-800 ring-1 ring-emerald-200" : statusText === "WAITING_OPPONENT" ? "rounded-full bg-red-50 px-3 text-red-700 ring-1 ring-red-200" : "text-muted-foreground"}`} aria-live="polite">
                  {room && activePlayers.some((player) => !player.connected) && <WifiOff className="size-4" />}
                  {statusText === "YOUR_TURN" ? "Your Turn" : statusText === "WAITING_OPPONENT" ? "Waiting for Opponent" : statusText === "TURN" ? <><PandaMark mark={turn} className="size-9" /><span>TO PLAY</span></> : statusText}
                </p>
              )}

              <div className="grid aspect-square w-full max-w-[470px] grid-cols-3 grid-rows-3 overflow-hidden border border-input bg-card/80" role="grid" aria-label="Tic-Tac-Toe board">
                {board.map((cell, index) => {
                  const isWinningCell = Boolean(result.winner && winningLines.some((line) => line.includes(index) && line.every((cellIndex) => board[cellIndex] === result.winner)));
                  const borders = `${index % 3 !== 2 ? "border-r" : ""} ${index < 6 ? "border-b" : ""}`;
                  return (
                    <button
                      key={index}
                      type="button"
                      className={`grid min-h-0 min-w-0 place-items-center bg-[#f3f8f2] transition-colors hover:bg-primary/5 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default ${borders} ${isWinningCell ? "bg-amber-100/70" : ""}`}
                      role="gridcell"
                      aria-label={`Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}${cell ? `, Panda ${cell}` : ", empty"}`}
                      disabled={Boolean(cell) || roundFinished || waitingForPlayers || !isMyTurn}
                      onClick={() => void handleMove(index)}
                    >
                      {cell && <PandaMark mark={cell} className="mark-in size-full" />}
                    </button>
                  );
                })}
              </div>

              {roundFinished ? (
                <div className="flex w-full max-w-[470px] flex-col gap-3">
                  {shouldReturnToLobby && <p className="text-sm font-bold text-primary">Tournament complete</p>}
                  <Button className="w-full" disabled={advanceButtonDisabled} onClick={() => void (shouldReturnToLobby ? handleBackToLobby() : advanceRound())}>
                  {advanceButtonDisabled && <LoaderCircle className="size-4 animate-spin" />}
                  {advanceButtonText}
                  </Button>
                </div>
              ) : <p className="text-xs text-muted-foreground">{room ? <><Wifi className="mr-1 inline size-3" />Moves update live for everyone in this room.</> : "Pass the screen after every turn."}</p>}
            </CardContent>
          </Card>

          {room?.status !== "lobby" && <aside className="w-full lg:col-start-1 lg:row-start-1">
            <Card className="w-full">
              <CardHeader className="p-3 pb-2">
                <CardTitle className="text-sm">{tournamentFinished ? "Final leaderboard" : roundFinished ? "Round leaderboard" : "Leaderboard"}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-1 p-3 pt-0">
                {rankedPlayers.map((player, index) => {
                  const rank = index + 1;
                  const queueRank = queuePlayerIds.indexOf(player.id) + 1;
                  const rankTone = rank === 1 ? "text-amber-600" : rank === 2 ? "text-slate-500" : rank === 3 ? "text-orange-800" : "text-muted-foreground";
                  return (
                    <div key={player.id} className={`flex min-w-0 items-center gap-2 rounded-md px-2 py-2 ${rank === 1 ? "bg-amber-50 ring-1 ring-amber-200" : rank === 2 ? "bg-slate-100" : rank === 3 ? "bg-orange-50" : ""}`}>
                      <span className={`flex w-8 shrink-0 flex-col items-center justify-center ${rankTone}`} aria-label={`Rank ${rank}`}>
                        {rank === 1 ? <Crown className="size-4 fill-amber-400" /> : rank <= 3 ? <Medal className={`size-4 ${rank === 2 ? "fill-slate-200" : "fill-orange-200"}`} /> : null}
                        <span className="text-[10px] font-black">#{rank}</span>
                      </span>
                      <ProfileAvatar player={player} size="size-9" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{player.name}</p>
                        <p className="text-[10px] text-muted-foreground"><span className="font-semibold text-primary">{player.wins}W</span><span className="px-1">·</span><span className="font-semibold text-destructive">{player.losses}L</span></p>
                      </div>
                      {queueRank > 0 && <span className="shrink-0 text-[9px] font-bold uppercase text-muted-foreground">Queue {queueRank}</span>}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </aside>}

          <aside className={`flex w-full flex-col gap-3 lg:col-start-3 ${mode === "online" && !room || queuePlayers.length ? "" : "hidden lg:flex"}`}>
            {mode === "online" && !room && (
              <Card className="w-full">
                <CardHeader className="p-3 pb-2">
                  <CardTitle className="text-sm">Public rooms</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2 p-3 pt-0">
                  {publicRooms.length ? publicRooms.map((publicRoom) => (
                    <div key={publicRoom.code} className="flex items-center gap-2 border-t border-border py-2 first:border-0">
                      <Avatar className="size-8"><AvatarFallback>{initials(publicRoom.hostName)}</AvatarFallback></Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{publicRoom.hostName}&apos;s room</p>
                        <p className="text-[11px] text-muted-foreground">{publicRoom.playerCount} players · {publicRoom.queueCount} queued</p>
                      </div>
                      <Button size="sm" onClick={() => openJoinDialog(publicRoom.code)}>{publicRoom.playerCount < 2 ? "Join" : "Queue"}</Button>
                    </div>
                  )) : <p className="text-xs text-muted-foreground">No public rooms yet.</p>}
                </CardContent>
              </Card>
            )}

            {queuePlayers.length > 0 && (
              <Card className="w-full">
                <CardHeader className="p-3 pb-2">
                  <CardTitle className="text-sm">Up next</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1 p-3 pt-0">
                  {queuePlayers.map((player, index) => (
                    <div key={player.id} className="flex items-center gap-2 border-t border-border py-2 first:border-0">
                      <span className="w-4 text-xs text-muted-foreground">{index + 1}</span>
                      <ProfileAvatar player={player} size="size-8" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{player.name}</p>
                        <p className="text-[11px] text-muted-foreground">{player.wins}W / {player.losses}L</p>
                      </div>
                      {!player.connected && room && <Badge variant="muted">Offline</Badge>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </aside>
          </>
          )}
        </section>
        ) : !hasStarted ? (
          <section className="flex w-full max-w-6xl justify-center">
            <Card className="w-full max-w-md">
              <CardContent className="flex flex-col items-center gap-4 p-5 text-center sm:p-7">
                <CardTitle className="text-lg font-black uppercase tracking-wide">Winning board preview</CardTitle>
                <div className="grid aspect-square w-full max-w-[330px] grid-cols-3 grid-rows-3 overflow-hidden border border-input" role="img" aria-label="Tic-Tac-Toe preview showing a winning line">
                  {previewBoard.map((cell, index) => {
                    const borders = `${index % 3 !== 2 ? "border-r" : ""} ${index < 6 ? "border-b" : ""}`;
                    return (
                      <div key={index} className={`grid min-h-0 min-w-0 place-items-center bg-[#f3f8f2] ${borders}`}>
                        {cell && <PandaMark mark={cell} className="size-full" />}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </section>
        ) : null}
      </div>

      <footer className="flex min-h-14 flex-col items-center justify-center gap-1 border-t border-border text-center text-xs text-muted-foreground">
        <span>Made by <a href="https://github.com/violachandra2806" target="_blank" rel="noreferrer" className="font-semibold text-primary underline-offset-4 hover:underline">@violachandra2806</a>. @2026</span>
      </footer>

      {copied && <div role="status" className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-md bg-foreground px-4 py-2 text-sm text-background shadow-lg">Room code copied</div>}
      <PlayerModal
        open={dialog !== null}
        mode={dialog}
        initialRoomCode={selectedRoomCode}
        playerCount={offlinePlayerCount}
        randomizeFirstTurn={randomizeFirstTurn}
        publicRooms={publicRooms}
        onClose={closePlayerDialog}
        onSubmit={submitPlayerAction}
        onChooseMode={choosePlayMode}
        onOfflineStart={startOfflineGame}
        onPlayerCountChange={setOfflinePlayerCount}
        onRandomizeFirstTurnChange={setRandomizeFirstTurn}
        onBackToStart={backToStart}
      />
    </main>
  );
}
