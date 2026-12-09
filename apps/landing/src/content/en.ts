/**
 * All English copy for the landing page lives here.
 * To add French or Arabic, copy this file to fr.ts / ar.ts, translate the
 * values and pass that object to the page instead.
 *
 * Text in [SQUARE BRACKETS] is a placeholder that still needs a real value.
 */
export const copy = {
  meta: {
    title: 'Atlas: the business account for Moroccan companies',
    description:
      'Open a business account online, get paid by card, set money aside in pots and pay any RIB.',
  },

  nav: {
    menuLabel: 'Product',
    // Shown in the panel that opens when the navigation expands.
    menu: [
      { title: 'Business account', body: 'A dirham account with its own RIB.', href: '#account' },
      { title: 'Card payments', body: 'Visa, Mastercard and CMI, straight to your balance.', href: '#account' },
      { title: 'Pots', body: 'Set money aside for tax, salaries and rent.', href: '#account' },
      { title: 'Payouts', body: 'Pay any Moroccan RIB and save recipients.', href: '#account' },
      { title: 'Virtual cards', body: 'Cards that spend from your Atlas balance.', href: '#account' },
      { title: 'Assistant', body: 'Ask about your money in plain words.', href: '#assistant' },
    ],
    links: [
      { label: 'Security', href: '#security' },
      { label: 'Pricing', href: '#pricing' },
      { label: 'Questions', href: '#faq' },
    ],
    promo: {
      title: 'Open your account in 10 minutes',
      body: 'Entirely online. No branch visit, no paper forms.',
      cta: 'Get early access',
    },
    login: 'Log in',
    cta: 'Get early access',
  },

  hero: {
    eyebrow: 'Early access · Morocco',
    title: "Solid ground for your company's money.",
    body: 'Atlas is the business account for Moroccan companies. Open it online, get paid by card, set money aside in pots and pay any RIB.',
    cta: 'Get early access',
    demo: 'Launch demo',
    imageAlt: 'Snow-covered mountain summit under a deep green sky',
  },

  facts: [
    {
      icon: 'pin',
      title: 'Built in Casablanca',
      body: 'Designed and engineered in Morocco, for Moroccan companies.',
    },
    {
      icon: 'card',
      title: 'Made for dirhams',
      body: 'Balances in MAD, transfers by RIB, cards by CMI, Visa and Mastercard.',
    },
    {
      icon: 'globe',
      title: 'Arabic, French and English',
      body: 'Use Atlas in the language your company works in.',
    },
  ],

  disclosure:
    'Atlas is a financial technology company, not a bank. Accounts and payment services will be provided by [LICENSED PARTNER NAME], a payment institution authorised by Bank Al-Maghrib.',

  account: {
    title: 'One account for the whole money side of your business.',
    body: 'Atlas brings your balance, payments, pots, payouts and cards into one place, so you stop switching between a bank portal, a payment gateway and a spreadsheet.',
    main: {
      title: 'A dirham account with its own RIB',
      body: 'Hold your balance, see every movement as it happens, and share your RIB to get paid by transfer.',
      balanceLabel: 'Available balance',
      balance: 'MAD 248,300.00',
    },
    cards: {
      paid: {
        title: 'Card payments, straight to your balance',
        body: 'Accept Visa, Mastercard and CMI cards online. Each payment lands in your Atlas balance.',
      },
      pots: {
        title: 'Set money aside before you spend it',
        body: 'Create pots for tax, salaries or rent and move money between them in a tap.',
      },
      payout: {
        title: 'Pay any RIB',
        body: 'Send money to any Moroccan bank account and save the recipients you pay often.',
      },
      cards: {
        title: 'Virtual cards for your spending',
        body: 'Issue virtual cards that spend directly from your Atlas balance.',
      },
    },
  },

  open: {
    eyebrow: 'Open an account',
    title: 'Open your business account in 10 minutes.',
    body: 'Entirely online, from your laptop or phone. No branch visit, no paper forms and no appointment.',
    cta: 'Get early access',
    steps: [
      {
        n: '01',
        title: 'Tell us about your company',
        body: "Add your company's legal details and who runs it.",
      },
      { n: '02', title: 'Verify your identity', body: 'Confirm who you are digitally, in a few taps.' },
      {
        n: '03',
        title: 'Start getting paid',
        body: 'Get your RIB, share it and accept your first payment.',
      },
    ],
  },

  numbers: [
    { value: 10, unit: 'min', body: 'to open your business account online.' },
    { value: 0, unit: '', body: 'branch visits, paper forms or appointments.' },
    {
      value: 5,
      unit: 'in 1',
      body: 'your balance, card payments, pots, payouts and cards in one account.',
    },
  ],

  assistant: {
    eyebrow: 'Assistant',
    title: 'Ask about your money in plain words.',
    body: 'The Atlas assistant answers from your own account: balances, payments, pots and payouts. When a question goes beyond your data, it can look things up on the web.',
    tryLabel: 'Try asking',
    examples: [
      'How much did we receive by card this week?',
      'Which pot is closest to its target?',
      'What did we pay our suppliers in November?',
    ],
  },

  who: {
    eyebrow: "Who it's for",
    title: 'Built for the way Moroccan companies run.',
    body: 'Whether you registered last week or run a team of fifty, Atlas fits how you get paid and how you pay.',
    rows: [
      {
        title: 'New companies',
        body: 'Just registered? Open your account online and get your RIB without a branch visit.',
      },
      {
        title: 'Shops and online sellers',
        body: 'Take card payments by Visa, Mastercard and CMI, and see each one land in your balance.',
      },
      {
        title: 'Agencies and services',
        body: 'Put your RIB on every invoice, and set tax and salaries aside in pots as you get paid.',
      },
      {
        title: 'Growing teams',
        body: 'Give each kind of spending its own virtual card and keep every payout in one place.',
      },
    ],
  },

  security: {
    title: 'Protected by design. Clear about how.',
    body: 'No fine print. Here is who can open an account, what you see as money moves, and how each payment is handled.',
    items: {
      verified: {
        title: 'Every business is verified',
        body: 'Each company and its legal representative is checked before an account opens.',
      },
      activity: {
        title: 'Every movement, as it happens',
        body: 'Payments, payouts and pot transfers appear the moment they happen, so nothing moves without you seeing it.',
      },
      once: {
        title: 'No payment runs twice',
        body: 'Each payment and payout is processed once, so a retry or a dropped connection never charges or sends it again.',
      },
    },
  },

  pricing: {
    eyebrow: 'Pricing',
    title: 'One plan. Everything included.',
    plan: 'Early access',
    price: '[PRICE] MAD',
    period: 'per month, excl. VAT',
    note: 'Card payments: [FEE]% per transaction. No setup fee.',
    cta: 'Get early access',
    includes: [
      'Business account in dirhams with its own RIB',
      'Card payments by Visa, Mastercard and CMI',
      'Pots for tax, salaries and rent',
      'Payouts to any Moroccan RIB',
      'Virtual cards',
      'The Atlas assistant',
    ],
  },

  faq: {
    title: 'Questions, answered plainly.',
    body: 'Something else on your mind? Write to us at [CONTACT EMAIL].',
    items: [
      {
        q: 'Is Atlas a bank?',
        a: 'No. Atlas is a financial technology company. Accounts and payment services will be provided by [LICENSED PARTNER NAME], a licensed payment institution.',
      },
      {
        q: 'Who can open an account?',
        a: 'Companies registered in Morocco: [LEGAL FORMS YOU ACCEPT].',
      },
      {
        q: 'How long does opening take?',
        a: 'About 10 minutes, entirely online. You add your company details, confirm your identity and receive your RIB.',
      },
      {
        q: 'What does it cost?',
        a: '[PRICE] MAD per month, plus [FEE]% on card payments. There is no setup fee.',
      },
      {
        q: 'Can I try Atlas first?',
        a: 'Yes. Launch the demo to explore a sample account before you sign up.',
      },
      {
        q: 'When will my account be ready?',
        a: 'Atlas is opening in early access. Join the list and we will email you as soon as your account can be opened.',
      },
    ],
  },

  closing: {
    title: "Put your company's money on solid ground.",
    body: 'Atlas is opening in early access to Moroccan companies. Join the list and try the demo today.',
    emailLabel: 'Work email',
    emailPlaceholder: 'you@company.ma',
    cta: 'Get early access',
    demo: 'Or launch the demo',
  },

  footer: {
    blurb:
      'The business account for Moroccan companies. Open it online, get paid by card and pay any RIB.',
    cta: 'Get early access',
    columns: [
      {
        title: 'Product',
        links: [
          { label: 'Business account', href: '#account' },
          { label: 'Card payments', href: '#account' },
          { label: 'Pots', href: '#account' },
          { label: 'Payouts', href: '#account' },
          { label: 'Virtual cards', href: '#account' },
          { label: 'Assistant', href: '#assistant' },
          { label: 'Pricing', href: '#pricing' },
        ],
      },
      {
        title: 'Company',
        links: [
          { label: 'About', href: '#' },
          { label: 'Security', href: '#security' },
          { label: 'Contact', href: '#' },
        ],
      },
      {
        title: 'Resources',
        links: [
          { label: 'Launch demo', href: '#' },
          { label: 'Open an account', href: '#open' },
          { label: 'Questions', href: '#faq' },
          { label: 'Help centre', href: '#' },
          { label: 'Log in', href: '#' },
        ],
      },
      {
        title: 'Legal',
        links: [
          { label: 'Terms of service', href: '#' },
          { label: 'Privacy policy', href: '#' },
          { label: 'Cookies', href: '#' },
          { label: 'Legal notice', href: '#' },
        ],
      },
    ],
    copyright: '© 2026 Atlas · [COMPANY LEGAL NAME], Casablanca',
  },
} as const;

export type Copy = typeof copy;

/** Links that need a real destination before launch. */
export const links = {
  demo: '#', // TODO: URL of the demo account
  login: '#', // TODO: URL of the dashboard login
  earlyAccess: '#early-access',
};
