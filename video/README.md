# Demo film

- [`skrip.json`](skrip.json): the eight narration lines, as captioned (`sari`) and how terms are spoken (`sebut`).
- [`tangkap/tangkap.mjs`](tangkap/tangkap.mjs): the capture. It pressed the real demo path once on the live site on
  2 December 2026 (UTC); [`tangkap/log.json`](tangkap/log.json) holds what each press returned. The numbers the narration
  says (305 bytes of readings, a 2,025-byte envelope) are from that run, not from the README's first run (307 and 2,027).
- [`tangkap/tmpl.py`](tangkap/tmpl.py) writes `index.tmpl`: every scene is a screenshot of the live site from that run.
- Rendered from commit `7d872a6` of this folder. The site gained two buttons after the film was made ("Make the relay lie" and
  "Break X25519"); the film does not show them, and nothing it shows has changed.
- [`transkrip.json`](transkrip.json): the narration transcribed by two Whisper models and compared with the script.
- The narration is an AI clone of my own voice (ElevenLabs), labelled on the end card.
