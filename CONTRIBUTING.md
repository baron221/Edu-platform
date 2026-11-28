# Contributing to EduNationUz

Thanks for your interest! Contributions of all sizes are welcome — bug fixes,
translations (Uzbek / Russian / English), docs and new features.

## Getting set up

1. Fork the repo and clone your fork.
2. `cd edunation && npm install`
3. `cp .env.example .env.local` and fill in at least `DATABASE_URL`,
   `NEXTAUTH_SECRET` and `NEXTAUTH_URL`. Other services (Mux, Stripe, Payme,
   Click, Telegram, Gemini) are only needed for the features that use them.
4. `npx prisma db push` then `npm run db:seed` for demo data.
5. `npm run dev` and open http://localhost:3000.

## Making a change

- Create a branch from `main`: `git checkout -b fix/short-description`.
- Keep pull requests small and focused on one thing.
- Run `npm run lint` and `npm run build` before opening the PR.
- Describe **what** you changed and **why**; add screenshots for UI changes.

## Good first contributions

- Missing or incorrect translations in `src/lib/translations.ts`
- Accessibility improvements (alt text, labels, keyboard navigation)
- Documentation fixes

Look for issues labelled `good first issue`.

## Rules

- Never commit secrets, `.env` files or database files.
- Be respectful — this project is used for teaching beginners.
