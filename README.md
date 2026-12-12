<p align="center">
  <img src="docs/banner.png" alt="Orbit: keep your friends in orbit. One photo a day, one game a day, and plans that actually happen." width="100%">
</p>

<p align="center">
  <a href="https://orbit-delhi.expo.app"><b>Open in your browser</b></a> ·
  <a href="https://github.com/PrakharTomar/Orbit/releases/latest/download/orbit.apk"><b>Download for Android</b></a> ·
  <a href="https://orbit-delhi.expo.app/privacy.html">Privacy policy</a> ·
  <a href="https://github.com/PrakharTomar/Orbit/issues">Report a problem</a>
</p>

<p align="center">
  <img alt="Android and web" src="https://img.shields.io/badge/Android%20%2B%20web-free-3DDC97?style=flat-square">
  <img alt="Latest version" src="https://img.shields.io/github/v/release/PrakharTomar/Orbit?style=flat-square&label=latest&color=6B4EFF">
  <img alt="Checks" src="https://img.shields.io/github/actions/workflow/status/PrakharTomar/Orbit/checks.yml?branch=main&style=flat-square&label=checks">
  <img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-FFD23F?style=flat-square">
  <img alt="Made in Delhi" src="https://img.shields.io/badge/made%20in-Delhi-FF5FA2?style=flat-square">
</p>

---

## Why Orbit?

Every friend group has a WhatsApp group where plans go to die. Someone says "we should meet this week", ten people react, nobody decides, and three months pass.

Orbit is a small, private space for one friend group (up to 15 people) that gives you a reason to show up every day and a way to turn "we should meet" into an actual plan:

- **One photo a day.** Everyone posts what their day looks like. Your streak keeps you honest.
- **One game a day.** A quick group game, picked at 8 am, that takes a minute to play.
- **Plans that actually happen.** See who's free when, find a place in the middle by metro, and split the bill after.

No public profiles, no followers, no feed of strangers. Just your people.

## A look inside

<p align="center">
  <img src="docs/screenshots/today.png" width="19%" alt="Today: your daily photo, who's out right now, and today's three things">
  <img src="docs/screenshots/chat.png" width="19%" alt="Chat: plans, finished games and messages in one place">
  <img src="docs/screenshots/plans.png" width="19%" alt="Plans: when is everyone free, and where to meet">
  <img src="docs/screenshots/play.png" width="19%" alt="Play: the game of the day and who has played">
  <img src="docs/screenshots/us.png" width="19%" alt="Us: the weekly leaderboard, streaks and Group Wrapped">
</p>
<p align="center">
  <sub><b>Today</b> · your tile and who's out right now &nbsp;·&nbsp; <b>Chat</b> · plans and games in the chat &nbsp;·&nbsp; <b>Plans</b> · who's free, and where to meet &nbsp;·&nbsp; <b>Play</b> · the game of the day &nbsp;·&nbsp; <b>Us</b> · points, streaks and Wrapped</sub>
</p>

<p align="center">
  <img src="docs/screenshots/widget.png" width="60%" alt="The home-screen widget: your streak, who has posted today, and the week">
  <br><sub><b>Home-screen widget</b> · your streak and who has posted today, without opening the app</sub>
</p>

<sub>All screenshots use Orbit's demo group. Riya, Kabir, Zoya, Dev and Ishaan are made-up friends.</sub>

## What's in it

| Feature | What it does |
|---|---|
| 📸 **Daily photo** | Post your tile once a day. Streaks, a weekly collage made from everyone's photos, and "1 month ago today" memories. |
| ❓ **Daily question** | 359 light questions, one a day, so a group sees each one only once a year. Your answers power the *How Well Do You Know Me* game. |
| 🎲 **Game of the day** | 9 daily games: Color Hunt, Photo Bingo, Most Likely To, Caption It, Same Shot, Two Truths and a Lie, Hum It, Whose Photo? and How Well Do You Know Me. Plus weekly Alphabet Hunt and Secret Mission. |
| 🎉 **Party games** | 12 live games to play together: Spy Among Us, Draw & Guess, Bluff, Mind Meld, Emoji Charades, Never Have I Ever and more. |
| 📍 **Plans** | A weekly captain, a "when are you free?" grid, *meet in the middle* by Delhi Metro, polls, and bill splitting with UPI. |
| 🫂 **Drop-ins and check-ins** | "I'm at Hauz Khas, come!" or "Would love some company", sent only to the friends you pick. |
| 💬 **Chat** | Messages, photos, voice notes, polls, reactions, replies, pinned messages and search. |
| 🏆 **Points and Wrapped** | Weekly points, a small shop to spend them in, and a monthly *Group Wrapped* card to share. |
| 📱 **Everywhere** | Android app with a home-screen widget and notifications, or the full app in any browser, including iPhone. English and Hinglish. |

## Get it

