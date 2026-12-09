# Atlas landing page

The Atlas marketing site, built with [Astro](https://astro.build), React islands,
Tailwind CSS v4 and [Motion](https://motion.dev) (the library formerly called Framer Motion).

## Run it

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # static site in dist/
npm run preview  # serve the built site
```

Requires Node 22.23.4 or newer (Astro 7 needs it). Check with `node -v`.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/content/en.ts` | **All the copy.** Edit text here. Values in `[SQUARE BRACKETS]` are placeholders. |
| `src/styles/global.css` | Design tokens (colours, fonts, type scale), shared utilities, scroll-reveal styles. |
| `src/pages/index.astro` | The page: the order of the sections. |
| `src/components/sections/` | One file per section (Hero, Account, OpenAccount, Numbers, …). |
| `src/components/motion/` | React components that animate (see below). |
| `src/components/ui/` | Small shared pieces: panel, caption, field, icons. |
| `src/assets/` | The two mountain images. Astro optimises them at build time. |

## Look

- **Font:** Figtree (bundled, variable). Headings use weight 480, between regular and medium.
  IBM Plex Sans Arabic is bundled for Arabic text.
- **Colours:** a cool near-white page (`#FBFCFD`), slate headings (`#272735`), muted slate
  body text (`#535461`), cool grey panels (`#F1F2F6`) and one accent, cedar green (`#0F4839`).
  All of them are tokens at the top of `src/styles/global.css`.

## Motion

| Effect | Where | How |
| --- | --- | --- |
| Sections fade up on scroll | any element with `data-reveal` | CSS + one small script in `Base.astro` |
| Hero text entrance | `Hero.astro` | CSS (`.rise`) |
| Hero photo drift and zoom | `motion/ParallaxImage.tsx` | Motion `useScroll` + `useTransform` |
| Three sheets rise in turn | `motion/StepsStage.tsx` | Motion, linked to scroll position |
| Numbers count up | `motion/CountUp.tsx` | Motion `animate` + `useInView` |
| Chat messages appear in sequence | `motion/ChatDemo.tsx` | Motion variants with stagger |
| Navigation expands into a panel on hover | `motion/NavBar.tsx` | Motion `AnimatePresence`, height animated to `auto` |
| Footer revealed under the page | `Footer.astro` | CSS `position: sticky` on large screens |

Everything respects the visitor's "reduce motion" setting.

## Adding Skiper UI components

The project is already set up for shadcn (`components.json`, the `@/` alias and
`src/lib/utils.ts`), which is what Skiper UI installs through. From this folder:

```bash
npx shadcn@latest add @skiper-ui/skiper17   # example: the sticky card stack
```

The component lands in `src/components/`. Use it inside an `.astro` file as a React
island, for example `<StickyCard002 client:visible cards={cards} />`.

Notes:

- Skiper components are written for Next.js. Remove any `next/image` or `next/link`
  imports (use plain `<img>` and `<a>`), and you can delete the `"use client"` line.
- Some components need extra packages (GSAP, Lenis). The CLI installs them.
- The free tier requires attribution to Skiper UI; Pro components need a licence.

## Before going live

- Replace every `[PLACEHOLDER]` in `src/content/en.ts`.
- Set the real demo and login URLs in `links` at the bottom of `src/content/en.ts`.
- Connect the early-access form in `sections/Closing.astro` to your waitlist endpoint.
  Right now it only validates the email and shows a message.
- Confirm you have the right to use the mountain photo commercially, and replace it
  with a higher-resolution original if you have one (the current file is 1080 px wide).
- Create the pages the footer links point to (About, Contact, Terms, Privacy, …).
- French and Arabic: copy `src/content/en.ts` to `fr.ts` and `ar.ts`, translate, and add
  `src/pages/fr/index.astro` and `src/pages/ar/index.astro`. Arabic also needs
  `dir="rtl"` on `<html>` and a pass over the layout.
