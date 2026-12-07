# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + TypeScript, installable PWA (vite-plugin-pwa), Dexie.js over IndexedDB, FSRS scheduling. No backend. Static hosting. Claude API called from the browser for AI card generation.

## Users

One person (the owner) studying a mix of subjects (languages, coursework, general topics). Studies on an iPhone, mostly in Chrome, using the app installed to the home screen. Creates cards both on the iPhone (one at a time) and on a PC (in bulk, then imported).

## Product Purpose

A personal flashcard app with spaced repetition (FSRS) that tells the user exactly what to review today and makes daily review fast. Success: the user opens it daily, clears due cards in a few minutes, and retains what they study.

## Positioning

Personal, private and offline: no account, no ads, no sync service; the user's data lives on their own device. Simpler than Anki, with a modern scheduler.

## Operating Context

Short sessions on a phone, often one-handed, sometimes without connectivity. Bulk card authoring on a desktop browser. Manual backup via JSON export/import.

## Capabilities and Constraints

- Decks: create, rename, delete.
- Deck types: Vocabulary (term → translation), Question & answer, and Programming. Programming cards hold code: code blocks render in a monospace font with syntax highlighting, and AI generation for this type produces code questions (what does this print, fix the bug, complete the snippet, explain a concept).
- Cards: front/back text, with code blocks (images later).
- Study session: reveal answer, rate Again / Hard / Good / Easy. Reviews run in batches of a user-chosen size (setting "cards per batch", e.g. 5, 10, 20 or all). After each batch the user sees a short summary and chooses to continue with the next batch or stop for now.
- Home: due counts per deck, daily streak.
- Settings: cards per batch, daily new-card limit, theme, export/import, Claude API key and model.
- AI card generation (v1): paste a text, Claude proposes question/answer cards, the user reviews, edits or discards each one before saving them to a deck. Calls the Claude API directly from the browser with the user's own prepaid API key, stored only on the device. Works only online; the rest of the app stays offline.
- Offline-first; all data on device; data is per-browser/per-installed-app.
- Not for sale; personal use only.

## Product Principles

1. Today's reviews first: the app always answers "what do I study now?".
2. Fast thumb-driven review: one hand, big targets, no friction.
3. The user owns the data: offline, local, exportable.
4. Calm, not gamified noise.