- **Android:** [download the latest APK](https://github.com/PrakharTomar/Orbit/releases/latest/download/orbit.apk) and open it. Orbit isn't on the Play Store yet, so Android will ask you to allow installing from your browser, and may show an "unknown app" warning. That's normal for any app installed from outside the Play Store. Every APK is listed on the [Releases page](https://github.com/PrakharTomar/Orbit/releases), built by GitHub from this code.
- **iPhone or laptop:** use it in the browser at **[orbit-delhi.expo.app](https://orbit-delhi.expo.app)**. On iPhone, Safari's Share → *Add to Home Screen* makes it feel like an app.
- **Updates** arrive inside the app: everyday changes download quietly and show a *Restart* card with what's new; new app versions show an *Update now* card.

> Orbit is letting people in a few at a time. If it's full when you sign up, you'll see a waiting-list screen and can join as soon as there's room.

## Your data and privacy

Orbit is a personal project, so here is plainly what it does with your data. The full version is in the [privacy policy](https://orbit-delhi.expo.app/privacy.html), and because Orbit is open source you can check every word of it in the code.

- **What's collected:** your Google name and email (to sign you in), and what you add in your group: photos, messages, voice notes, answers and plans, plus your birthday and metro stations if you choose to add them. Also simple usage counts (how often and how long you open each tab, never what's on screen) and crash reports without your messages or photos. No contacts, no location tracking, no ads, no third-party analytics.
- **Who can see it:** only the people in your group. Every request is checked by the database itself ([row-level security](supabase/migrations)), so even a modified app can't read another group's data. Those rules are covered by automated tests. Orbit's developer can access stored data only to run and fix the app.
- **Where it lives:** on [Supabase](https://supabase.com) servers in Mumbai, India. Photos are private (no public links) and limited to small JPEGs.
- **How long:** daily photos are deleted after about two to four weeks, once they're in the group's weekly collage. Chat photos, voice notes and collages are deleted after a year.
- **What it is not:** chats are **not end-to-end encrypted**. They're stored securely and only your group can see them through the app, but like most apps (Instagram, Discord), the server can technically read them. Please don't use Orbit for anything truly secret.
- **Leaving:** Settings → *Delete my account* removes your profile, sign-in and most of what you shared. Messages you sent in a group chat stay there for the group, without your name.

## How it's built

```mermaid
flowchart LR
  A["📱 Android app<br/>(React Native + Expo)"] -- sign in, data, live chat --> S[("Supabase<br/>Postgres + Auth + Storage<br/>Mumbai")]
  W["🌐 Web app<br/>(same code)"] --> S
  S -- notifications --> F["Expo Push / Firebase"]
  F --> A
  G["GitHub Actions"] -- builds APKs, runs checks,<br/>ships updates --> A
  G -- deploys --> W
```

- **App:** React Native with [Expo](https://expo.dev) (SDK 58) and TypeScript. One codebase for Android and the web.
- **Backend:** [Supabase](https://supabase.com): Postgres, Google sign-in, file storage and realtime. Game rules, points and permissions live in the database ([`supabase/migrations`](supabase/migrations)), so the server, not the phone, decides what's allowed.
- **Updates:** everyday changes ship as over-the-air updates; new app versions are built and signed by [GitHub Actions](.github/workflows) and published on [Releases](https://github.com/PrakharTomar/Orbit/releases).
- **Runs on free tiers.** Nightly clean-up keeps storage small, and a user limit keeps it within the free plans.

### Quality checks

- **646 database checks** in 30 test suites ([`supabase/tests`](supabase/tests)) cover permissions, games, points, plans and clean-up, run on every change.
- **Android emulator tests** ([`.github/widget-test`](.github/widget-test)) tap through real flows (chat, games, the widget, updates, the app tour) and measure smoothness before risky changes ship.
- **Checks on every push:** type-checking, and a check that every request the app makes matches the live database.

## About

Orbit started as a side project to keep my own friend group in touch, and grew from there. It's built by **[Prakhar Tomar](https://github.com/PrakharTomar)** in Delhi, with [Claude](https://www.anthropic.com/claude) (Anthropic's AI) as a pair programmer, which is why many commits list it as a co-author.

Found a bug or have an idea? [Open an issue](https://github.com/PrakharTomar/Orbit/issues), or send feedback from inside the app (Settings → *Send feedback*).

## Run it yourself

Orbit is open source, so you can run your own copy.

```bash
git clone https://github.com/PrakharTomar/Orbit.git
cd Orbit
npm ci
EXPO_PUBLIC_SAMPLE_APP=1 npx expo start   # opens with the demo group, no account needed
```

To run it with your own backend, create a free [Supabase](https://supabase.com) project, apply the SQL files in [`supabase/migrations`](supabase/migrations) in order, and put your project's URL and publishable key in [`src/config.ts`](src/config.ts). The database tests run with `node supabase/tests/run.mjs`.

## Contributing

Ideas, bug reports and pull requests are welcome. For anything bigger than a small fix, please [open an issue](https://github.com/PrakharTomar/Orbit/issues) first so we can talk it through. A few house rules live in [`AGENTS.md`](AGENTS.md): every user-facing change gets a line in `public/release-notes.json`, and new features get a step in the app tour.

## Licence

Orbit is open source under the [MIT licence](LICENSE): you're free to use, copy, change and share the code. The Orbit name and logo identify this project, so if you publish your own version, please give it a different name.
