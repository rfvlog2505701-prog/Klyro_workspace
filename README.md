# Klyro — Command Workspace

A mobile-first, ChatGPT-inspired command workspace with file, image and video hosting through the supplied DropLink API.

## Included

- Chat-style home screen inspired by the supplied reference screenshot
- Responsive mobile and desktop layouts
- Command input and local command guide
- `/host file`, `/host image`, `/host video`
- File picker and attachment preview
- Server-side DropLink API proxy (the API key is never sent to browser JavaScript)
- Admin login with an HTTP-only signed session cookie
- Upload history saved locally in the current browser
- Light/dark appearance, voice-to-text where supported, service health check
- Temporary command session; no persistent shell or 24/7 worker

## Deploy to Vercel

1. Upload the contents of this folder to a GitHub repository.
2. Import the repository in Vercel.
3. Use the default static deployment settings (Framework Preset: Other, Build Command: blank, Output Directory: `.`).
4. Add these Environment Variables in **Vercel → Project → Settings → Environment Variables**:

   - `DROPLINK_API_KEY` — your DropLink API key
   - `ADMIN_PASSWORD` — choose a new admin password (do not reuse a password posted in a chat or source code)
   - `SESSION_SECRET` — a long random secret, preferably 32+ random bytes

5. Redeploy after adding the variables.
6. Open the site, choose **Admin access**, and sign in. Then use the hosting buttons or commands.

Do not put real secrets in `src/app.js`, `index.html`, a `NEXT_PUBLIC_` variable, or a public GitHub repository. The previous API key was included in a chat message; consider rotating it before production use.

## Commands

- `/help` or `/docs` — show command guide
- `/host file` — upload an arbitrary file
- `/host image` — upload an image
- `/host video` — upload a video
- `/status` — check DropLink `/health`
- `/history` — open browser-local upload history
- `/theme` — switch light/dark appearance
- `/clear` — clear the current chat session
- `/logout` — lock admin access

You can also attach a file using the **+** button and then enter a hosting command.

## Upload size limitation

DropLink may accept files up to 1 GB, but this build proxies uploads through a Vercel Function. Vercel's standard Function request body limit is 4.5 MB, so this version deliberately caps individual files at about 4 MB. The provider's 1 GB limit does not override Vercel's smaller inbound request limit.

For larger files, use a separate streaming upload backend (for example, a small Node/Python service on a host that supports streaming request bodies) and keep the DropLink key on that backend. A Pro Vercel project can opt into a 20 MiB request body beta under specific settings, but that still does not support 1 GB uploads. Do not put the DropLink API key in the browser to bypass this limit; every visitor could extract and misuse it.

## Scope and security notes

- No arbitrary Linux shell or Python execution is implemented.
- No always-on or 24/7 process is implemented; the requested persistent-hosting feature has been removed.
- Admin login is required before uploads. Set a fresh password and secret in Vercel.
- Upload history is stored in localStorage on the browser. Clearing browser data removes that local list; it does not delete files from DropLink.
- Admin session expires after 12 hours. Use `/logout` or the Admin access menu to lock it sooner.
- The Vercel route checks the Admin session and forwards the incoming multipart stream to DropLink without parsing the file into a browser-visible API key.

## Local checks

This project uses native browser JavaScript and Vercel Node.js functions. Run `npm run check` to syntax-check the JavaScript files. To test the API routes locally, use the Vercel CLI and set the three environment variables in a local `.env` file (never commit it).
