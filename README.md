# DEALFLOW: The Creator Relations Studio

Glowleaf creator-outreach automation (MESA Term 2 mid-term). A brand manager uploads one Excel workbook; DEALFLOW validates it, emails every creator, interprets replies, negotiates fees inside hard limits, escalates what needs a human, and sends one summary.

- Live app: https://dealflow-one-pi.vercel.app
- Proof Run (every rule in the brief, one click): open the "Proof Run" tab in the app, or https://dealflow-one-pi.vercel.app/api/proof
- Health and wiring status: https://dealflow-one-pi.vercel.app/api/health
- Application, setup and run instructions: dealflow/README.md
- Assumptions, conflicts and unverified items: dealflow/docs/ASSUMPTIONS_AND_RISKS.md
- API reference: dealflow/docs/API.md
- Environment variables (Neon, OpenRouter, Resend): dealflow/docs/ENVIRONMENT.md
- Demo script: dealflow/docs/DEMO_SCRIPT.md

Tests live in dealflow/tests. Run them with: cd dealflow, npm install, npm test.

Vercel note: the project Root Directory is dealflow.
