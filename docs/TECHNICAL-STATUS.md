# PLAYZONE – Technical Status and Readiness Plan

Last reviewed: 2026-12-07

## Current prototype status

| Area | Current state | Production-ready? |
|---|---|---|
| Responsive web UI | Basic browser interface | No |
| Registration/login | Express API, bcrypt hashes, signed cookie | No |
| Text chat | One shared live room | No |
| Friends | Basic username requests and acceptance | No |
| Presence | Basic socket presence | No |
| Voice | Experimental WebRTC mesh signaling | No |
| Persistent storage | Local JSON file | No |
| Mobile background voice | Browser prototype only | No |
| PSN account linking | Not implemented | No |
| PS4/PS5 app or overlay | Not implemented | No |
| Sony developer approval | Not requested/granted | No |

## Important architecture boundaries

- PLAYZONE cannot access private PSN account data or console APIs without an official Sony-supported integration and user authorization.
- A web app cannot install itself as a PS4/PS5 application or draw a system-level in-game overlay.
- The mobile browser may suspend microphone/audio activity when sent to the background. Reliable background voice generally requires a native mobile app with the correct platform audio/background capabilities and review.
- A mobile PLAYZONE voice call could be used alongside console gaming only if the phone OS, audio routing, headset, and network permit it. This would still be a PLAYZONE call on the phone, not a native PlayStation party.
- The current WebRTC implementation uses STUN only and peer-to-peer mesh. It can fail on some networks and does not scale to large rooms. A TURN service and a more robust media architecture are required.
- The JSON file on a free Render filesystem is not durable storage. Do not rely on it for real accounts or important conversations.

## Release blockers

1. Move user data to a managed database with access controls, backups, migrations, and recovery testing.
2. Add email verification, password reset, account deletion, session revocation, and stronger abuse/rate controls.
3. Add block/report, moderation queues, community rules, and administrator tools.
4. Write and review privacy, retention, safety, and terms documentation before accepting public users.
5. Review the authentication and socket authorization flows; add automated tests and security testing.
6. Replace experimental mesh voice with a production architecture including TURN, capacity controls, reconnect handling, and clear microphone indicators.
7. Build and test native mobile clients if background voice is a core requirement.
8. Only after Sony guidance/approval, investigate console-specific implementation, test hardware, and certification.

## Honest external description

PLAYZONE is an early cross-platform gaming-community prototype. It currently demonstrates a browser UI, basic accounts, one shared live text room, basic friend requests, and experimental voice-room signaling. It does not currently have a native console app, PSN linking, Sony platform access, or production-ready voice service.
