// Road trip: short sentences to read out loud, easy to harder. Tap a word to hear it, ▶ plays the whole sentence.
// Words joined with _ are one tap (il_y_a), so a lone "y" or "a" is never read out by itself.
// tips: what to look out for in this sentence, in the words of the tracks.
window.ROAD_TRIP = [
  { fr: "Bonjour ! Je m'appelle Jiv.", en: "Hello! My name is Jiv.", tips: ["<b>j</b> = “zh”: bonjour, je.", "<b>ou</b> = “oo”: bonjour.", "The last <b>e</b> of m'appelle is silent."] },
  { fr: "J'aime les jeux vidéo.", en: "I love video games.", tips: ["The <b>e</b> of aime is silent: “zhem”.", "<b>les</b> = “lé”, and the s of jeux is silent.", "<b>eu</b> in jeux: “eh” with round lips."] },
  { fr: "Le chat noir boit du lait.", en: "The black cat drinks milk.", tips: ["<b>oi</b> = “wa”: noir, boit.", "Silent ends: cha(t), boi(t), lai(t).", "<b>u</b> in du: “ee” with round lips."] },
  { fr: "Je roule vite sur la route.", en: "I drive fast on the road.", tips: ["<b>ou</b> in roule and route, <b>u</b> in sur.", "The final <b>e</b>s are silent, so you hear the t of vite and route."] },
  { fr: "Il fait beau aujourd'hui.", en: "The weather is nice today.", tips: ["<b>ai</b> = “è”: fait.", "<b>eau</b> and <b>au</b> = “oh”: beau, aujourd'hui.", "The t of fait is silent."] },
  { fr: "Mon ami a un petit chien blanc.", en: "My friend has a little white dog.", tips: ["Liaison: mon‿ami (mo-nami).", "Nose sounds: mon, un, chien, blanc.", "Silent: peti(t), blan(c)."] },
  { fr: "Nous allons au château en voiture.", en: "We're going to the castle by car.", tips: ["Liaison: nous‿allons (nou-zallon).", "<b>au</b>, <b>eau</b> = “oh”.", "<b>oi</b> = “wa”: voiture."] },
  { fr: "Les enfants jouent dans le jardin.", en: "The children play in the garden.", tips: ["Liaison: les‿enfants (lé-zanfan).", "<b>-ent</b> of jouent is silent: “zhoo”.", "Nose sounds: enfants, dans, jardin."] },
  { fr: "Il_y_a trois oiseaux sur le toit.", en: "There are three birds on the roof.", tips: ["Liaison: trois‿oiseaux (trwa-zwazo).", "<b>oi</b> = “wa” three times!", "<b>eau</b> = “oh”, the x is silent."] },
  { fr: "Je voudrais un croissant, s'il_vous_plaît.", en: "I'd like a croissant, please.", tips: ["<b>ou</b> = “oo”: voudrais, vous.", "<b>ai</b> = “è”: voudrais, plaît.", "Nose sounds: un, croissant."] },
  { fr: "Où_est la gare ?", en: "Where is the station?", tips: ["<b>où</b> = “oo”.", "<b>est</b> = “è”: s and t are silent.", "<b>g</b> + a = hard g: gare."] },
  { fr: "Elle mange une pomme rouge.", en: "She is eating a red apple.", tips: ["<b>g</b> + e = “zh”: mange, rouge.", "<b>u</b> + n + e: no nose sound in une.", "Silent e's: elle, mange, pomme, rouge."] },
  { fr: "Le soleil brille, on va à la plage.", en: "The sun is shining, we're going to the beach.", tips: ["<b>eil</b> and <b>ille</b> = a “y” sound.", "<b>ge</b> = “zh”: plage."] },
  { fr: "J'ai faim ! On mange du pain et du fromage ?", en: "I'm hungry! Shall we eat bread and cheese?", tips: ["<b>aim</b> and <b>ain</b> = the nose sound of vin.", "<b>et</b> = “é”, never linked.", "<b>j'ai</b> = “zhé”."] },
  { fr: "Mon frère conduit une voiture bleue.", en: "My brother drives a blue car.", tips: ["<b>è</b> = “e” as in bed: frère.", "<b>eu</b> = round “eh”: bleue (the last e is silent).", "<b>ui</b> in conduit: “wee” with round lips."] },
  { fr: "Attention, il_y_a une banane sur la piste !", en: "Watch out, there's a banana on the track!", tips: ["<b>-tion</b> = “see-on” (nose sound).", "<b>a</b> + n + e: no nose sound in banane.", "<b>u</b> in une, sur."] },
  { fr: "Le petit garçon a deux chats et un lapin.", en: "The little boy has two cats and a rabbit.", tips: ["<b>ç</b> = “s”: garçon.", "Silent: peti(t), deu(x), cha(ts), e(t).", "Nose sounds: garçon, un, lapin."] },
  { fr: "Ce soir, nous mangeons chez nos voisins.", en: "Tonight, we're eating at our neighbours'.", tips: ["<b>ge</b> + o = soft “zh”: mangeons.", "One <b>s</b> between vowels = “z”: voisins.", "Silent: nou(s), che(z), no(s)."] },
  { fr: "C'est la dernière ligne droite !", en: "It's the final straight!", tips: ["<b>gn</b> = “ny”: ligne.", "<b>oi</b> = “wa”: droite.", "<b>è</b> in dernière."] },
  { fr: "Bravo, tu_as gagné la course !", en: "Well done, you won the race!", tips: ["<b>gn</b> = “ny”: gagné.", "<b>u</b> in tu, <b>ou</b> in course.", "<b>é</b> = “ay”: gagné."] },
];
