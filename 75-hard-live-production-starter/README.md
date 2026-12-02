# 75.HARD — Daily Grind (production starter)

This is a deployable React + Vite + Supabase starter for the 75 Hard accountability app.

## Included
- Email/password account creation and sign-in
- Create a group and join by invite code
- 75-day progress calendar
- Daily water, workout, reading and diet logging
- Private progress and food photo storage
- Group leaderboard that exposes only completion check-ins
- Row-level security policies in `supabase/schema.sql`

## Important product decisions
- Photos and food notes are private to the uploading account. The storage bucket is private and its RLS policies only allow the owner to read their own files.
- Group members can see display names and daily check-in summaries (completed status and number of standards checked), not private logs, food notes, or photos.
- Invite access is via a shareable code. Anyone who has the code can join; treat it like a private invitation.
- This is an MVP starter. Before a public launch, add email verification, password reset UI, group owner/member management, rate limiting/abuse controls, automated tests, backups, and a review of the RLS policies.

## 1. Create Supabase
1. Go to https://supabase.com and create an account.
2. Create a new project. Save the database password somewhere secure.
3. Open **SQL Editor** in your Supabase project.
4. Open `supabase/schema.sql` from this project, copy all of it, paste into SQL Editor and run.

5. For an existing project that already ran the earlier schema, run `supabase/crew_wall.sql` in SQL Editor to add the Crew Wall tables and access policies.
6. For an existing project, run `supabase/crew_progress.sql` in SQL Editor to enable the per-standard icons and shared water progress. Run this after the base schema for both fresh and existing projects.
7. Go to **Project Settings → API** (or API Keys). Copy the Project URL and the publishable key (or legacy anon key). Never use the `service_role` / secret key in the browser.

## 2. Configure locally
Install Node.js 20 or newer.
1. Extract this ZIP.
2. In the project folder, create a file named `.env` based on `.env.example`.
3. Add:
   - `VITE_SUPABASE_URL=...`
   - `VITE_SUPABASE_ANON_KEY=...`
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open the local URL Vite prints, usually http://localhost:5173.

## 3. Deploy to Vercel
1. Create a free account at https://vercel.com.
2. Create a GitHub account at https://github.com if you do not already have one.
3. Create a new **private** GitHub repository and upload the extracted project files (do not upload `.env`).
4. In Vercel choose **Add New → Project**, import that repository.
5. Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`.
6. In Vercel **Settings → Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the values from Supabase.
7. Deploy. Vercel will provide a temporary `*.vercel.app` URL.

## 4. Supabase authentication settings
In Supabase open **Authentication → URL Configuration**:
- Set Site URL to your Vercel URL.
- Add the Vercel URL to Redirect URLs.
- For a public launch, enable email confirmation and configure an SMTP provider so confirmation emails are delivered reliably.

## 5. Test before inviting friends
Use two separate accounts (for example, your normal browser and a private/incognito window):
- Create a group in account A.
- Copy its invite code and join from account B.
- Log a day and verify the leaderboard updates.
- Upload a progress photo in A; confirm B cannot see it.
- Verify food notes and food photos are not visible to B.
- Test sign-out and sign-in on a second device.

## Current MVP limitations to address before a wider release
- The app currently selects the first group if an account belongs to multiple groups.
- The app's daily task counter and group check-in are a progress summary; strict official 75 Hard validation and automatic challenge resets need a dedicated challenge-state workflow.
- Workout session start/end timestamps and the three-hour separation are not yet captured/validated.
- The prototype's photo uploads are stored securely, but the app should add a photo delete/replace workflow and a retention policy.
- The app uses a basic email/password flow; add password reset, account deletion/export, and better error states.
- Add server-side validation and tests before treating completion badges as authoritative.

## Security notes
- Never put a Supabase service-role key in a Vite `VITE_` variable or any browser code.
- Keep the GitHub repository private while developing.
- Keep the `private-photos` bucket private.
- Re-test the RLS policies whenever tables or storage paths change.
