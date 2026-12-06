# SiteCraft AI

SiteCraft AI turns a plain-language website brief into an editable React project. It first creates a structured blueprint, then generates the planned files, previews them in the browser, and supports chat-based revisions and ZIP export.

## What it does

1. Captures the website type, intended audience, visual direction, and key sections as a reviewable blueprint.
2. Plans a small React file tree and generates the files through the configured AI provider.
3. Shows generation progress and runs the result in Sandpack for editing and preview.
4. Lets the user revise the project by chat, export it as a ZIP, or publish a preview within the running app.

## Technology

- React, Vite, Tailwind CSS, Sandpack
- Node.js, Express, MongoDB Atlas
- Coarena Model API or Google Gemini through the Vercel AI SDK

## Requirements

- Node.js 20.19 or newer and npm
- A MongoDB connection for account and project storage. MongoDB Atlas offers a free cluster with limited capacity; see its current limits before relying on it.
- A Coarena API key for the default free-tier model, or a Gemini API key when using the direct Gemini provider. Free model availability and quotas can change.

## Run locally on Windows

From the project folder in PowerShell, create local settings files only if you do not already have them:

```powershell
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (!(Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
```

Fill in `MONGODB_URI`, `COARENA_API_KEY`, and `JWT_SECRET` in `server/.env`. The Coarena key is read only by the server. Do not put it in a `VITE_` variable or commit either `.env` file.

In one terminal:

```powershell
cd server
npm ci
npm run dev
```

In a second terminal:

```powershell
cd client
npm ci
npm run dev
```

Open the Vite URL shown in the client terminal. The API health check is at `http://localhost:3000/api/health`; it reports the selected AI provider and whether its key is configured without exposing secrets.

If the API starts before setup is complete, health checks still work. Registration and saved projects require the corresponding database settings. Website generation defaults to Coarena; set `COARENA_API_KEY` in `server/.env`. The default model is `deepseek-v4-1-flash-1017`; set `COARENA_MODEL` to another model available to your account if needed. To use Gemini directly, set `AI_PROVIDER=gemini` and configure `GEMINI_API_KEY` and `GEMINI_MODEL` instead.

## Free-tier notes

Coarena's free models have daily usage allowances and may be unavailable or change. Coarena states that API requests and replies are stored and may be used in datasets it licenses, so use fictional content for testing and do not submit private or sensitive information. See [Coarena's Model API terms](https://coarena.ai/terms). MongoDB Atlas Free clusters have storage and feature limits. This project does not require a paid hosting provider for local development.

To conserve free-tier requests, SiteCraft generates at most five files per project, sends model calls one at a time, and does not automatically repeat failed calls. A new project uses up to six model requests (one plan plus up to five files); chat revisions use additional requests. Provider limits can still pause generation. SiteCraft shows the provider's retry time when available and blocks retrying until then. It never switches to a paid model or enables billing automatically. Check your active limits in [Coarena's Model API page](https://coarena.ai/account/api).

## Source and attribution

This project is based on [SiteSphere by alibahja](https://github.com/alibahja/SiteSphere), used under the MIT License. The original license and copyright notice are retained in [LICENSE](LICENSE), and the inherited Git history is preserved. SiteCraft-specific work includes the Coarena and Gemini provider options, structured website blueprint, free-tier-friendly generation settings, health diagnostics, setup guidance, and product identity. See [NOTICE.md](NOTICE.md).

## Current limits

- Free model limits or provider availability can prevent or slow generation; check the error shown in the builder and selected provider's usage page.
- Account and project storage require a working MongoDB connection.
- “Publish” creates a shareable route served by this app; it is not a separate hosted deployment service.
- Review generated code before using it in a public or production site.
