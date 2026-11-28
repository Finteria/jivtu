// Grand Prix des Sons: the tracks, cup by cup, in the order to drive them.
// To add a track: write apps/sons/decks/<id>.js, copy a track folder (apps/sons/<id>/index.html), add it here and to
// DECKS in sw.js. Then scripts/test.sh (and tools/make-audio.sh for its words).
//   cup:     which cup it belongs to (CUPS below)
//   icon:    an emoji; colors: [from, to] behind it
window.CUPS = [
  { id: "vowels", title: "Vowel Cup", icon: "🍋", note: "The sounds of a, e, i, o, u and their teams." },
  { id: "nose", title: "Nose Cup", icon: "👃", note: "The famous nose sounds: an, on, in." },
  { id: "silent", title: "Silent Cup", icon: "🤫", note: "Letters you see but don't say, and when they wake up." },
  { id: "letters", title: "Letter Cup", icon: "🔠", note: "Consonants that change, and letter teams." },
];

window.TRACKS = [
  { id: "ou-u", cup: "vowels", icon: "🐺", colors: ["#7aa2ff", "#2f4fc4"] },
  { id: "oi", cup: "vowels", icon: "👑", colors: ["#ffd36b", "#e08a1e"] },
  { id: "o-eau-eu", cup: "vowels", icon: "🏰", colors: ["#5be0b3", "#1c8a66"] },
  { id: "e-accents", cup: "vowels", icon: "☕", colors: ["#ffb26b", "#c2541f"] },
  { id: "an-on", cup: "nose", icon: "🌉", colors: ["#c3a6ff", "#6440c4"] },
  { id: "in-un", cup: "nose", icon: "🍇", colors: ["#ff8fab", "#a52a5e"] },
  { id: "muettes", cup: "silent", icon: "🤫", colors: ["#9fb3c8", "#3d5166"] },
  { id: "careful", cup: "silent", icon: "⚠️", colors: ["#ffe066", "#d49a00"] },
  { id: "liaison", cup: "silent", icon: "🔗", colors: ["#6ee7f9", "#0e7490"] },
  { id: "c-g-s", cup: "letters", icon: "🔧", colors: ["#a3e635", "#4d7c0f"] },
  { id: "ch-gn", cup: "letters", icon: "⛰️", colors: ["#f9a8d4", "#9d174d"] },
];

// The other things in the app, after the cups
window.EXTRAS = [
  { id: "road-trip", title: "Road Trip", tagline: "Read real sentences out loud. Tap any word to hear it, then record yourself.", icon: "🚗", colors: ["#fb7185", "#be123c"] },
  { id: "pit-stop", title: "Pit Stop", tagline: "Your mistakes from every track, until you get each one right twice in a row.", icon: "🔧", colors: ["#fbbf24", "#b45309"] },
  { id: "guide", title: "Sound Guide", tagline: "Every French sound on one page, with words to tap and hear.", icon: "📖", colors: ["#94a3b8", "#334155"] },
  { id: "garage", title: "Garage", tagline: "Pick your driver and paint. Coins from races unlock new ones.", icon: "🏁", colors: ["#e5e7eb", "#4b5563"] },
];
