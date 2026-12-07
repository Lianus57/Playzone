# PLAYZONE

PLAYZONE is a responsive gaming-community web app for desktop, tablet and mobile browsers.

## Included in this version

- Username/password registration and login (passwords are stored as bcrypt hashes).
- Signed, HTTP-only session cookie.
- Live shared community text chat using Socket.IO.
- Friend requests by PLAYZONE username and request acceptance.
- User-created public/private groups, invite links, text/voice channels, member roles and moderation controls.
- Online presence events.
- A voice-room signaling layer using WebRTC; microphone permission is requested only after the user presses the join button.
- Basic request throttling and server-side validation.

## Important limitations

- This is an early working foundation, not a finished Discord replacement.
- The global chat is one shared welcome room. Private direct messages, reporting/blocking, account recovery and platform-wide admin controls are not implemented yet.
- WebRTC voice is peer-to-peer mesh and is suitable only for small test rooms. It may fail behind restrictive networks; a TURN server and a more scalable voice architecture are still needed.
- The JSON database is stored on the server filesystem. Render's free web-service filesystem is ephemeral, so accounts and messages can be lost when the service restarts or redeploys. Do not use this as a place for important or sensitive conversations. A managed persistent database must be connected before public launch.
- There is no email verification or password reset. Keep your password unique and do not reuse a password from another service.
- A website cannot provide a reliable in-game voice overlay on PS4/PS5. Native console apps and system-level overlays require platform-holder approval and supported development access.

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Render deployment

The repository now contains a Node web-service Blueprint in `render.yaml`. The previous Render deployment was a **Static Site**. A static service cannot run this backend. Create a new **Web Service** connected to this repository, with:

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Plan: Free (if available in your account/region)

Render must have a persistent environment variable named `SESSION_SECRET` with a secret value of at least 32 characters. The Blueprint in `render.yaml` generates this value automatically when the service is created or synchronized from the Blueprint. If the service was created manually, add the variable once in Render under the service settings → Environment. Never share the value publicly. Check `/api/health`: `authConfigured` should be `true`. If it is `false`, password registration and login still work for the current server process, but existing sessions can become invalid after a restart. Add the persistent secret before relying on accounts. The current free filesystem is temporary; connect a managed database and configure durable storage before inviting other people to use real accounts.


## PlayStation preparation

- [PlayStation partner inquiry brief](docs/PLAYSTATION-PARTNER-INQUIRY.md)
- [Technical status and release blockers](docs/TECHNICAL-STATUS.md)

These documents describe the project honestly as an early prototype. They do not imply Sony approval or console compatibility.
