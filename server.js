const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } = require("@simplewebauthn/server");
const { Server } = require("socket.io");

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DB_FILE = path.join(DATA_DIR, "playzone-data.json");

app.use(express.json({ limit: "20kb" }));
// Serve only the application shell; never expose server files or the JSON data store.

let db = { users: [], messages: [], friendRequests: [], groups: [], groupMessages: [] };
const passkeyChallenges = new Map();
try { if (fs.existsSync(DB_FILE)) db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) }; } catch (e) { console.error("Could not read database:", e.message); }
db.groups ||= []; db.groupMessages ||= [];
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const tmp = DB_FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
      fs.renameSync(tmp, DB_FILE);
    } catch (e) { console.error("Database save failed:", e.message); }
  }, 80);
}
const cleanUser = u => ({ id: u.id, username: u.username, createdAt: u.createdAt });
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return body + "." + sig;
}
function verify(token) {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig || ""), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    if (data.exp < Date.now()) return null;
    return db.users.find(u => u.id === data.id) || null;
  } catch { return null; }
}
function cookieToken(req) {
  const raw = req.headers.cookie || "";
  const item = raw.split(";").map(x => x.trim()).find(x => x.startsWith("pz_session="));
  return item ? decodeURIComponent(item.slice("pz_session=".length)) : "";
}
function auth(req, res, next) {
  const user = verify(cookieToken(req));
  if (!user) return res.status(401).json({ error: "Bitte melde dich an." });
  req.user = user; next();
}
function setSession(res, user) {
  const token = sign({ id: user.id, exp: Date.now() + 1000 * 60 * 60 * 24 * 14 });
  res.setHeader("Set-Cookie", "pz_session=" + encodeURIComponent(token) + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=1209600");
}
const online = new Map();
const rate = new Map();
function limited(key, max = 8) {
  const now = Date.now(), old = rate.get(key) || { start: now, count: 0 };
  if (now - old.start > 60000) { old.start = now; old.count = 0; }
  old.count++; rate.set(key, old);
  return old.count > max;
}

app.get("/api/health", (req, res) => res.json({ ok: true, service: "PLAYZONE", realtime: true, passkeys: true }));

function passkeyConfig(req) {
  const origin = process.env.PASSKEY_ORIGIN || (req.protocol + "://" + req.get("host"));
  const rpID = process.env.PASSKEY_RP_ID || req.hostname;
  return { origin, rpID };
}
function saveChallenge(challenge, data) {
  passkeyChallenges.set(challenge, { ...data, expiresAt: Date.now() + 5 * 60 * 1000 });
}
function takeChallenge(challenge, kind, userId) {
  const item = passkeyChallenges.get(challenge);
  passkeyChallenges.delete(challenge);
  if (!item || item.expiresAt < Date.now() || item.kind !== kind || (userId && item.userId !== userId)) return null;
  return item;
}
app.get("/api/passkeys", auth, (req, res) => {
  res.json({ passkeys: (req.user.passkeys || []).map(k => ({ id: k.id, name: k.name, createdAt: k.createdAt, deviceType: k.deviceType, backedUp: k.backedUp })) });
});
app.post("/api/passkeys/register/options", auth, async (req, res) => {
  try {
    const { rpID } = passkeyConfig(req);
    const options = await generateRegistrationOptions({
      rpName: "PLAYZONE",
      rpID,
      userID: new TextEncoder().encode(req.user.id),
      userName: req.user.username,
      userDisplayName: req.user.username,
      attestationType: "none",
      excludeCredentials: (req.user.passkeys || []).map(k => ({ id: k.id, transports: k.transports })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
      timeout: 60000,
    });
    saveChallenge(options.challenge, { kind: "register", userId: req.user.id, ...passkeyConfig(req) });
    res.json({ options });
  } catch (e) { console.error("Passkey registration options:", e); res.status(500).json({ error: "Passkey konnte nicht vorbereitet werden." }); }
});
app.post("/api/passkeys/register/verify", auth, async (req, res) => {
  try {
    const challenge = String(req.body.challenge || "");
    const saved = takeChallenge(challenge, "register", req.user.id);
    if (!saved) return res.status(400).json({ error: "Die Anfrage ist abgelaufen. Bitte erneut versuchen." });
    const verification = await verifyRegistrationResponse({
      response: req.body.credential,
      expectedChallenge: challenge,
      expectedOrigin: saved.origin,
      expectedRPID: saved.rpID,
      requireUserVerification: false,
    });
    if (!verification.verified || !verification.registrationInfo) return res.status(400).json({ error: "Passkey konnte nicht bestätigt werden." });
    const c = verification.registrationInfo.credential;
    req.user.passkeys ||= [];
    if (req.user.passkeys.some(k => k.id === c.id)) return res.status(409).json({ error: "Dieser Passkey ist bereits gespeichert." });
    req.user.passkeys.push({
      id: c.id,
      publicKey: Buffer.from(c.publicKey).toString("base64url"),
      counter: c.counter,
      transports: c.transports || [],
      deviceType: verification.registrationInfo.credentialDeviceType,
      backedUp: verification.registrationInfo.credentialBackedUp,
      name: String(req.body.name || "Mein Passkey").trim().slice(0, 40) || "Mein Passkey",
      createdAt: new Date().toISOString(),
    });
    save();
    res.json({ verified: true, passkeys: req.user.passkeys.map(k => ({ id: k.id, name: k.name, createdAt: k.createdAt })) });
  } catch (e) { console.error("Passkey registration verify:", e); res.status(400).json({ error: "Passkey-Prüfung fehlgeschlagen. Bitte erneut versuchen." }); }
});
app.delete("/api/passkeys/:id", auth, (req, res) => {
  const current = req.user.passkeys || [];
  const next = current.filter(k => k.id !== req.params.id);
  if (next.length === current.length) return res.status(404).json({ error: "Passkey nicht gefunden." });
  if (!next.length) return res.status(400).json({ error: "Der letzte Passkey kann nicht entfernt werden, solange kein Passwort-Login als Rückfalloption vorhanden ist." });
  req.user.passkeys = next; save(); res.json({ ok: true });
});
app.post("/api/passkeys/login/options", async (req, res) => {
  const username = String(req.body.username || "").trim();
  if (limited("passkey-options:" + (req.ip || "unknown"), 10)) return res.status(429).json({ error: "Zu viele Versuche. Bitte später erneut versuchen." });
  const user = db.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (!user || !(user.passkeys || []).length) return res.status(404).json({ error: "Für diesen Benutzernamen ist kein Passkey eingerichtet." });
  try {
    const { rpID, origin } = passkeyConfig(req);
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: user.passkeys.map(k => ({ id: k.id, transports: k.transports })),
      userVerification: "preferred",
      timeout: 60000,
    });
    saveChallenge(options.challenge, { kind: "login", userId: user.id, origin, rpID });
    res.json({ options, challenge: options.challenge });
  } catch (e) { console.error("Passkey login options:", e); res.status(500).json({ error: "Passkey-Anmeldung konnte nicht vorbereitet werden." }); }
});
app.post("/api/passkeys/login/verify", async (req, res) => {
  const challenge = String(req.body.challenge || "");
  const saved = takeChallenge(challenge, "login");
  if (!saved) return res.status(400).json({ error: "Die Anfrage ist abgelaufen. Bitte erneut versuchen." });
  const user = db.users.find(u => u.id === saved.userId);
  const credentialId = String(req.body.credential?.id || "");
  const stored = user?.passkeys?.find(k => k.id === credentialId);
  if (!user || !stored) return res.status(401).json({ error: "Passkey nicht erkannt." });
  try {
    const verification = await verifyAuthenticationResponse({
      response: req.body.credential,
      expectedChallenge: challenge,
      expectedOrigin: saved.origin,
      expectedRPID: saved.rpID,
      credential: { id: stored.id, publicKey: Buffer.from(stored.publicKey, "base64url"), counter: stored.counter, transports: stored.transports },
      requireUserVerification: false,
    });
    if (!verification.verified) return res.status(401).json({ error: "Passkey-Anmeldung fehlgeschlagen." });
    stored.counter = verification.authenticationInfo.newCounter;
    stored.deviceType = verification.authenticationInfo.credentialDeviceType;
    stored.backedUp = verification.authenticationInfo.credentialBackedUp;
    save(); setSession(res, user); res.json({ user: cleanUser(user) });
  } catch (e) { console.error("Passkey login verify:", e); res.status(401).json({ error: "Passkey-Anmeldung fehlgeschlagen. Bitte erneut versuchen." }); }
});

