import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Privacy policy · Drivn',
  description: 'What Drivn stores, who it is shared with and how to delete it.',
}

const UPDATED = 'December 29, 2026'
const CONTACT = 'vithusan.business@gmail.com'

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-8 text-base font-semibold text-foreground">{children}</h2>
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-[14px] leading-relaxed text-foreground/80">
      <Link href="/" className="text-[12px] text-muted-foreground hover:text-foreground">← Drivn</Link>
      <h1 className="mt-4 text-2xl font-semibold text-foreground">Privacy policy</h1>
      <p className="mt-1 text-[12px] text-muted-foreground">Last updated {UPDATED}</p>

      <p className="mt-6">
        Drivn is a planner that helps you follow through on what you planned. This page says what Drivn keeps
        about you, why, who else sees it and how to delete it. Drivn is run from Ontario, Canada, and follows
        Canada&apos;s privacy law (PIPEDA).
      </p>

      <H>What Drivn stores</H>
      <ul className="mt-2 list-disc pl-5 space-y-1">
        <li>Your account: email address, name, profile picture and username, from your sign-in.</li>
        <li>What you put in: tasks, habits, events, commitments, evening check-ins (energy, focus, motivation and a note), focus sessions and goals.</li>
        <li>Settings: reminder times, work hours, which sections you show, and an AI key if you add your own (stored encrypted).</li>
        <li>Friends: who you connect with, and the activity you choose to share with them.</li>
        <li>Devices: a push notification address for each device where you turn reminders on.</li>
      </ul>

      <H>Why</H>
      <p className="mt-2">
        Only to run Drivn for you: show your plan, send the reminders you asked for, suggest your next step and
        share progress with friends you connect with. Drivn doesn&apos;t sell your data or use it for advertising.
      </p>

      <H>Who else handles it</H>
      <ul className="mt-2 list-disc pl-5 space-y-1">
        <li><strong>Supabase</strong> stores your data and runs sign-in.</li>
        <li><strong>Vercel</strong> hosts the app.</li>
        <li><strong>AI services</strong> (Groq, and the provider of any key you add) receive the task and calendar text needed when you use an AI feature, such as Next Best Action or task scanning.</li>
        <li><strong>PostHog</strong> counts which screens and features are used. Text on the page is masked, and money or health details are never sent to it.</li>
        <li><strong>Sentry</strong> records app errors, with text on the page masked, so they can be fixed.</li>
        <li><strong>Spotify</strong>, only if you connect it for focus music.</li>
      </ul>
      <p className="mt-2">
        Some of these companies store data outside Canada, including in the United States.
      </p>

      <H>Your choices</H>
      <ul className="mt-2 list-disc pl-5 space-y-1">
        <li>Turn reminders, friend sharing and each section on or off in Profile.</li>
        <li>Delete your account in Profile. That removes your account and everything in it straight away.</li>
        <li>Ask for a copy of your data, or a correction, by email.</li>
      </ul>

      <H>Money</H>
      <p className="mt-2">
        Money is off until you turn it on and agree to what it stores: the purchases, amounts, merchants, categories,
        budgets, income and statement files you add. Drivn never connects to your bank. Apple Pay purchases arrive
        from a Shortcut on your iPhone using a private key that only lets it add purchases. Money data is never sent
        to analytics or AI services, and friends never see it. You can delete all of it from the Money page.
      </p>

      <H>Health sections</H>
      <p className="mt-2">
        Body and Food are coming later. Before they collect anything, Drivn will ask for your separate consent, and
        this page will be updated first.
      </p>

      <H>Security and breaches</H>
      <p className="mt-2">
        Every table is locked so that each account reads only its own rows, apart from what you choose to share with friends. If a breach ever puts your information
        at real risk, you will be told, and it will be reported to the Office of the Privacy Commissioner of Canada.
      </p>

      <H>Contact</H>
      <p className="mt-2">
        Questions or requests: <a className="underline underline-offset-2" href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        You can also contact the Office of the Privacy Commissioner of Canada.
      </p>
    </main>
  )
}
