# نور القرآن — project rules from the owner

- Reply to the owner in Egyptian Arabic.
- Secrets and API keys live only in the admin dashboard (Integrations), encrypted on the server.
  Never put values in Netlify or in the repository, and never ask for them in chat.
- No AI icons or AI wording anywhere in the product.
- **iOS app builds: always the iOS 27 SDK or newer, preferably the newest available (Xcode 27+).**
  The iOS CI workflow enforces this; keep it when changing the workflow. See `docs/APP.md`.
- **Before designing, ask about the Apple Design skill.** When the owner asks for a new screen, a feature with a
  visual side or a redesign, ask once, before any design work: «تحب أعمل التصميم بمهارة Apple Design؟ آه / لا».
  - Yes → follow "Apple Design rules" below. No → don't use them, and don't ask again for that request.
  - Don't ask for bug fixes, small edits or work with no visual side.
  - Before opening a sub-session for such work, ask the owner yourself and put the answer in its first message.

## Apple Design rules (only when the owner said yes)

The app's existing identity and the owner's words come first. These rules are for the interface around the
mushaf only: never change the Quran text itself (script, font, diacritics, spacing) because of them.

- **Before drawing:** one job per screen, 4–6 colours, one distinctive element with everything around it quiet.
  Calm background; real photos rather than illustrations.
- **Touch:** respond on press (scale 0.97 in 100 ms). Dragging is 1:1 from the grab point. Every animation can be
  interrupted and continues from where it is; never lock touch.
- **Motion:** springs without bounce (damping 1, response 0.3–0.4 s); bounce (about 0.8) only after a flick. On
  release keep the velocity and settle on the snap point nearest the projected position: `(v/1000)*d/(1-d)`,
  `d = 0.998`. Progressive resistance at the edges. Leave by the way it came in. Animate `transform` and `opacity` only.
- **Glass:** floating elements only (bar, tabs, sheet, floating player), not cards or content, and never glass on
  glass. Blur 20–40, fill 60–80%. On Android prefer a solid bar.
- **Type and size:** interface text 17, never below 11, and it grows with the device setting. Touch targets 44×44,
  contrast 4.5:1, one or two prominent buttons per screen.
- **Arabic:** never change letter spacing. Mirror back/forward arrows and steps; don't mirror photos, logos or
  numbers. Test the swipe direction right to left.
- **Haptics and sound:** important moments only, at the same instant as the motion, never interrupting a recitation.
- **Wording:** a button says what it will do, an error says how to fix it, an empty screen suggests the next step.
- **Before handing over:** reduced motion and reduced transparency, screen-reader names for icons, light and dark,
  dragging really tried; say plainly what was tested and what was not.

Full motion reference: https://github.com/emilkowalski/skills/blob/main/skills/apple-design/SKILL.md
