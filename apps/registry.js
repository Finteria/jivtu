// Jiv's app store: every app, in the order shown. To add an app, make its folder in apps/<id>/ and add it here.
//   status: "live" (opens) or "soon" (shown greyed out, as a teaser)
window.APPS = [
  {
    id: "sons",
    status: "live",
    title: "Grand Prix des Sons",
    tagline: "French pronunciation & reading. Race through ou, oi, nose sounds, silent letters and more.",
    icon: "🏎️",
    colors: ["#ff4d5e", "#7c1d2b"],
    path: "apps/sons/",
    tag: "Pronunciation & reading",
  },
  {
    id: "mots",
    status: "soon",
    title: "Word Rally",
    tagline: "Your first 500 French words, one pit stop at a time.",
    icon: "🗺️",
    colors: ["#3d8bff", "#1e3a8a"],
    tag: "Vocabulary",
  },
  {
    id: "dialogues",
    status: "soon",
    title: "Café Talk",
    tagline: "Order a croissant, ask the way, make friends: real conversations.",
    icon: "☕",
    colors: ["#22c55e", "#14532d"],
    tag: "Speaking",
  },
];
