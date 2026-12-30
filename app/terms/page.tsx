import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Terms of Service · Drivn',
  description: 'The rules for using Drivn during its free beta.',
}

const UPDATED = 'December 30, 2026'
const CONTACT = 'vithusan.business@gmail.com'

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-8 text-base font-semibold text-foreground">{children}</h2>
}

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-[14px] leading-relaxed text-foreground/80">
      <Link href="/" className="text-[12px] text-muted-foreground hover:text-foreground">← Drivn</Link>
      <h1 className="mt-4 text-2xl font-semibold text-foreground">Terms of Service</h1>
      <p className="mt-1 text-[12px] text-muted-foreground">Last updated {UPDATED}</p>

      <p className="mt-6">
        These terms cover your use of Drivn at getdrivn.app. By creating an account or signing in, you agree to them.
        If you don&apos;t agree, please don&apos;t use Drivn. How Drivn handles your information is in the{' '}
        <Link href="/privacy" className="underline underline-offset-2">Privacy policy</Link>.
      </p>

      <H>A free beta</H>
      <p className="mt-2">
        Drivn is in a free beta. Features can change, move or stop while it&apos;s being built, and it may sometimes be
        slow or unavailable. If paid plans start, you&apos;ll be told before anything is charged, and nothing you use for
        free today will start charging you without your say.
      </p>

      <H>Your account</H>
      <ul className="mt-2 list-disc pl-5 space-y-1">
        <li>You need to be at least 16 to use Drivn.</li>
        <li>Keep your sign-in to yourself. You&apos;re responsible for what happens in your account.</li>
        <li>You can delete your account at any time from Profile, which removes your data as the Privacy policy describes.</li>
      </ul>

      <H>Your content</H>
      <p className="mt-2">
        What you put into Drivn stays yours. You let Drivn store and process it only to run the app for you, for example
        to show your plan, send reminders you asked for and show friends what you chose to share.
      </p>

      <H>Fair use</H>
      <p className="mt-2">Please don&apos;t:</p>
      <ul className="mt-2 list-disc pl-5 space-y-1">
        <li>use Drivn to harass, spam or harm anyone, or to break the law;</li>
        <li>try to reach other people&apos;s data, get around its security, or overload it;</li>
        <li>copy, resell or scrape Drivn, or use it to build a copy.</li>
      </ul>
      <p className="mt-2">Accounts that do these things can be suspended or removed.</p>

      <H>Suggestions, money and health</H>
      <p className="mt-2">
        Drivn&apos;s plans, AI suggestions, budgets and reminders are there to help you follow through. They can be wrong,
        and they aren&apos;t financial, medical or professional advice. Check anything important yourself before you act on it.
      </p>

      <H>No guarantees</H>
      <p className="mt-2">
        Drivn is provided as it is, without promises that it will always work or never lose data. Keep your own copy of
        anything you can&apos;t afford to lose. As far as the law allows, Drivn isn&apos;t liable for indirect or follow-on
        losses from using it, and its total liability to you is limited to what you paid for it in the last 12 months,
        which during the free beta is nothing.
      </p>

      <H>Changes</H>
      <p className="mt-2">
        These terms can change as Drivn grows. When they change in a way that matters, the date above changes and you&apos;ll
        see a notice in the app before the new terms apply.
      </p>

      <H>Law</H>
      <p className="mt-2">These terms follow the laws of Ontario and the federal laws of Canada that apply there.</p>

      <H>Contact</H>
      <p className="mt-2">
        Questions: <a className="underline underline-offset-2" href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </main>
  )
}
