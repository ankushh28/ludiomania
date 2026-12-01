import Link from 'next/link';
import { SITE } from '@/lib/site';
import { SiteFooter } from '@/components/SiteFooter';
import { GUIDES } from '@/lib/guides';

/** Left side of the landing page, next to the sign-in card. Server component: part of the HTML that search engines read. */
export function Hero() {
  return (
    <div className="space-y-5">
      <p className="inline-block rounded-full bg-white/60 px-3 py-1 text-xs font-bold uppercase tracking-widest dark:bg-white/10">Free online Ludo</p>
      <h1 className="text-4xl font-black leading-tight sm:text-5xl">
        <span className="block bg-gradient-to-r from-indigo-500 via-fuchsia-500 to-orange-400 bg-clip-text text-transparent">Play Ludo Online Free</span>
        <span className="mt-1 block text-2xl font-extrabold opacity-90 sm:text-3xl">{SITE.tagline}</span>
      </h1>
      <p className="max-w-xl text-lg opacity-85">
        Play the classic board game with friends or the computer. Create a private room in one tap, jump into a quick match, climb the
        leaderboard and win tournaments. No download needed: it works right in your phone or computer browser.
      </p>
      <ul className="flex flex-wrap gap-2 text-sm font-semibold">
        {['100% free to play', 'No real-money gambling', 'Fair server-side dice', '2, 3 or 4 players'].map((t) => (
          <li key={t} className="rounded-full border border-white/40 bg-white/50 px-3 py-1 dark:border-white/10 dark:bg-white/10">✓ {t}</li>
        ))}
      </ul>
    </div>
  );
}

const FEATURES = [
  ['👥', 'Play with friends', 'Create a private room and share the 5-letter code. Friends join in seconds, and you can invite people from your friends list.'],
  ['⚡', 'Quick match', 'Jump in and get seated with other players. If a seat stays empty, a bot fills it so the game never waits.'],
  ['🤖', 'Practice against the computer', 'Start instantly against bots at your own pace to learn the rules and try Master mode.'],
  ['🏆', 'Tournaments', 'Enter knockout tournaments with coin prizes. Brackets, byes and prizes are handled automatically.'],
  ['🎟️', 'Seasons and rewards', 'Earn season XP, spin the lucky wheel, finish daily missions and unlock achievements and exclusive looks.'],
  ['🎨', 'Make it yours', 'Collect board themes, dice skins, token styles and avatar frames with coins you earn in the game.'],
  ['🛡️', 'Fair play you can trust', 'Every dice roll is made on our server with a cryptographically secure random generator. Nobody, including us, can steer it.'],
  ['📱', 'Built for phones', 'Portrait and landscape layouts, reconnect after a dropped signal, and a timer that plays for you if you step away.'],
] as const;

const STEPS = [
  ['Roll a 6 to start', 'All four of your tokens begin in the yard. You need a 6 to bring one out onto the track.'],
  ['Race around the board', 'Move the token you choose by the number you rolled. A 6, a capture or a token reaching home gives you another turn.'],
  ['Capture opponents', 'Land exactly on an opponent’s token to send it back to its yard. Start squares and star squares are safe.'],
  ['Get all four home', 'Reach the centre with an exact roll. The first player to bring all four tokens home wins, and the others keep racing for second and third.'],
] as const;

export const FAQ = [
  ['Is Ludomania free?', 'Yes. Playing is free. Coins and diamonds are in-game items you earn by playing; they have no cash value and cannot be bought or sold for money.'],
  ['Is this a gambling or real-money game?', 'No. There is no betting, no deposits and no cash prizes. Tournament prizes are in-game coins only.'],
  ['What is Master mode?', 'In Master mode a player must capture at least one opponent token before any of their tokens may enter the home column. It makes games longer and more tactical.'],
  ['Do I need to install an app?', 'No. Open ludomania.in in any modern browser on your phone or computer and play. A mobile app is planned.'],
  ['What happens if my internet drops?', 'Your seat is kept for about a minute while you reconnect. If you do not come back, the computer takes your turns and then your seat is released.'],
  ['How do you stop cheating?', 'The game rules and dice run on our server, not on your device, so a modified page cannot change a roll or an illegal move. You can also report players, and moderators can act on reports.'],
] as const;

/** Everything below the hero. */
export function LandingSections() {
  return (
    <>
      <section aria-labelledby="features" className="mt-20">
        <h2 id="features" className="mb-6 text-center text-3xl font-extrabold">Everything you need for game night</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(([icon, title, text]) => (
            <article key={title} className="glass space-y-2 p-5">
              <div className="text-3xl" aria-hidden>{icon}</div>
              <h3 className="font-bold">{title}</h3>
              <p className="text-sm opacity-80">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="how" className="mt-20">
        <h2 id="how" className="mb-6 text-center text-3xl font-extrabold">How to play Ludo</h2>
        <ol className="grid gap-4 md:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="glass relative space-y-2 p-5 pt-8">
              <span className="absolute -top-4 left-5 grid h-9 w-9 place-items-center rounded-full bg-gradient-to-r from-indigo-500 to-pink-500 font-black text-white shadow">{i + 1}</span>
              <h3 className="font-bold">{title}</h3>
              <p className="text-sm opacity-80">{text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-center text-sm opacity-75">Rolling three sixes in a row loses your turn. If no move is possible, the turn passes.</p>
      </section>

      <section aria-labelledby="learn" className="mt-20">
        <h2 id="learn" className="mb-6 text-center text-3xl font-extrabold">Learn Ludo</h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <Link href={`/${g.slug}`} className="glass block h-full space-y-1 p-5 transition hover:-translate-y-1">
                <h3 className="font-bold">{g.title}</h3>
                <p className="text-sm opacity-80">{g.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="faq" className="mx-auto mt-20 max-w-3xl">
        <h2 id="faq" className="mb-6 text-center text-3xl font-extrabold">Questions</h2>
        <div className="space-y-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="glass group p-4">
              <summary className="cursor-pointer list-none font-bold">{q}</summary>
              <p className="mt-2 text-sm opacity-85">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="glass mt-20 space-y-4 p-8 text-center">
        <h2 className="text-3xl font-extrabold">Ready to roll?</h2>
        <p className="opacity-80">Create a free guest game in one tap, no sign-up needed.</p>
        <a href="#play" className="btn">Play now</a>
        <p className="text-xs opacity-60">Questions? <Link className="underline" href="/contact">Contact us</Link> at {SITE.supportEmail}</p>
      </section>
      <SiteFooter />
    </>
  );
}
