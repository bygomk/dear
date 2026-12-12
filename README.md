# Dear

Another way to communicate — a tactile classic typewriter correspondence & personal notes web app and installable PWA with fibrous paper textures, warm carriage lamp lighting, crisp variable-pitch mechanical typewriter acoustics, Arabic & Latin typewriter typography, Firebase cloud persistence, and optional real-time live typing over verified WebSockets.

## Features

- **Google Sign-In & Unique `@username`**: Verified Google authentication with first-time `@username` selection and exact `@username` writer lookup.
- **Welcome Desk & Private Notes**: Opens onto an interactive Welcome Desk with animated typewriter greetings, quick access to your private `Notes` / `الملاحظات` sheet, and inline `@username` lookup.
- **1-on-1 Direct Typewriter Correspondence**: Clean two-sided letter layout on fibrous kraft, aged cotton, and obsidian paper stocks with `Carbon`, `Cobalt`, and `Crimson` ink ribbons.
- **Warm Carriage Lamp Lighting**: Directional warm ivory spotlight cone radiating upward from the sliding `T`-hammer and carriage rod, locked directly under the active typing cursor.
- **Live Character-by-Character Typing (Opt-In)**: Silent by default, with an optional toggle in Options to stream keystrokes live over authenticated WebSockets.
- **Quiet Mutual Read Receipts**: Displays a subtle `قُرئت` / `Read` stamp beneath your latest read message, with a mutual privacy toggle in Settings.
- **Variable-Pitch Mechanical Sound Engine**: Physical-modeling Web Audio acoustics with key-position pitch, brightness, and stereo panning plus three selectable profiles (**Crisp Mechanical**, **Soft Ivory**, and **Brass Studio**).
- **Bilingual (AR / EN) & Mobile-Friendly**: Automatic per-line RTL/LTR direction detection, native keyboard suggestions/autocorrect support, and day dividers (`اليوم` / `أمس` / `قبل أمس` / dates).
- **Cloud Feedback & Installable PWA**: Feedback notes saved directly to Firestore (`feedback` collection) with an admin inbox, plus iOS Safari & Android Home Screen installability (`standalone`, `viewport-fit=cover`, safe-area padding).

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Firebase & Environment Setup

- Cloud authentication, user profiles, direct threads, read receipts, and feedback use `firebase-applet-config.json` and `firestore.rules`.
- Real-time live keystroke streaming uses the WebSocket relay (`/ws`) served by `server.ts`.

## Testing & Production Build

```bash
npm test
npm run lint
npm run build
npm start
```

## Install on iPhone (Safari PWA)

1. Open the app URL in **Safari** on iOS.
2. Tap the **Share** button and select **Add to Home Screen**.
3. Launch from your Home Screen for full-screen correspondence without browser bars.
