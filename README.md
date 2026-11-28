**Live Web App:** https://aegispulse-web-command-center.ai.studio  
**Android App Code:** https://github.com/SoumyajitSaha-create/AegisPulse-BuildHybridAI-2026  
**Hackathon:** Google #BuildHybridAI 2026 (Firebase AI Logic + Firestore + App Check)

# AegisPulse Web Command Center

**AegisPulse Web Command Center** is the offline-first Chrome & Web companion application to the **AegisPulse Android** emergency response app, built for Google's **#BuildHybridAI 2026** hackathon using **Firebase AI Logic** (`firebase/ai`).

- **Matching Android Repository**: [https://github.com/SoumyajitSaha-create/AegisPulse-BuildHybridAI-2026](https://github.com/SoumyajitSaha-create/AegisPulse-BuildHybridAI-2026)

---

## Multi-Platform Hybrid AI Architecture

Both **AegisPulse Android** and **AegisPulse Web Command Center** share the exact same Firebase project (`gen-lang-client-0902884353`) and named Cloud Firestore database (`ai-studio-android-aegispul-26816184-e803-4ef5-83cb-093948f2ca87`), enabling real-time cross-device incident continuity while executing AI strictly client-side via **Firebase AI Logic** (`GoogleAIBackend`).

| Feature | Firebase AI Logic Mode | Execution & Privacy Behavior |
| :--- | :--- | :--- |
| **Field Triage Deck** | `InferenceMode.PREFER_ON_DEVICE` | Streams calm step-by-step checklists via Chrome Built-in Gemini Nano when available, seamlessly falling back to Cloud Gemini (`gemini-3.5-flash-lite` via Remote Config). |
| **Offline SOS Phrase Translator** | `InferenceMode.PREFER_ON_DEVICE` | Streams urgent distress translations with phonetic pronunciation and a high-contrast Full-Screen Rescuer Flashcard. |
| **Private ICE Vault Card** | `InferenceMode.ONLY_ON_DEVICE` | Personal medical data stays in `localStorage` (`aegispulse_ice_profile`). If Gemini Nano is unavailable, cloud transmission is strictly blocked unless the user grants explicit one-time consent. |
| **Multimodal Scene Scan** | `InferenceMode.PREFER_IN_CLOUD` | Compresses uploaded or live webcam images client-side on HTML Canvas (max 1024px JPEG `inlineData`) for hazard and medicine label inspection, gracefully switching to offline text guidance when disconnected. |
| **Multi-Incident Responder Brief** | `InferenceMode.ONLY_IN_CLOUD` | Synthesizes synced Android + Web incidents from `/users/{userId}/incidents` into a single paramedic handoff report. |

---

## Shared Firebase Services

- **Firebase AI Logic (`firebase/ai`)**: All inference executes client-side with per-call `getGenerativeModel()` creation inside user-triggered handlers, 25s timeout protection, automatic HTTP 429 retry/fallback (`gemini-3.1-flash-lite`), and real `inferenceSource` + millisecond latency telemetry.
- **Cloud Firestore Offline Persistence**: Initialized with `persistentLocalCache()` targeting `ai-studio-android-aegispul-26816184-e803-4ef5-83cb-093948f2ca87`, displaying `ANDROID` vs `WEB` platform badges and live `Synced` / `Pending Offline Sync` metadata states.
- **Firebase App Check**: Uses `ReCaptchaV3Provider` when `VITE_RECAPTCHA_SITE_KEY` is configured, or automatically activates the Firebase App Check Debug Provider in localhost/preview builds (printing the debug token in DevTools Console without hardcoding secrets).
- **Firebase Remote Config**: Dynamically governs `cloud_fallback_model`, `hybrid_default_mode`, and `long_context_cloud_threshold_chars` with resilient offline defaults.
- **Firebase Auth**: Optional Google Sign-In (`signInWithPopup`) — Triage, Scene Scan, Private ICE Vault, and Hybrid Lab work immediately offline-first without login; only Cloud Firestore Incident Timeline sync requires sign-in.

---

## Local Development

```bash
npm install
npm run dev
```

Open Chrome at `http://localhost:3000`. If App Check enforcement is active in Firebase Console during local testing, open DevTools Console (`F12`), copy the printed App Check debug token, and add it under **Firebase Console → Security → App Check → Apps → AegisPulse Web → Manage debug tokens**.

---

## License

Licensed under the **Apache License 2.0**. See [`LICENSE`](./LICENSE) for details.