app.post("/api/register", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  if (!/^[A-Za-z0-9_]{3,18}$/.test(username)) return res.status(400).json({ error: "Benutzername: 3–18 Zeichen, nur Buchstaben, Zahlen und _." });
  if (password.length < 8 || password.length > 72) return res.status(400).json({ error: "Das Passwort muss 8–72 Zeichen lang sein." });
  if (db.users.some(u => u.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: "Dieser Benutzername ist bereits vergeben." });
  if (limited("register:" + (req.ip || "unknown"), 5)) return res.status(429).json({ error: "Zu viele Versuche. Bitte später erneut versuchen." });
  const user = { id: crypto.randomUUID(), username, passwordHash: await bcrypt.hash(password, 12), createdAt: new Date().toISOString(), friends: [] };
  db.users.push(user); save(); setSession(res, user);
  res.status(201).json({ user: cleanUser(user) });
});
app.post("/api/login", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  if (limited("login:" + (req.ip || "unknown"), 12)) return res.status(429).json({ error: "Zu viele Versuche. Bitte kurz warten." });
  const user = db.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: "Benutzername oder Passwort stimmt nicht." });
  setSession(res, user); res.json({ user: cleanUser(user) });
});
app.post("/api/logout", (req, res) => { res.setHeader("Set-Cookie", "pz_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"); res.json({ ok: true }); });
app.delete("/api/account", auth, (req, res) => {
  const userId = req.user.id;
  const socketId = online.get(userId);
  if (socketId) {
    const activeSocket = io.sockets.sockets.get(socketId);
    if (activeSocket) activeSocket.disconnect(true);
    online.delete(userId);
    io.emit("presence", { userId, username: req.user.username, online: false });
  }
  db.users = db.users.filter(u => u.id !== userId);
  db.users.forEach(u => { u.friends = (u.friends || []).filter(id => id !== userId); });
  db.friendRequests = db.friendRequests.filter(r => r.from !== userId && r.to !== userId);
  db.messages = db.messages.filter(m => m.userId !== userId);
  save();
  res.setHeader("Set-Cookie", "pz_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.get("/api/me", auth, (req, res) => res.json({ user: cleanUser(req.user) }));
app.get("/api/friends", auth, (req, res) => {
  const friends = (req.user.friends || []).map(id => db.users.find(u => u.id === id)).filter(Boolean).map(u => ({ ...cleanUser(u), online: online.has(u.id) }));
  const incoming = db.friendRequests.filter(r => r.to === req.user.id).map(r => ({ ...r, user: cleanUser(db.users.find(u => u.id === r.from)) }));
  res.json({ friends, incoming });
});
app.post("/api/friends/request", auth, (req, res) => {
  const name = String(req.body.username || "").trim();
  const target = db.users.find(u => u.username.toLowerCase() === name.toLowerCase());
  if (!target) return res.status(404).json({ error: "Benutzer nicht gefunden." });
  if (target.id === req.user.id) return res.status(400).json({ error: "Du kannst dich nicht selbst hinzufügen." });
  if ((req.user.friends || []).includes(target.id)) return res.status(409).json({ error: "Ihr seid bereits befreundet." });
  if (db.friendRequests.some(r => r.from === req.user.id && r.to === target.id)) return res.status(409).json({ error: "Anfrage bereits gesendet." });
  const reverse = db.friendRequests.find(r => r.from === target.id && r.to === req.user.id);
  if (reverse) { db.friendRequests = db.friendRequests.filter(r => r !== reverse); req.user.friends.push(target.id); target.friends.push(req.user.id); save(); return res.json({ ok: true, accepted: true }); }
  db.friendRequests.push({ id: crypto.randomUUID(), from: req.user.id, to: target.id, createdAt: new Date().toISOString() }); save();
  io.to("user:" + target.id).emit("friend:request", { username: req.user.username });
  res.json({ ok: true, message: "Freundschaftsanfrage gesendet." });
});
app.post("/api/friends/accept", auth, (req, res) => {
  const id = String(req.body.requestId || "");
  const request = db.friendRequests.find(r => r.id === id && r.to === req.user.id);
  if (!request) return res.status(404).json({ error: "Anfrage nicht gefunden." });
  const other = db.users.find(u => u.id === request.from);
  if (!other) return res.status(404).json({ error: "Benutzer nicht gefunden." });
  req.user.friends ||= []; other.friends ||= [];
  if (!req.user.friends.includes(other.id)) req.user.friends.push(other.id);
  if (!other.friends.includes(req.user.id)) other.friends.push(req.user.id);
  db.friendRequests = db.friendRequests.filter(r => r.id !== id); save();
  io.to("user:" + other.id).emit("friend:accepted", { username: req.user.username });
  res.json({ ok: true });
});
app.get("/api/messages", auth, (req, res) => res.json({ messages: db.messages.slice(-100) }));

function groupMember(group, userId) { return group && (group.members || []).find(m => m.userId === userId); }
function publicGroup(group) {
  return { id: group.id, name: group.name, description: group.description, visibility: group.visibility,
    ownerId: group.ownerId, inviteCode: group.inviteCode,
    channels: group.channels || [], members: (group.members || []).map(m => ({ userId: m.userId, username: db.users.find(u => u.id === m.userId)?.username || "Spieler", role: m.role })) };
}
app.get("/api/groups", auth, (req, res) => {
  const joined = db.groups.filter(g => groupMember(g, req.user.id)).map(g => ({ ...publicGroup(g), joined: true }));
  const discover = db.groups.filter(g => g.visibility === "public" && !groupMember(g, req.user.id)).map(g => ({ ...publicGroup(g), inviteCode: undefined, joined: false }));
  res.json({ groups: joined, discover });
});
app.post("/api/groups", auth, (req, res) => {
  const name = String(req.body.name || "").trim();
  const description = String(req.body.description || "").trim().slice(0, 240);
  const visibility = req.body.visibility === "public" ? "public" : "private";
  if (name.length < 3 || name.length > 40) return res.status(400).json({ error: "Der Gruppenname muss 3–40 Zeichen lang sein." });
  if (db.groups.filter(g => groupMember(g, req.user.id)).length >= 30) return res.status(400).json({ error: "Du kannst maximal 30 Gruppen beitreten." });
  const group = { id: crypto.randomUUID(), name, description, visibility, ownerId: req.user.id,
    inviteCode: crypto.randomBytes(9).toString("base64url"), createdAt: new Date().toISOString(),
    members: [{ userId: req.user.id, role: "owner", joinedAt: new Date().toISOString() }],
    channels: [{ id: crypto.randomUUID(), name: "allgemein", type: "text" }, { id: crypto.randomUUID(), name: "Sprachraum", type: "voice" }] };
  db.groups.push(group); save(); res.status(201).json({ group: publicGroup(group) });
});
app.post("/api/groups/join", auth, (req, res) => {
  const code = String(req.body.inviteCode || "").trim();
  const group = db.groups.find(g => (code && g.inviteCode === code) || (req.body.groupId && g.id === String(req.body.groupId) && g.visibility === "public"));
  if (!group) return res.status(404).json({ error: "Einladungscode nicht gefunden." });
  if (groupMember(group, req.user.id)) return res.json({ group: publicGroup(group), alreadyMember: true });
  if (group.members.length >= 500) return res.status(400).json({ error: "Diese Gruppe ist voll." });
  group.members.push({ userId: req.user.id, role: "member", joinedAt: new Date().toISOString() }); save();
  io.to("group:" + group.id).emit("group:member-joined", { username: req.user.username });
  res.json({ group: publicGroup(group) });
});
app.post("/api/groups/:id/channels", auth, (req, res) => {
  const group = db.groups.find(g => g.id === req.params.id);
  const member = groupMember(group, req.user.id);
  if (!member) return res.status(404).json({ error: "Gruppe nicht gefunden." });
  if (!["owner", "admin"].includes(member.role)) return res.status(403).json({ error: "Nur Besitzer und Admins können Kanäle erstellen." });
  const name = String(req.body.name || "").trim().toLowerCase().replace(/[^a-z0-9äöüß_-]/g, "-").slice(0, 30);
  const type = req.body.type === "voice" ? "voice" : "text";
  if (name.length < 2) return res.status(400).json({ error: "Kanalname muss mindestens 2 Zeichen haben." });
  if (group.channels.some(c => c.name === name)) return res.status(409).json({ error: "Diesen Kanal gibt es bereits." });
  const channel = { id: crypto.randomUUID(), name, type }; group.channels.push(channel); save();
  res.status(201).json({ channel, group: publicGroup(group) });
});

app.patch("/api/groups/:id/members/:userId", auth, (req, res) => {
  const group = db.groups.find(g => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: "Gruppe nicht gefunden." });
  const actor = groupMember(group, req.user.id);
  const target = groupMember(group, req.params.userId);
  if (!actor || !target) return res.status(404).json({ error: "Mitglied nicht gefunden." });
  if (target.role === "owner") return res.status(403).json({ error: "Der Gruppenbesitzer kann nicht umgestuft werden." });
  const role = String(req.body.role || "");
  if (!["admin", "moderator", "member"].includes(role)) return res.status(400).json({ error: "Ungültige Rolle." });
  if (actor.role === "owner") {
    target.role = role;
  } else if (actor.role === "admin" && ["moderator", "member"].includes(role) && target.role !== "admin") {
    target.role = role;
  } else {
    return res.status(403).json({ error: "Du darfst diese Rolle nicht ändern." });
  }
  save(); res.json({ ok: true, group: publicGroup(group) });
});
app.delete("/api/groups/:id/members/:userId", auth, (req, res) => {
  const group = db.groups.find(g => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: "Gruppe nicht gefunden." });
  const actor = groupMember(group, req.user.id);
  const target = groupMember(group, req.params.userId);
  if (!actor || !target) return res.status(404).json({ error: "Mitglied nicht gefunden." });
  if (target.role === "owner" || target.userId === req.user.id) return res.status(403).json({ error: "Der Besitzer kann nicht entfernt werden. Zum Verlassen nutze die Gruppenfunktion." });
  const allowed = actor.role === "owner" ||
    (actor.role === "admin" && ["moderator", "member"].includes(target.role)) ||
    (actor.role === "moderator" && target.role === "member");
  if (!allowed) return res.status(403).json({ error: "Du darfst dieses Mitglied nicht entfernen." });
  group.members = group.members.filter(m => m.userId !== target.userId);
  const targetSocketId = online.get(target.userId);
  const targetSocket = targetSocketId && io.sockets.sockets.get(targetSocketId);
  if (targetSocket) {
    targetSocket.leave("group:" + group.id);
    for (const room of [...targetSocket.rooms]) if (room.startsWith("voice:group-" + group.id + "-")) {
      targetSocket.to(room).emit("voice:peer-left", { socketId: targetSocket.id });
      targetSocket.leave(room);
    }
  }
  save(); res.json({ ok: true, group: publicGroup(group) });
});
app.post("/api/groups/:id/leave", auth, (req, res) => {
  const group = db.groups.find(g => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: "Gruppe nicht gefunden." });
  const member = groupMember(group, req.user.id);
  if (!member) return res.status(404).json({ error: "Du bist kein Mitglied dieser Gruppe." });
  if (member.role === "owner") return res.status(400).json({ error: "Der Besitzer kann nicht einfach austreten. Lösche die Gruppe oder übertrage zuerst den Besitz." });
  group.members = group.members.filter(m => m.userId !== req.user.id);
  const sock = online.get(req.user.id);
  const activeSocket = sock && io.sockets.sockets.get(sock);
  if (activeSocket) {
    activeSocket.leave("group:" + group.id);
    for (const room of [...activeSocket.rooms]) if (room.startsWith("voice:group-" + group.id + "-")) {
      activeSocket.to(room).emit("voice:peer-left", { socketId: activeSocket.id });
      activeSocket.leave(room);
    }
  }
  save(); res.json({ ok: true });
});
app.delete("/api/groups/:id", auth, (req, res) => {
  const group = db.groups.find(g => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: "Gruppe nicht gefunden." });
  if (group.ownerId !== req.user.id) return res.status(403).json({ error: "Nur der Gruppenbesitzer kann die Gruppe löschen." });
  io.in("group:" + group.id).socketsLeave("group:" + group.id);
  db.groups = db.groups.filter(g => g.id !== group.id);
  db.groupMessages = db.groupMessages.filter(m => m.groupId !== group.id);
  save(); res.json({ ok: true });
});

