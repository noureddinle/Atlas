// French is the reference dictionary: `ar` and `en` must have exactly this shape.
const fr = {
  meta: {
    title: "Mizan — Encaissez au Maroc, sans paperasse",
    description:
      "Liens de paiement, page de paiement et API pour auto-entrepreneurs et sociétés au Maroc. Un portefeuille en dirhams, des versements vers votre compte bancaire.",
  },
  skip: "Aller au contenu",
  announce: {
    title: "Accès anticipé",
    a: "Marchands",
    b: "Développeurs",
    link: "Rejoindre la liste",
  },
  nav: {
    product: "Produit",
    developers: "Développeurs",
    assistant: "Assistant",
    who: "Pour qui",
    cta: "Rejoindre la liste",
    menu: "Menu",
    language: "Langue",
  },
  hero: {
    badgeNew: "Nouveau",
    badgeText: "Liens de paiement en dirhams",
    lines: ["Encaissez,", "Suivez,", "Versez."],
    highlight: "Au dirham près.",
    sub: "Liens de paiement, page de paiement et API pour auto-entrepreneurs et sociétés au Maroc, sans papiers à imprimer.",
    cta: "Rejoindre l'accès anticipé",
    cta2: "Voir l'API",
  },
  diagram: {
    title: "Chaque paiement, vérifié",
    sources: ["Lien", "Page", "API"],
    checks: ["Identité", "Carte", "3-D Secure", "Grand livre"],
    result: "Portefeuille",
  },
  pillars: [
    {
      icon: "id",
      title: "Sans paperasse",
      text: "Votre identité est vérifiée en ligne. Rien à imprimer, rien à scanner, pas d'agence à visiter.",
    },
    {
      icon: "wallet",
      title: "Un seul portefeuille",
      text: "Liens, page de paiement et API arrivent au même endroit : en attente, disponible, versé.",
    },
    {
      icon: "bank",
      title: "Pensé pour le dirham",
      text: "Cartes marocaines avec 3-D Secure, montants en MAD et versements vers toute banque marocaine.",
    },
  ],
  ticker: [
    "Cartes marocaines",
    "3-D Secure",
    "Dirham · MAD",
    "Français · العربية · English",
    "Webhooks signés",
    "Requêtes idempotentes",
    "Grand livre en partie double",
    "Versements programmés",
  ],
  platform: {
    title: "La plateforme Mizan",
    sample: "Exemple",
    cards: [
      {
        key: "links",
        eyebrow: "Liens de paiement",
        title: "Encaissez sans site web",
        subs: [
          { title: "Partage en un geste", text: "Envoyez le lien sur WhatsApp, Instagram ou par SMS." },
          { title: "Fixe ou réutilisable", text: "Un lien par commande, ou un seul lien pour toute votre boutique." },
        ],
      },
      {
        key: "checkout",
        eyebrow: "Page de paiement",
        title: "Une page à vos couleurs",
        subs: [
          { title: "Trois langues", text: "Français, arabe ou anglais, selon votre client." },
          { title: "3-D Secure inclus", text: "L'authentification forte est gérée pour vous." },
        ],
      },
      {
        key: "wallet",
        eyebrow: "Portefeuille et versements",
        title: "Chaque dirham est suivi",
        subs: [
          { title: "Grand livre en partie double", text: "Chaque mouvement a sa contrepartie. Rien ne se perd." },
          { title: "Versements programmés", text: "Chaque jour, chaque semaine, ou à la demande." },
        ],
      },
      {
        key: "assistant",
        eyebrow: "Assistant",
        title: "Posez une question à votre activité",
        subs: [
          { title: "À l'écrit ou à la voix", text: "En français, en arabe ou en anglais." },
          { title: "Chaque chiffre sourcé", text: "La réponse montre les paiements qui la justifient." },
        ],
      },
    ],
    activity: {
      merchant: "Atelier Zellige",
      handle: "Liens de paiement",
      heading: "Activité récente",
      updated: "Mis à jour il y a 2 minutes",
      filter: "Tous",
      rows: [
        { who: "Salma B.", what: "a payé", ref: "Commande 1042", amount: 125000, time: "2 min", status: "ok" },
        { who: "Youssef A.", what: "a payé", ref: "Commande 1041", amount: 48000, time: "9 min", status: "ok" },
        { who: "Nadia K.", what: "paiement refusé", ref: "Commande 1040", amount: 32000, time: "21 min", status: "fail" },
        { who: "Omar T.", what: "a payé", ref: "Lien boutique", amount: 15000, time: "34 min", status: "ok" },
      ],
    },
    checkout: {
      merchant: "Atelier Zellige",
      order: "Commande n° 1042",
      items: [
        { name: "Plateau en zellige, 30 cm", amount: 95000 },
        { name: "Livraison Casablanca", amount: 30000 },
      ],
      total: "Total",
      card: "4242 4242 4242 4242",
      pay: "Payer",
      secured: "Paiement sécurisé · 3-D Secure",
    },
    wallet: {
      available: "Disponible",
      pending: "En attente",
      auto: "Versement automatique",
      autoMeta: "Chaque lundi",
      account: "Compte bancaire",
      instant: "Notifications de paiement",
      ledger: [
        { label: "Paiement · n° 1042", amount: 125000 },
        { label: "Frais", amount: -3125 },
        { label: "Versement", amount: -100000 },
      ],
    },
    chat: {
      question: "Combien ai-je encaissé ce mois-ci ?",
      answerA: "Vous avez encaissé",
      answerB: "sur 63 paiements.",
      answerC: "sont en attente, disponibles jeudi.",
      source: "Source : 63 paiements · grand livre",
      mic: "Maintenir pour parler",
    },
  },
  facts: {
    title: "Pensé pour le Maroc, dès le départ",
    items: [
      { value: "3", label: "langues sur la page de paiement : français, arabe, anglais" },
      { value: "0", label: "document à scanner pour commencer à encaisser" },
      { value: "1", label: "portefeuille pour tous vos canaux de vente" },
    ],
  },
  dev: {
    eyebrow: "Développeurs",
    title: "Une API fiable, même quand le réseau ne l'est pas",
    sub: "Les coupures arrivent. Mizan est conçu pour qu'un appel répété ne crée jamais un deuxième paiement.",
    points: [
      "Clé d'idempotence sur chaque écriture",
      "Webhooks signés, relancés avec temporisation",
      "Bac à sable qui simule une vraie banque",
      "Erreurs claires, codes stables",
    ],
    request: "Requête",
    response: "Réponse",
    description: "Commande n° 1042",
    footer: "Clés de test à l'ouverture de l'accès anticipé",
  },
  who: {
    title: "Fait pour la façon dont le Maroc travaille",
    featured: [
      {
        name: "Auto-entrepreneurs",
        meta: "Sans site ni société",
        text: "Encaissez avec un simple lien. Pas encore de statut ? Nous vous guidons pour l'obtenir.",
      },
      {
        name: "Sociétés",
        meta: "Équipes et comptabilité",
        text: "Page de paiement, API et versements, avec des rôles pour votre équipe et un historique complet.",
      },
      {
        name: "Développeurs",
        meta: "API et webhooks",
        text: "Clés de test en quelques minutes, une documentation claire et de vrais webhooks dans le bac à sable.",
      },
    ],
    tiles: ["Boutiques Instagram", "Artisans", "Formations", "Agences", "Restaurants", "Freelances"],
  },
  trust: {
    label: "Bon à savoir",
    text: "Mizan est une entreprise technologique, pas une banque. Les paiements seront traités et les fonds détenus par un établissement de paiement partenaire agréé par Bank Al-Maghrib.",
  },
  final: {
    title: "Prêt quand vous l'êtes.",
    highlight: "Rejoignez l'accès anticipé.",
    sub: "Laissez votre e-mail : nous vous contactons dès qu'une place se libère.",
    emailLabel: "Votre adresse e-mail",
    emailPlaceholder: "vous@exemple.ma",
    cta: "Rejoindre la liste",
    demoNotice: "Formulaire de démonstration : aucune adresse n'est envoyée pour l'instant.",
  },
  footer: {
    tagline: "Les paiements, simplement, pour les marchands marocains.",
    columns: [
      { title: "Produit", links: ["Liens de paiement", "Page de paiement", "Portefeuille", "Assistant"] },
      { title: "Développeurs", links: ["API", "Webhooks", "Bac à sable"] },
      { title: "Entreprise", links: ["À propos", "Contact", "Confidentialité"] },
    ],
    rights: "Tous droits réservés.",
  },
};

export type Dict = typeof fr;
export default fr;
