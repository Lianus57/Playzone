# PLAYZONE

PLAYZONE is a cross-platform gaming community project.

## Current status

The first responsive web interface is available in `index.html`. It includes a navigation shell for overview, text chat, voice rooms, friends, communities and profile, plus a local-only chat preview.

**This is a frontend preview, not a live messaging service yet.** It does not currently provide real accounts, shared messages, friend requests, push notifications, voice/video calls, or console overlays. Preview messages are only kept in the current page session.

## Planned architecture

- Frontend: responsive web app for desktop, tablet and mobile browsers.
- Backend: authentication, API and persistent database.
- Realtime: WebSocket messaging and WebRTC or a suitable voice service.
- Security: server-side authorization, rate limiting, and a trusted authentication provider. Never collect PlayStation passwords or session tokens.

## Deployment on Render

Create a **Static Site** connected to this repository. The publish directory is `.`; no build command is needed.

## Console limitations

A web app may be usable in supported console browsers for basic pages, but a normal website cannot provide a reliable in-game voice overlay while a PS4 or PS5 game is running. Native console apps and system-level overlays require platform-holder approval and supported development access.