app.get("/api/groups/:id/messages", auth, (req, res) => {
  const group = db.groups.find(g => g.id === req.params.id);
  if (!groupMember(group, req.user.id)) return res.status(404).json({ error: "Gruppe nicht gefunden." });
  const channelId = String(req.query.channel || "");
  res.json({ messages: db.groupMessages.filter(m => m.groupId === group.id && (!channelId || m.channelId === channelId)).slice(-100) });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

const socketUser = socket => verify((socket.handshake.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith("pz_session="))?.slice("pz_session=".length) || "");
io.use((socket, next) => {
  const user = socketUser(socket);
  if (!user) return next(new Error("Bitte anmelden"));
  socket.user = user; next();
});
io.on("connection", socket => {
  const user = socket.user;
  online.set(user.id, socket.id);
  socket.join("user:" + user.id);
  io.emit("presence", { userId: user.id, username: user.username, online: true });
  socket.emit("chat:history", db.messages.slice(-100));
  socket.on("group:join", groupId => { const group = db.groups.find(g => g.id === String(groupId)); if (groupMember(group, user.id)) socket.join("group:" + group.id); });
  socket.on("group:send", data => {
    const group = db.groups.find(g => g.id === String(data?.groupId));
    const member = groupMember(group, user.id);
    const channel = group?.channels?.find(c => c.id === String(data?.channelId) && c.type === "text");
    const text = String(data?.text || "").trim();
    if (!member || !channel || !text || text.length > 1000 || limited("group-chat:" + user.id, 40)) return;
    const message = { id: crypto.randomUUID(), groupId: group.id, channelId: channel.id, userId: user.id, username: user.username, text, createdAt: new Date().toISOString() };
    db.groupMessages.push(message); db.groupMessages = db.groupMessages.slice(-3000); save(); io.to("group:" + group.id).emit("group:message", message);
  });
  socket.on("chat:send", data => {
    const text = String(data?.text || "").trim();
    if (!text || text.length > 1000 || limited("chat:" + user.id, 30)) return;
    const message = { id: crypto.randomUUID(), userId: user.id, username: user.username, text, createdAt: new Date().toISOString() };
    db.messages.push(message); db.messages = db.messages.slice(-500); save();
    io.emit("chat:message", message);
  });
  socket.on("voice:join", room => {
    const roomName = String(room || "lobby").slice(0, 120);
    if (roomName.startsWith("group-")) {
      const group = db.groups.find(g => g.channels?.some(ch => ch.type === "voice" && roomName === "group-" + g.id + "-" + ch.id));
      if (!groupMember(group, user.id)) return socket.emit("voice:error", { error: "Du bist kein Mitglied dieses Gruppen-Sprachraums." });
    }
    socket.join("voice:" + roomName);
    socket.to("voice:" + roomName).emit("voice:peer-joined", { socketId: socket.id, username: user.username });
    socket.emit("voice:joined", { room: roomName });
  });
  socket.on("voice:leave", room => {
    const roomName = String(room || "lobby").slice(0, 40);
    socket.to("voice:" + roomName).emit("voice:peer-left", { socketId: socket.id });
    socket.leave("voice:" + roomName);
  });
  socket.on("voice:signal", data => {
    if (!data || typeof data.to !== "string" || !data.signal || limited("voice-signal:" + user.id, 180)) return;
    const target = io.sockets.sockets.get(data.to);
    if (!target) return;
    const sharedVoiceRoom = [...socket.rooms].find(room => room.startsWith("voice:") && target.rooms.has(room));
    if (!sharedVoiceRoom) return;
    const signal = data.signal;
    if (!["offer", "answer", "candidate"].includes(signal.type)) return;
    if ((signal.sdp && String(signal.sdp).length > 12000) || (signal.candidate && JSON.stringify(signal.candidate).length > 3000)) return;
    target.emit("voice:signal", { from: socket.id, username: user.username, signal });
  });
  socket.on("disconnect", () => {
    if (online.get(user.id) === socket.id) {
      online.delete(user.id);
      io.emit("presence", { userId: user.id, username: user.username, online: false });
    }
    for (const room of socket.rooms) if (room.startsWith("voice:")) socket.to(room).emit("voice:peer-left", { socketId: socket.id });
  });
});
server.listen(PORT, () => console.log("PLAYZONE listening on " + PORT));