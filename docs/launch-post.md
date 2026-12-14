# Launch kit (draft, not posted)

Everything here is a draft for the owner to review and publish by hand. Nothing in it has been posted
and nothing has been changed on GitHub or LinkedIn.

## LinkedIn post (English, with an Arabic line)

I just shipped Mawid: a clinic booking app where an AI assistant books, cancels and reschedules visits by
chat, in Arabic and English, and never changes anything until the patient taps Confirm.

Patients use a Flutter app (Android + web), doctors see their day in the same app, and clinic admins run
everything from a Next.js dashboard. You can open the dashboard and the app without installing anything:
https://mawid-web-seven.vercel.app/en
Android APK, code and docs: https://github.com/mahmoudmoo/mawid

What I enjoyed building:

- An AI agent that can only propose: the model's tools create a pending action, and only the patient's tap
  on Confirm turns it into a booking. The model cannot call the confirm endpoint at all
- Double booking made impossible by Postgres itself (an exclusion constraint on doctor + time range), plus
  idempotency keys for flaky mobile connections, with a 10-way race test that must always produce exactly one winner
- Availability computed from working hours, time off and bookings instead of storing slots
- Arabic (RTL) and English in a Flutter app and a Next.js dashboard, with every string checked for parity in CI
- A fake AI provider in every test, so CI never calls a real model, and a threat model with a test per control
- One monorepo, GitHub Actions to Vercel + Neon, nightly reset of the demo data

Stack: NestJS, Next.js, Flutter, PostgreSQL, Gemini function calling, TypeScript, Playwright, GitHub Actions.

موعد: تطبيق حجز عيادات فيه مساعد ذكي بيحجز ويلغي ويعدّل المواعيد بالشات بالعربي والإنجليزي، ومبيغيّرش حاجة غير لما المريض يدوس تأكيد.

#Flutter #NestJS #NextJS #AIAgents #FunctionCalling #Gemini #Arabic #TypeScript

## Media to attach

1. A 20-30 second screen recording of booking by chat, once in Arabic and once in English (best attachment;
   record it against the live app with demo mode on, then also add it to the README, see below).
2. `docs/design/m-agent-en.png` and `docs/design/m-agent-ar.png` - the assistant proposing a booking (approved design).
3. `docs/design/d-overview-en.png` - the clinic dashboard overview (approved design).

Swap the design images for real captures of the live app if you prefer.

## Owner checklist (needs your accounts, not automatable here)

- [ ] Turn on demo mode for the live deployment (`DEMO_MODE=true` in Vercel `mawid-api`, redeploy) so visitors can try it in one tap; see [deploy.md](deploy.md#demo-mode).
- [ ] Record the GIF/video and save it as `docs/media/booking-by-chat.gif`, then replace the TODO comment in the README's "See it" section with the image.
- [ ] Review and edit the post, then publish it; paste the post link into the Linear issue MAW-27 (and the README Author section if you like).
- [ ] GitHub repo settings: description "Clinic booking with an AI agent that books by chat in Arabic and English (NestJS, Next.js, Flutter, Gemini)", website `https://mawid-web-seven.vercel.app`, topics `flutter`, `nestjs`, `nextjs`, `ai-agent`, `function-calling`, `gemini`, `booking`, `arabic`, `typescript`.
- [ ] Pin the repository on your GitHub profile; update the profile README's "Featured projects" so Mawid sits next to DocuBot.
- [ ] LinkedIn: add Mawid under Projects and Featured, with the live link.
- [ ] Repository Security tab: enable "Private vulnerability reporting" (SECURITY.md points to it).
- [ ] Run the "ZAP baseline" workflow once from the Actions tab and triage any medium or higher alert.
