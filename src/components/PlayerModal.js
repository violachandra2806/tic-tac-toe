"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { AVATAR_COLORS, AVATAR_EMOJIS, DEFAULT_AVATAR_COLOR, DEFAULT_AVATAR_EMOJI } from "../lib/playerAvatar";

export default function PlayerModal({
  open,
  mode,
  initialRoomCode = "",
  playerCount = 2,
  randomizeFirstTurn = true,
  publicRooms = [],
  onClose,
  onSubmit,
  onChooseMode,
  onOfflineStart,
  onPlayerCountChange,
  onRandomizeFirstTurnChange,
  onBackToStart,
  onSwitchToJoin,
  onSwitchToCreate,
}) {
  const [name, setName] = useState("");
  const [avatarEmoji, setAvatarEmoji] = useState(DEFAULT_AVATAR_EMOJI);
  const [avatarColor, setAvatarColor] = useState(DEFAULT_AVATAR_COLOR);
  const [roomCode, setRoomCode] = useState("");
  const [roomPasscode, setRoomPasscode] = useState("");
  const [publicPasscodes, setPublicPasscodes] = useState({});
  const [roomTab, setRoomTab] = useState("join");
  const [roomName, setRoomName] = useState("Tic Tac Toe Room");
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [maxRounds, setMaxRounds] = useState(1);
  const [visibility, setVisibility] = useState("public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName("");
    setAvatarEmoji(DEFAULT_AVATAR_EMOJI);
    setAvatarColor(DEFAULT_AVATAR_COLOR);
    setRoomCode(initialRoomCode);
    setRoomPasscode("");
    setPublicPasscodes({});
    setRoomTab("join");
    setRoomName("Tic Tac Toe Room");
    setMaxPlayers(8);
    setMaxRounds(1);
    setVisibility("public");
    setError("");
  }, [open, mode, initialRoomCode]);

  async function submit(event) {
    event.preventDefault();
    if (mode === "offline-setup") {
      onOfflineStart({ playerCount, randomizeFirstTurn });
      return;
    }
    if (mode === "start") return;
    if (mode === "online-lobby") {
      await submitRoomAction(roomTab === "create" ? "create" : "join");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit({ name: name.trim(), avatarEmoji, avatarColor, roomCode: roomCode.trim(), visibility });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not complete that action.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRoomAction(action, code = roomCode, passcode = roomPasscode) {
    setBusy(true);
    setError("");
    try {
      await onSubmit({
        action,
        name: name.trim(),
        avatarEmoji,
        avatarColor,
        roomCode: code.trim(),
        passcode: passcode.trim(),
        roomName: roomName.trim(),
        maxPlayers,
        maxRounds,
        visibility,
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not complete that action.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "start"
    ? "Choose how to play"
    : mode === "offline-setup"
      ? "Set up offline game"
      : mode === "online-lobby"
        ? "Online room"
        : mode === "create"
        ? "Create a tournament room"
        : mode === "join" ? "Join a tournament room" : "Add a queue player";
  const action = mode === "offline-setup"
    ? "Start offline game"
    : mode === "create" ? "Create room" : mode === "join" ? "Join room" : "Add player";

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent className={mode === "online-lobby" ? "max-h-[90vh] max-w-5xl overflow-y-auto" : ""}>
        <form className="space-y-5" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {mode === "start" ? "Choose a game mode to begin." : mode === "offline-setup" ? "Choose the player count and who starts." : mode === "online-lobby" ? "Set your profile, then join a room or create one." : mode === "local-queue" ? "Enter a name to add a player to the queue." : "Choose a name and avatar for the game."}
            </DialogDescription>
          </DialogHeader>

          {mode === "start" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Button type="button" variant="outline" className="h-24 flex-col whitespace-normal" onClick={() => onChooseMode("offline")}>
                <span className="text-base">Offline game</span>
                <span className="text-xs font-normal text-muted-foreground">Pass &amp; play</span>
              </Button>
              <Button type="button" variant="outline" className="h-24 flex-col whitespace-normal" onClick={() => onChooseMode("online")}>
                <span className="text-base">Online room</span>
                <span className="text-xs font-normal text-muted-foreground">Create or join</span>
              </Button>
            </div>
          ) : mode === "offline-setup" ? (
            <div className="space-y-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Number of players</legend>
                <div className="grid grid-cols-3 gap-2">
                  {[2, 3, 4].map((count) => (
                    <Button
                      key={count}
                      type="button"
                      variant={playerCount === count ? "default" : "outline"}
                      aria-pressed={playerCount === count}
                      onClick={() => onPlayerCountChange(count)}
                    >
                      {count}
                    </Button>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="size-4 accent-primary" checked={randomizeFirstTurn} onChange={(event) => onRandomizeFirstTurnChange(event.target.checked)} />
                Randomize starting player
              </label>
            </div>
          ) : mode === "online-lobby" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-base">Your profile</CardTitle>
                  <CardDescription>Players will see this in the room.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 p-4 pt-2">
                  <label className="block space-y-1.5 pb-2 text-sm font-medium" htmlFor="player-name">
                    Player name
                    <Input id="player-name" autoFocus maxLength={18} value={name} onChange={(event) => setName(event.target.value)} />
                  </label>
                  <div className="flex items-center gap-3 rounded-md bg-muted p-3">
                    <span className="grid size-12 shrink-0 place-items-center rounded-full text-2xl text-white" style={{ backgroundColor: avatarColor }} aria-hidden="true">{avatarEmoji}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{name.trim() || "Player name"}</p>
                      <p className="text-xs text-muted-foreground">Profile preview</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-sm font-medium">Emoji</span>
                    <div className="grid grid-cols-5 gap-2" role="group" aria-label="Profile emoji">
                      {AVATAR_EMOJIS.map((emoji) => (
                        <Button key={emoji} type="button" variant={avatarEmoji === emoji ? "secondary" : "outline"} size="icon" className="text-xl" aria-label={`Choose ${emoji} avatar`} aria-pressed={avatarEmoji === emoji} onClick={() => setAvatarEmoji(emoji)}>{emoji}</Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-sm font-medium">Background color</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {AVATAR_COLORS.map((color) => (
                        <button key={color.value} type="button" className={`size-8 rounded-full border-2 ${avatarColor === color.value ? "border-foreground ring-2 ring-ring ring-offset-2" : "border-transparent"}`} style={{ backgroundColor: color.value }} aria-label={`${color.name} background`} aria-pressed={avatarColor === color.value} onClick={() => setAvatarColor(color.value)} />
                      ))}
                      <label className="flex items-center gap-2 text-xs text-muted-foreground" htmlFor="avatar-color">
                        Custom
                        <input id="avatar-color" type="color" className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0" value={avatarColor} onChange={(event) => setAvatarColor(event.target.value)} />
                      </label>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-base">Room</CardTitle>
                  <CardDescription>Join a public or private room, or host your own.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 p-4 pt-2">
                  <div className="grid grid-cols-2 rounded-md bg-secondary p-1" role="tablist" aria-label="Room action">
                    <Button type="button" role="tab" aria-selected={roomTab === "join"} variant={roomTab === "join" ? "default" : "ghost"} size="sm" onClick={() => setRoomTab("join")}>Join room</Button>
                    <Button type="button" role="tab" aria-selected={roomTab === "create"} variant={roomTab === "create" ? "default" : "ghost"} size="sm" onClick={() => setRoomTab("create")}>Create room</Button>
                  </div>

                  {roomTab === "join" ? (
                    <div className="space-y-4">
                      <div className="max-h-52 space-y-2 overflow-y-auto">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Public rooms</p>
                        {publicRooms.length ? publicRooms.map((publicRoom) => (
                          <div key={publicRoom.code} className="space-y-2 rounded-md border border-border p-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold">{publicRoom.roomName}</p>
                                <p className="truncate text-xs text-muted-foreground">Host: {publicRoom.hostName} · Opponent: {publicRoom.opponentName}</p>
                                <p className="text-xs text-muted-foreground">{publicRoom.playerCount}/{publicRoom.maxPlayers} players{publicRoom.hasPasscode ? " · Passcode required" : ""}</p>
                              </div>
                              <span className="shrink-0 font-mono text-xs">{publicRoom.code}</span>
                            </div>
                            {publicRoom.hasPasscode && <Input type="password" aria-label={`Passcode for ${publicRoom.roomName}`} placeholder="Room passcode" value={publicPasscodes[publicRoom.code] || ""} onChange={(event) => setPublicPasscodes((current) => ({ ...current, [publicRoom.code]: event.target.value }))} />}
                            <Button type="button" size="sm" className="w-full" disabled={busy} onClick={() => void submitRoomAction("join", publicRoom.code, publicPasscodes[publicRoom.code] || "")}>Join room</Button>
                          </div>
                        )) : <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">No public rooms are open right now.</p>}
                      </div>
                      <div className="space-y-2 border-t border-border pt-3">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Join with room code</p>
                        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                          <Input aria-label="Room code" placeholder="ROOM ID" maxLength={6} value={roomCode} onChange={(event) => setRoomCode(event.target.value.toUpperCase().slice(0, 6))} />
                          <Input aria-label="Room passcode" type="password" placeholder="Passcode" value={roomPasscode} onChange={(event) => setRoomPasscode(event.target.value)} />
                          <Button type="button" disabled={busy || roomCode.length !== 6} onClick={() => void submitRoomAction("join")}>Join</Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <label className="block space-y-1.5 text-sm font-medium" htmlFor="room-name">
                        Room name
                        <Input id="room-name" maxLength={32} value={roomName} onChange={(event) => setRoomName(event.target.value)} />
                      </label>
                      <label className="block space-y-1.5 text-sm font-medium" htmlFor="max-players">
                        Maximum players
                        <select id="max-players" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={maxPlayers} onChange={(event) => setMaxPlayers(Number(event.target.value))}>
                          {Array.from({ length: 7 }, (_, index) => index + 2).map((count) => <option key={count} value={count}>{count} players</option>)}
                        </select>
                      </label>
                      <label className="block space-y-1.5 text-sm font-medium" htmlFor="max-rounds">
                        Tournament rounds
                        <Input id="max-rounds" type="number" min="1" max="50" value={maxRounds} onChange={(event) => setMaxRounds(Math.max(1, Math.min(50, Number(event.target.value) || 1)))} />
                      </label>
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="size-4 accent-primary" checked={visibility === "private"} onChange={(event) => setVisibility(event.target.checked ? "private" : "public")} />
                        Make this room private
                      </label>
                      <label className="block space-y-1.5 text-sm font-medium" htmlFor="room-create-passcode">
                        Passcode <span className="font-normal text-muted-foreground">(optional)</span>
                        <Input id="room-create-passcode" type="password" maxLength={32} placeholder="Leave blank for no passcode" value={roomPasscode} onChange={(event) => setRoomPasscode(event.target.value)} />
                      </label>
                      <Button type="button" className="w-full" disabled={busy || !roomName.trim()} onClick={() => void submitRoomAction("create")}>{busy ? "Creating room..." : "Generate room ID and create"}</Button>
                    </div>
                  )}
                  {error && <div role="alert" className="rounded-md border border-destructive/20 bg-red-50 px-3 py-2 text-sm text-destructive">{error}</div>}
                </CardContent>
              </Card>
            </div>
          ) : (
            <div className="space-y-4">
              <label className="block space-y-1.5 pb-2 text-sm font-medium" htmlFor="player-name">
                Player name
                <Input id="player-name" autoFocus maxLength={18} value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              {mode !== "local-queue" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className="text-sm font-medium">Profile emoji</span>
                    <div className="grid grid-cols-5 gap-2" role="group" aria-label="Profile emoji">
                      {AVATAR_EMOJIS.map((emoji) => (
                        <Button
                          key={emoji}
                          type="button"
                          variant={avatarEmoji === emoji ? "secondary" : "outline"}
                          size="icon"
                          className="text-xl"
                          aria-label={`Choose ${emoji} avatar`}
                          aria-pressed={avatarEmoji === emoji}
                          onClick={() => setAvatarEmoji(emoji)}
                        >
                          {emoji}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-sm font-medium">Profile background</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {AVATAR_COLORS.map((color) => (
                        <button
                          key={color.value}
                          type="button"
                          className={`size-8 rounded-full border-2 ${avatarColor === color.value ? "border-foreground ring-2 ring-ring ring-offset-2" : "border-transparent"}`}
                          style={{ backgroundColor: color.value }}
                          aria-label={`${color.name} background`}
                          aria-pressed={avatarColor === color.value}
                          onClick={() => setAvatarColor(color.value)}
                        />
                      ))}
                      <label className="flex items-center gap-2 text-xs text-muted-foreground" htmlFor="avatar-color">
                        Custom
                        <input
                          id="avatar-color"
                          type="color"
                          className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0"
                          value={avatarColor}
                          onChange={(event) => setAvatarColor(event.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-md bg-muted p-3">
                    <span className="grid size-12 place-items-center rounded-full text-2xl text-white" style={{ backgroundColor: avatarColor }} aria-hidden="true">{avatarEmoji}</span>
                    <span className="text-sm font-semibold">{name.trim() || "Player name"}</span>
                  </div>
                </div>
              )}

              {mode === "create" && (
                <div className="space-y-2">
                  <span className="text-sm font-medium">Room visibility</span>
                  <div className="grid grid-cols-2 rounded-md bg-secondary p-1" role="radiogroup" aria-label="Room visibility">
                    {["public", "private"].map((option) => (
                      <Button
                        key={option}
                        type="button"
                        variant={visibility === option ? "default" : "ghost"}
                        size="sm"
                        role="radio"
                        aria-checked={visibility === option}
                        onClick={() => setVisibility(option)}
                      >
                        {option === "public" ? "Public" : "Private"}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {visibility === "public" ? "Anyone can find this room in the public list." : "Only players with the room code can join."}
                  </p>
                </div>
              )}

              {mode === "join" && (
                <label className="block space-y-1.5 text-sm font-medium" htmlFor="room-code">
                  Room code
                  <Input
                    id="room-code"
                    maxLength={6}
                    value={roomCode}
                    onChange={(event) => setRoomCode(event.target.value.toUpperCase().slice(0, 6))}
                  />
                </label>
              )}
              {error && <div role="alert" className="rounded-md border border-destructive/20 bg-red-50 px-3 py-2 text-sm text-destructive">{error}</div>}
            </div>
          )}

          <DialogFooter>
            {mode === "online-lobby" ? (
              <Button type="button" variant="outline" onClick={onBackToStart} disabled={busy}>Back to game modes</Button>
            ) : mode === "offline-setup" ? (
              <>
                <Button type="button" variant="outline" onClick={onBackToStart}>Back</Button>
                <Button type="submit">{action}</Button>
              </>
            ) : mode !== "start" && (
              <>
                {mode === "local-queue"
                  ? <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
                  : <Button type="button" variant="outline" onClick={onBackToStart} disabled={busy}>Back</Button>}
                {mode === "create" && <Button type="button" variant="ghost" onClick={onSwitchToJoin} disabled={busy}>Join with code</Button>}
                {mode === "join" && <Button type="button" variant="ghost" onClick={onSwitchToCreate} disabled={busy}>Create a room</Button>}
                <Button type="submit" disabled={busy || (mode === "join" && roomCode.length !== 6)}>
                  {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
                  {action}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
