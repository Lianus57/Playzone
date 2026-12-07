# PLAYZONE – PlayStation Partner Inquiry

## Purpose

This document is an honest early-stage project inquiry. It is **not** a claim that PLAYZONE is approved, certified, or compatible with PlayStation consoles.

## Short project description

PLAYZONE is a cross-platform gaming community concept focused on helping players stay connected across console, PC, tablet, and mobile. The planned experience combines user accounts, friend connections, community text chat, and voice rooms.

The long-term goal is to explore whether PLAYZONE could offer an officially supported way for players to connect with friends while gaming on PlayStation, subject to Sony's platform policies, technical requirements, security review, and approval.

## What exists today

The current repository contains an early browser-based prototype:

- Responsive web interface for desktop and mobile browsers.
- Account registration and login using bcrypt password hashing.
- Signed HTTP-only session cookies.
- One shared real-time text chat.
- Basic friend requests and online-presence events.
- Experimental browser voice-room signaling using WebRTC.

This is a prototype, not a production-ready public service. The current version has no native PlayStation application, no PSN account linking, no access to PlayStation system APIs, and no Sony approval.

## Proposed direction

Subject to Sony's guidance and approval, we would like to investigate:

1. Whether a third-party gaming communication service such as PLAYZONE can be considered under the PlayStation Partners programme, potentially in a tools/middleware or other suitable category.
2. Whether an approved integration path exists for account linking, friend presence, invitations, or voice communication.
3. Whether a companion mobile app could initiate a PLAYZONE voice session and hand it over to an approved PlayStation experience.
4. What technical, security, privacy, age-rating, accessibility, and business requirements would apply.

We understand that a normal website cannot create a native PS4/PS5 app, system-level overlay, or console voice-chat integration by itself. We will not attempt to bypass platform restrictions or access private PlayStation Network data without an approved API and authorization.

## Platform scope

Initial prototype: web browsers on desktop, tablet, and mobile.

Possible future platforms, only if approved and technically supported: PlayStation 5, PlayStation 4, iOS, Android, Windows, and macOS.

No console compatibility is currently claimed.

## Current limitations and work still required

Before a public launch, PLAYZONE needs substantial work:

- A managed persistent database and tested backups.
- Email verification, account recovery, account deletion, and secure session lifecycle.
- Blocking, reporting, moderation, rate limits, and administrator tools.
- Privacy policy, terms of service, data retention rules, and a child-safety plan.
- A production voice architecture with TURN support, capacity planning, and abuse controls.
- Security testing, accessibility testing, and documented incident response.
- Native mobile development if reliable background microphone/audio operation is required.
- Platform-specific development and certification if Sony approves console development.

The current Render free filesystem is temporary. Prototype accounts and chat history may be lost after a restart or redeployment. The current WebRTC mesh is only an experiment for small test rooms and is not suitable for a production-scale voice service.

## Questions for PlayStation

We would appreciate guidance on:

- Is a cross-platform gaming communication service an appropriate project for the PlayStation Partners programme?
- If so, which partner category and application route should we use?
- Does Sony offer an approved integration route for third-party voice/community services, or is console voice integration limited to selected partners?
- What minimum company, team, product, security, and technical information should be provided at this concept stage?

## Project links

- Source code: https://github.com/Lianus57/Playzone
- Prototype: https://playzone-6ocd.onrender.com/

The prototype link should only be shared if it is currently online and the recipient is told that it is an early test build.

## Important submission note

The PlayStation Partners registration and any developer/publisher agreement may involve legal commitments and eligibility checks. A parent or legal guardian and, where required, an appropriately authorized adult or legal entity must review and handle any registration, agreement, or business commitment. Do not submit personal identity documents, payment details, passwords, or other sensitive information through an informal email.
