# Resume Reviewer and ATS Optimizer

A resume review dashboard combining the existing transparent 100-point, rule-based ATS rubric with optional Gemini AI analysis. The app preserves PDF, DOCX and TXT uploads, local progress snapshots, resume previews, printing, sample resumes and live rule-based scoring.

## Run the application

Requirements: Node.js 20 or newer and a Gemini API key.

In PowerShell, from this project folder:

```powershell
npm install
Copy-Item .env.example .env
```

Add your key to `.env` as `GEMINI_API_KEY=...`, then start the backend and frontend together:

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). The Express server serves the website and its `/api/analyze` endpoint, so no separate frontend server or API proxy is required. For automatic backend restarts while developing, use `npm run dev`.

Run the automated backend checks with:

```powershell
npm test
```

Never commit `.env` or share its API key. `.gitignore` excludes it. The `.env.example` file contains placeholders only.

## Deploy to Vercel

The frontend is in the root `public/` directory, configured as Vercel's output directory for static assets. `api/analyze.js` and `api/health.js` are Vercel Node function entrypoints that forward requests to the existing Express app and preserve `POST /api/analyze` and `GET /api/health`. `vercel.json` sets a 60-second function limit for analysis; the backend's own overall timeout remains 45 seconds.

Import this repository into Vercel and add `GEMINI_API_KEY` under **Project Settings → Environment Variables**. Optionally set `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` there; otherwise the existing defaults are used. Do not upload or commit `.env`. Redeploy after changing environment variables. The Vercel plan must allow the configured function duration.

Local development remains unchanged: `npm start` loads the same Express app and serves the files from `public/` on `http://localhost:3000`.

## How AI analysis works

The browser extracts text from uploaded files using the existing PDF.js and Mammoth readers, or uses pasted resume text. Selecting **Analyze with Gemini** sends the resume text, selected target role, and optional job description over the same-origin API to the Express backend. The backend validates the request and uses the official `@google/genai` SDK. Its default primary model is the stable `gemini-3.8-flash`; after at most one retry (1-second delay) or any primary failure, it falls back to `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` in `.env` to change them. The primary phase is capped at 24 seconds, the fallback gets its own 20-second timeout, and the backend has a 45-second overall timeout. The browser request timeout is 50 seconds. The key is read from the backend environment and is never placed in frontend code or returned to the browser.

Provider failures are logged with the HTTP status, safe provider message, and sanitized response details. API-key-like values, credentials, email/phone values, and the submitted resume/job description are redacted. The API returns a similarly sanitized reason so the AI panel can show why a request failed without exposing secrets.

Gemini returns role relevance, strengths and weaknesses, separate technical and soft-skills assessments, missing or unevidenced skills, project/experience and language feedback, section suggestions, a professional summary, bullet rewrites, prompts for verifiable achievement details and (when a job description is provided) a requirements match report and relevant keywords. The prompt requires the model not to invent facts; missing details should use placeholders or be identified as not evidenced. Review all suggestions and only add details that are true.

Resume and job-description text is sent to Google for the requested analysis. The application does not store it on the backend. The existing progress dashboard stores only score snapshots in browser local storage.

## Scores and dashboards

The original rule-based ATS rubric remains separate and unchanged:

- Action verbs: 20 points
- Measurable results: 25 points
- Clarity: 20 points
- Structure: 15 points
- Keywords: 20 points

Rule-based results and rewrites appear in Overview, Bullets and ATS and keywords. AI role/job-description scores and written feedback appear in the AI analysis tab; they are not added into the rule-based score.

Other preserved dashboards: Polish, Classic/Modern resume preview with print/save as PDF, and Progress snapshots. The local rewrite tool uses bracketed placeholders where facts are missing.

## Files

- `server.js` — Express API, request validation, Gemini SDK integration, response normalization, timeout handling, and static frontend routes.
- `api/analyze.js`, `api/health.js` — Vercel function entrypoints for the existing Express API routes.
- `vercel.json` — Vercel function duration configuration.
- `public/` — Static frontend entry page, JavaScript, and stylesheet served by Vercel and Express.
- `package.json` / `package-lock.json` — Node scripts and backend dependencies.
- `.env.example` — Environment variable template; copy it to `.env` and set your key.
- `.gitignore` — Excludes environment secrets and installed dependencies.
- `test/server.test.js` — Backend tests for serving the UI, request validation, report handling and safe error responses.
- `public/index.html`, `public/app.js`, `public/extras.js`, `public/style.css` — Existing frontend, extended with the AI analysis section, request/loading/error UI and report display.
- `README.md` — Setup and usage instructions.

PDF.js and Mammoth are still loaded from their existing CDNs, so internet access is required for PDF/DOCX extraction.
