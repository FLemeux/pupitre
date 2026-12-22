// Pupitre — moteur musical (accords, transposition, ChordPro, import).
// Même logique que l'appli Android (music/Chords.kt et music/ChordPro.kt).
'use strict';

const Notes = {
  LETTERS: 'CDEFGAB',
  NATURAL: [0, 2, 4, 5, 7, 9, 11],
  FR: ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
  mod12: x => ((x % 12) + 12) % 12,
  accSymbol: a => ({ 2: '♯♯', 1: '♯', [-1]: '♭', [-2]: '♭♭' }[a] || ''),
  accAscii: a => ({ 2: '##', 1: '#', [-1]: 'b', [-2]: 'bb' }[a] || ''),
  name(letter, acc, french) {
    return (french ? Notes.FR[letter] : Notes.LETTERS[letter]) + Notes.accSymbol(acc);
  },
  SHARPS: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]],
  FLATS: [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]],
  /** mode : 0 auto, 1 dièses, 2 bémols */
  spell(pc, mode) {
    const p = Notes.mod12(pc);
    const flat = mode === 1 ? false : mode === 2 ? true : [1, 3, 8, 10].includes(p);
    return flat ? Notes.FLATS[p] : Notes.SHARPS[p];
  },
};

const CHORD_RE = /^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/;
const QUALITY_RE = /^(?:maj|Maj|MAJ|min|dim|aug|sus|add|alt|m|M|Δ|°|ø|\+|-|[0-9]|#|b|♯|♭|\(|\)|\/|,)*$/;
const accOf = s => (s === '#' || s === '♯') ? 1 : (s === 'b' || s === '♭') ? -1 : 0;

class Chord {
  constructor(letter, acc, quality, bassLetter = -1, bassAcc = 0) {
    Object.assign(this, { letter, acc, quality, bassLetter, bassAcc });
  }
  get rootPc() { return Notes.mod12(Notes.NATURAL[this.letter] + this.acc); }
  get hasBass() { return this.bassLetter >= 0; }
  get bassPc() { return Notes.mod12(Notes.NATURAL[this.bassLetter] + this.bassAcc); }
  transpose(n, mode) {
    if (n === 0 && mode === 0) return this;
    const [l, a] = Notes.spell(this.rootPc + n, mode);
    const [bl, ba] = this.hasBass ? Notes.spell(this.bassPc + n, mode) : [-1, 0];
    return new Chord(l, a, this.quality, bl, ba);
  }
  display(french = false) {
    return Notes.name(this.letter, this.acc, french) + Chord.prettyQuality(this.quality) +
      (this.hasBass ? '/' + Notes.name(this.bassLetter, this.bassAcc, french) : '');
  }
  static prettyQuality(q) { return q.replace(/b(?=\d)/g, '♭').replace(/#/g, '♯'); }
  static parse(raw) {
    const s = (raw || '').trim();
    if (!s) return null;
    const m = CHORD_RE.exec(s);
    if (!m) return null;
    if (!QUALITY_RE.test(m[3])) return null;
    return new Chord(Notes.LETTERS.indexOf(m[1]), accOf(m[2]), m[3].replace(/♯/g, '#').replace(/♭/g, 'b'),
      m[4] ? Notes.LETTERS.indexOf(m[4]) : -1, accOf(m[5] || ''));
  }
}

// ---------- Dictionnaire des accords ----------
function q(nameFr, degrees, semis, text) {
  return { nameFr, degrees: degrees.split(' '), semis: semis.split(' ').map(Number), explanation: text, known: true };
}
const QUALITIES = {
  '': q('majeur', '1 3 5', '0 4 7', "Accord parfait majeur : fondamentale, tierce majeure (4 demi-tons au-dessus) et quinte juste (7 demi-tons). Couleur claire et stable."),
  'm': q('mineur', '1 b3 5', '0 3 7', "Accord parfait mineur : la tierce descend d'un demi-ton (tierce mineure, 3 demi-tons). Couleur plus sombre."),
  '5': q('quinte (power chord)', '1 5', '0 7', "« Power chord » : fondamentale et quinte, sans tierce, donc ni majeur ni mineur. Au piano, on ajoute souvent l'octave."),
  '6': q('sixte', '1 3 5 6', '0 4 7 9', "Accord majeur avec une sixte ajoutée (9 demi-tons au-dessus de la fondamentale). Son rétro, chanson ou jazz manouche. C6 a les mêmes notes que Am7."),
  'm6': q('mineur sixte', '1 b3 5 6', '0 3 7 9', "Accord mineur avec une sixte majeure ajoutée. Couleur mélancolique et un peu mystérieuse (bossa, tango, jazz)."),
  '7': q('septième (de dominante)', '1 3 5 b7', '0 4 7 10', "Accord majeur + septième mineure (10 demi-tons). Tension qui « appelle » l'accord situé une quinte plus bas : G7 → C."),
  'maj7': q('septième majeure', '1 3 5 7', '0 4 7 11', "Accord majeur + septième majeure (un demi-ton sous l'octave). Son doux et rêveur. À ne pas confondre avec le 7 tout court."),
  'm7': q('mineur septième', '1 b3 5 b7', '0 3 7 10', "Accord mineur + septième mineure. Très courant, sonorité douce et ouverte."),
  'mmaj7': q('mineur septième majeure', '1 b3 5 7', '0 3 7 11', "Mineur avec septième majeure : tension dramatique, typique d'une descente Am → Am(maj7) → Am7 → Am6."),
  'dim': q('diminué', '1 b3 b5', '0 3 6', "Deux tierces mineures empilées. Son instable, accord de passage : il glisse souvent vers l'accord un demi-ton au-dessus (C♯dim → Dm)."),
  'dim7': q('diminué septième', '1 b3 b5 bb7', '0 3 6 9', "Trois tierces mineures empilées : l'octave est coupée en 4 parts égales. Cdim7, E♭dim7, G♭dim7 et Adim7 utilisent les mêmes touches ! Grand classique des accords de passage."),
  'm7b5': q('demi-diminué', '1 b3 b5 b7', '0 3 6 10', "Noté aussi ø. Accord diminué + septième mineure. Bm7♭5 a les mêmes notes que Dm6. On le trouve souvent dans la cadence mineure Bø → E7 → Am."),
  'aug': q('augmenté', '1 3 #5', '0 4 8', "Deux tierces majeures empilées : l'octave est coupée en 3. Caug, Eaug et G♯aug ont les mêmes touches. Son flottant, souvent de passage (C → Caug → F)."),
  '7#5': q('septième quinte augmentée', '1 3 #5 b7', '0 4 8 10', "Septième de dominante avec la quinte montée d'un demi-ton : encore plus de tension vers l'accord suivant."),
  '7b5': q('septième quinte diminuée', '1 3 b5 b7', '0 4 6 10', "Septième de dominante avec la quinte baissée : couleur jazz, un peu étrange."),
  'sus2': q('suspendu 2', '1 2 5', '0 2 7', "Sur les sites de guitare, il est souvent noté simplement « 2 » (B♭2, C2). La tierce est remplacée par la seconde : ni majeur ni mineur, son ouvert et aérien."),
  'sus4': q('suspendu 4', '1 4 5', '0 5 7', "Noté aussi « sus » ou « 4 » (D4). La tierce est remplacée par la quarte. Cette tension se résout souvent vers l'accord normal (Dsus4 → D) : la quarte descend sur la tierce."),
  '7sus4': q('septième suspendue', '1 4 5 b7', '0 5 7 10', "sus4 + septième mineure. Typique juste avant le 7 « normal » : G7sus4 → G7 → C."),
  '9sus4': q('neuvième suspendue', '1 4 5 b7 9', '0 5 7 10 14', "7sus4 + neuvième. Son soul ou gospel. Astuce : G9sus4 ≈ F majeur avec Sol à la basse (F/G)."),
  'add9': q('neuvième ajoutée', '1 3 5 9', '0 4 7 14', "Accord majeur + neuvième (la seconde, une octave plus haut), sans septième. Son brillant, très pop."),
  'add2': q('seconde ajoutée', '1 2 3 5', '0 2 4 7', "Comme add9, mais la seconde est jouée serrée contre la fondamentale (frottement entre 2 et 3)."),
  'madd9': q('mineur neuvième ajoutée', '1 b3 5 9', '0 3 7 14', "Mineur + neuvième, sans septième : mélancolique et lumineux à la fois."),
  '6/9': q('sixte-neuvième', '1 3 5 6 9', '0 4 7 9 14', "Majeur + sixte + neuvième : accord de fin typique en jazz, très stable."),
  '9': q('neuvième (de dominante)', '1 3 5 b7 9', '0 4 7 10 14', "Septième de dominante + neuvième. Au piano, on omet souvent la quinte."),
  'maj9': q('neuvième majeure', '1 3 5 7 9', '0 4 7 11 14', "Septième majeure + neuvième : très doux, typique de la bossa et de la soul."),
  'm9': q('mineur neuvième', '1 b3 5 b7 9', '0 3 7 10 14', "Mineur septième + neuvième : son feutré, soul ou jazz."),
  '7b9': q('septième neuvième mineure', '1 3 5 b7 b9', '0 4 7 10 13', "Septième + neuvième mineure : très tendu, couleur espagnole ou jazz. Il se résout volontiers vers un accord mineur (E7♭9 → Am)."),
  '7#9': q('septième neuvième augmentée', '1 3 5 b7 #9', '0 4 7 10 15', "L'accord « Hendrix » : la tierce majeure et la neuvième augmentée (sonnant comme une tierce mineure) se frottent. Blues et rock."),
  '11': q('onzième', '1 5 b7 9 11', '0 7 10 14 17', "7 + 9 + 11, généralement sans la tierce (elle frotterait avec la 11). Souvent équivalent à l'accord majeur un ton plus bas posé sur la basse : C11 ≈ B♭/C."),
  'm11': q('mineur onzième', '1 b3 5 b7 9 11', '0 3 7 10 14 17', "Mineur 7 + 9 + 11 : son très ouvert (funk, jazz modal)."),
  '13': q('treizième', '1 3 5 b7 9 13', '0 4 7 10 14 21', "Septième + neuvième + treizième (la 11 est omise). Au piano, la basse fondamentale et 3 – 7 – 13 à la main droite suffisent."),
  '7#11': q('septième onzième augmentée', '1 3 5 b7 #11', '0 4 7 10 18', "Septième + onzième augmentée : couleur lydienne, jazz."),
  'add11': q('onzième ajoutée', '1 3 5 11', '0 4 7 17', "Majeur + onzième (la quarte, une octave plus haut), sans septième."),
  'maj7#5': q('septième majeure quinte augmentée', '1 3 #5 7', '0 4 8 11', "Septième majeure avec quinte augmentée : couleur très moderne, mystérieuse."),
};
const ALIASES = {
  'sus': 'sus4', '4': 'sus4', '2': 'sus2', '69': '6/9', 'add9/6': '6/9',
  'aug7': '7#5', '7aug': '7#5', '7+5': '7#5', '7+': '7#5', '7-5': '7b5', 'm7-5': 'm7b5',
  'mM7': 'mmaj7', 'mmaj': 'mmaj7', 'm/maj7': 'mmaj7', 'm/M7': 'mmaj7',
  '7sus': '7sus4', 'sus7': '7sus4', '7/4': '7sus4', '9sus': '9sus4',
  '2sus': 'sus2', '7dim': 'dim7', 'dim/7': 'dim7', 'dim5': 'dim', 'o': 'dim', 'o7': 'dim7',
  'madd2': 'madd9', 'm2': 'madd9', '7-9': '7b9', '7+9': '7#9', '7+11': '7#11',
  'augmaj7': 'maj7#5', 'maj7+5': 'maj7#5', 'add4': 'add11', '6add9': '6/9',
};

const ChordDictionary = {
  normalize(q0) {
    let s = q0.replace(/[() ,]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b')
      .replace('Δ7', 'maj7').replace('Δ', 'maj7').replace('°7', 'dim7').replace('°', 'dim')
      .replace('ø7', 'm7b5').replace('ø', 'm7b5');
    if (s.startsWith('min')) s = 'm' + s.slice(3);
    else if (s.startsWith('mi')) s = 'm' + s.slice(2);
    if (s.startsWith('-')) s = 'm' + s.slice(1);
    if (s.length >= 3 && s.slice(0, 3).toLowerCase() === 'maj') s = 'maj' + s.slice(3);
    else if (s.startsWith('M')) s = 'maj' + s.slice(1);
    else if (s.startsWith('ma') && s.length > 2 && /\d/.test(s[2])) s = 'maj' + s.slice(2);
    if (s === 'maj') s = '';
    if (s.startsWith('+')) s = 'aug' + s.slice(1);
    if (s === 'aug7') s = '7#5';
    if (s === 'augmaj7') s = 'maj7#5';
    return ALIASES[s] ?? s;
  },
  info(quality) {
    const n = ChordDictionary.normalize(quality);
    if (QUALITIES[n]) return QUALITIES[n];
    const base = n.startsWith('m') && !n.startsWith('maj') ? QUALITIES.m
      : n.startsWith('dim') ? QUALITIES.dim : n.startsWith('aug') ? QUALITIES.aug
      : n.includes('sus2') ? QUALITIES.sus2 : n.includes('sus') ? QUALITIES.sus4 : QUALITIES[''];
    return {
      nameFr: `« ${quality} » (pas encore dans le dictionnaire)`, degrees: base.degrees, semis: base.semis, known: false,
      explanation: `Je ne connais pas encore ce symbole : le clavier montre la triade de base (${base.nameFr}).`,
    };
  },
  tones(chord) {
    const qi = ChordDictionary.info(chord.quality);
    return qi.degrees.map((deg, i) => {
      const semi = qi.semis[i];
      const num = parseInt(deg.replace(/\D/g, ''), 10);
      const letter = (chord.letter + num - 1) % 7;
      let acc = Notes.mod12(chord.rootPc + semi - Notes.NATURAL[letter]);
      if (acc > 6) acc -= 12;
      return { degree: deg, semi, letter, acc, name: fr => Notes.name(letter, acc, fr) };
    });
  },
  prettyDegree: d => d.replace('bb', '♭♭').replace('b', '♭').replace('#', '♯'),
  frenchName(chord) {
    const base = Notes.name(chord.letter, chord.acc, true) + ' ' + ChordDictionary.info(chord.quality).nameFr;
    return chord.hasBass ? base + ', basse ' + Notes.name(chord.bassLetter, chord.bassAcc, true) : base;
  },
  bassExplanation(chord) {
    if (!chord.hasBass) return null;
    const inChord = ChordDictionary.tones(chord).some(t => Notes.mod12(chord.rootPc + t.semi) === chord.bassPc);
    const b = Notes.name(chord.bassLetter, chord.bassAcc, true);
    return inChord
      ? `« /${b} » : on joue l'accord en mettant ${b} à la basse (main gauche). ${b} fait partie de l'accord : c'est un renversement.`
      : `« /${b} » : on joue l'accord en mettant ${b} à la basse (main gauche). ${b} ne fait pas partie de l'accord : c'est une basse « étrangère », souvent une ligne de basse qui descend ou monte.`;
  },
};

// ---------- ChordPro : affichage ----------
const DIRECTIVE = /^\{\s*([A-Za-z_]+)\s*(?::\s*(.*?))?\s*\}$/;
const CHORD_IN_LINE = /\[([^\]]*)\]/g;

const ChordPro = {
  NONE: 0, CHORUS: 1, BRIDGE: 2,
  render(body) {
    const out = [];
    let section = 0, inTab = false, voice = '';
    const rawLines = body.replace(/\r/g, '').split('\n');
    for (let src = 0; src < rawLines.length; src++) {
      const line = rawLines[src].replace(/\s+$/, '');
      const t = line.trim();
      const d = DIRECTIVE.exec(t);
      if (d) {
        const name = d[1].toLowerCase(), value = d[2] || '';
        if (name === 'soc' || name === 'start_of_chorus') { section = 1; out.push({ type: 'comment', text: value || 'Refrain', section }); }
        else if (name === 'sob' || name === 'start_of_bridge') { section = 2; out.push({ type: 'comment', text: value || 'Pont', section }); }
        else if (name === 'sov' || name === 'start_of_verse') { if (value) out.push({ type: 'comment', text: value, section: 0 }); }
        else if (/^(eoc|end_of_chorus|eob|end_of_bridge|eov|end_of_verse)$/.test(name)) section = 0;
        else if (name === 'sot' || name === 'start_of_tab') inTab = true;
        else if (name === 'eot' || name === 'end_of_tab') inTab = false;
        else if (/^(c|comment|ci|comment_italic|cb|comment_box|highlight)$/.test(name)) out.push({ type: 'comment', text: value, section, src, voice });
        else if (name === 'x_note' || name === 'x_note_small') out.push({ type: 'note', text: value, small: name === 'x_note_small', src });
        else if (name === 'x_voice') voice = value.trim();
        continue;
      }
      if (inTab) { out.push({ type: 'tab', text: line }); continue; }
      if (!t) { if (out.length && out[out.length - 1].type !== 'blank') out.push({ type: 'blank' }); continue; }
      const ll = ChordPro.lyricLine(t, section); ll.src = src; ll.voice = voice; out.push(ll);
    }
    while (out.length && out[out.length - 1].type === 'blank') out.pop();
    return out;
  },
  lyricLine(line, section) {
    const segs = [];
    let pos = 0, pending = null, m;
    CHORD_IN_LINE.lastIndex = 0;
    while ((m = CHORD_IN_LINE.exec(line))) {
      const before = line.slice(pos, m.index);
      if (before || pending !== null) segs.push([pending, before]);
      pending = m[1].trim();
      pos = m.index + m[0].length;
    }
    const rest = line.slice(pos);
    if (rest || pending !== null) segs.push([pending, rest]);
    const units = [];
    for (let [chord, text] of segs) {
      if (text && /^\s/.test(text)) {
        if (chord !== null) { if (units.length) units[units.length - 1].space = true; units.push({ chord, text: '', space: true }); chord = null; }
        else if (units.length) units[units.length - 1].space = true;
      }
      const words = [...text.matchAll(/(\S+)(\s*)/g)];
      if (!words.length) { if (chord !== null) units.push({ chord, text: '', space: true }); }
      else words.forEach((w, i) => units.push({ chord: i === 0 ? chord : null, text: w[1], space: !!w[2] }));
    }
    return {
      type: 'lyric', units, section, hasChords: units.some(u => u.chord !== null),
      plain: segs.map(s => s[1]).join('').replace(/\s+/g, ' ').trim(),
    };
  },
  lyricsOnly: body => body.replace(CHORD_IN_LINE, '').split('\n').filter(l => !DIRECTIVE.test(l.trim())).join(' '),
};

// ---------- Notes de l'utilisateur : {x_note: …} juste après la ligne annotée ----------
const NOTE_RE = /^\{\s*x_note(_small)?\s*:/i;
const BodyNotes = {
  clean: t => t.replace(/[{}]/g, m => (m === '{' ? '(' : ')')).replace(/\s*\n\s*/g, ' ').trim(),
  // Ligne « porteuse » : paroles, accords ou titre de partie {c: …} ; pas les balises {soc}, {eoc}…
  isContent: l => {
    const t = l.trim();
    if (!t || NOTE_RE.test(t)) return false;
    const d = DIRECTIVE.exec(t);
    return !d || /^(c|comment|ci|comment_italic|cb|comment_box|highlight)$/i.test(d[1]);
  },
  add(body, src, text) {
    const L = body.split('\n');
    L.splice(src + 1, 0, `{x_note: ${BodyNotes.clean(text)}}`);
    return L.join('\n');
  },
  update(body, src, text, small) {
    const L = body.split('\n');
    L[src] = `{x_note${small ? '_small' : ''}: ${BodyNotes.clean(text)}}`;
    return L.join('\n');
  },
  remove(body, src) { const L = body.split('\n'); L.splice(src, 1); return L.join('\n'); },
  /** Déplace la note d'une ligne vers le bas (+1) ou vers le haut (-1). Renvoie [corps, nouvelle position]. */
  move(body, src, dir) {
    const L = body.split('\n');
    const note = L.splice(src, 1)[0];
    let at = -1;
    if (dir > 0) {
      for (let k = src; k < L.length; k++) if (BodyNotes.isContent(L[k])) { at = k + 1; break; }
    } else {
      let a = -1;
      for (let k = src - 1; k >= 0; k--) if (BodyNotes.isContent(L[k])) { a = k; break; }
      for (let k = a - 1; k >= 0; k--) if (BodyNotes.isContent(L[k])) { at = k + 1; break; }
      if (at < 0 && a >= 0) at = a;
    }
    if (at < 0) at = src;
    L.splice(at, 0, note);
    return [L.join('\n'), at];
  },
};

// ---------- Qui chante : {x_voice: Nom} s'applique aux lignes suivantes, {x_voice} arrête ----------
const VOICE_RE = /^\{\s*x_voice\s*(?::\s*(.*?))?\s*\}$/i;
const Voices = {
  /** Attribue la voix `voice` ('' = personne) aux lignes `targets` (numéros de ligne du texte). */
  apply(body, targets, voice) {
    const L = body.split('\n');
    const vOf = [];
    let cur = '';
    L.forEach((l, i) => { const m = VOICE_RE.exec(l.trim()); if (m) { cur = (m[1] || '').trim(); vOf[i] = null; } else vOf[i] = cur; });
    targets.forEach(i => { if (typeof vOf[i] === 'string') vOf[i] = voice; });
    const out = [];
    cur = '';
    L.forEach((l, i) => {
      if (vOf[i] === null) return;
      if (BodyNotes.isContent(l) && vOf[i] !== cur) { out.push(vOf[i] ? `{x_voice: ${vOf[i]}}` : '{x_voice}'); cur = vOf[i]; }
      out.push(l);
    });
    return out.join('\n');
  },
};

// ---------- Jeu au piano : positions qui s'enchaînent sans grands sauts ----------
const Voicing = {
  /** Notes de la main droite (hauteurs 0..11) : au plus 4 ; on lâche la quinte puis la fondamentale (jouée à gauche). */
  rhPcs(chord) {
    let semis = [...new Set(ChordDictionary.tones(chord).map(t => t.semi % 12))];
    if (semis.length > 4) semis = semis.filter(x => x !== 7);
    if (semis.length > 4) semis = semis.filter(x => x !== 0);
    return semis.map(x => Notes.mod12(chord.rootPc + x));
  },
  /** Tous les renversements serrés, note la plus grave entre Sol3 (55) et Sol4 (67). */
  candidates(pcs) {
    const out = [];
    const sorted = [...pcs].sort((a, b) => a - b);
    for (let r = 0; r < sorted.length; r++) {
      const order = sorted.slice(r).concat(sorted.slice(0, r));
      for (let base = 55; base <= 67; base++) {
        if (Notes.mod12(base) !== order[0]) continue;
        const v = [base];
        for (let k = 1; k < order.length; k++) { let n = v[k - 1] + 1; while (Notes.mod12(n) !== order[k]) n++; v.push(n); }
        out.push(v);
      }
    }
    return out;
  },
  /** Déplacement total des doigts entre deux positions. */
  cost(a, b) {
    let c = 0;
    for (const x of a) c += Math.min(...b.map(y => Math.abs(x - y)));
    for (const y of b) c += Math.min(...a.map(x => Math.abs(x - y)));
    return c;
  },
  /** Pour une suite d'accords : main droite au plus près de la position précédente, basse entre Mi2 et Mi3. */
  sequence(chords) {
    let prev = null, prevBass = null;
    return chords.map(ch => {
      const cands = Voicing.candidates(Voicing.rhPcs(ch));
      let best = cands[0], bc = Infinity;
      for (const v of cands) {
        const c = prev ? Voicing.cost(v, prev) : Math.abs(v.reduce((a, b) => a + b, 0) / v.length - 64);
        if (c < bc) { bc = c; best = v; }
      }
      prev = best;
      const bpc = ch.hasBass ? ch.bassPc : ch.rootPc;
      let bass = 40, bb = Infinity;
      for (let n = 40; n <= 52; n++) if (Notes.mod12(n) === bpc) {
        const c = prevBass === null ? Math.abs(n - 45) : Math.abs(n - prevBass);
        if (c < bb) { bb = c; bass = n; }
      }
      prevBass = bass;
      return { rh: best, lh: bass };
    });
  },
};

// ---------- Import : accords au-dessus des paroles → ChordPro ----------
const SEP = /^(\|+|\/+|-+|x\d+|\(x\d+\)|\d+x|\(\d+x\)|%|\.+|:|:\||\|:|N\.?C\.?)$/i;
const SECTION_LABEL = /^\s*\[?\s*(refrain|chorus|couplet|verse|pont|bridge|intro|outro|pr[eé][- ]?refrain|pre[- ]?chorus|solo|coda|fin|interlude|instrumental|final)(\s*\d+)?(\s*\(?\s*x\s*\d+\s*\)?)?\s*\]?\s*:?\s*$/i;

const ChordImport = {
  isSectionLabel: l => SECTION_LABEL.test(l),
  chordToken(tok) {
    if (SEP.test(tok)) return '';
    const t = tok.replace(/^\(/, '').replace(/\)$/, '').replace(/,$/, '');
    return Chord.parse(t) ? t : null;
  },
  isChordLine(line) {
    const toks = line.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return false;
    let n = 0;
    for (const t of toks) { const c = ChordImport.chordToken(t); if (c === null) return false; if (c) n++; }
    return n > 0;
  },
  frenchLabel(label) {
    const rules = [[/^pre[- ]?chorus/i, 'Pré-refrain'], [/^chorus/i, 'Refrain'], [/^verse/i, 'Couplet'], [/^bridge/i, 'Pont']];
    for (const [re, fr] of rules) if (re.test(label)) return label.replace(re, fr);
    return label;
  },
  merge(chordLine, lyric) {
    const pos = [...chordLine.matchAll(/\S+/g)].map(m => [m.index, m[0]]);
    const maxPos = Math.max(...pos.map(p => p[0]));
    let s = lyric.length < maxPos ? lyric.padEnd(maxPos) : lyric;
    for (const [p, tok] of pos.reverse()) {
      const c = ChordImport.chordToken(tok);
      if (!c) continue;
      s = s.slice(0, p) + '[' + c + ']' + s.slice(p);
    }
    return s.replace(/\s+$/, '');
  },
  chordsOnly: line => line.trim().split(/\s+/).map(ChordImport.chordToken).filter(Boolean).map(c => `[${c}]`).join(' '),
  toChordPro(raw) {
    const lines = raw.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\u00A0/g, ' ').split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].replace(/\s+$/, ''), t = l.trim();
      if (t.startsWith('{') && t.endsWith('}')) out.push(t);
      else if (t.includes('[') && !ChordImport.isSectionLabel(t)) out.push(l);
      else if (ChordImport.isSectionLabel(t)) {
        const label = ChordImport.frenchLabel(t.replace(/^[\[\s]+|[\]\s]+$/g, '').replace(/:$/, '').trim());
        out.push(`{c: ${label.charAt(0).toUpperCase() + label.slice(1)}}`);
      } else if (ChordImport.isChordLine(l)) {
        const next = lines[i + 1] !== undefined ? lines[i + 1].replace(/\s+$/, '') : null;
        if (next && next.trim() && !ChordImport.isChordLine(next) && !next.trim().startsWith('{') &&
          !next.includes('[') && !ChordImport.isSectionLabel(next)) { out.push(ChordImport.merge(l, next)); i++; }
        else out.push(ChordImport.chordsOnly(l));
      } else out.push(l);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  },
  // Réparation locale d'un morceau déjà importé : lignes d'accords restées en texte
  repairBody(body) {
    const before = body.replace(/\r/g, '').trim();
    const after = ChordImport.toChordPro(before);
    const a = before.split('\n').filter(l => l.trim()), b = after.split('\n').filter(l => l.trim());
    const set = new Set(b);
    return { body: after, changed: a.filter(l => !set.has(l)).length };
  },
};

// ---------- Morceaux (même format .cho que l'appli Android) ----------
const normalizeForSearch = s => s.normalize('NFD').replace(/\p{Mn}+/gu, '').toLowerCase();
const sortKeyOf = title => normalizeForSearch(title).trim().replace(/^(le |la |les |l'|l’|the |un |une )/, '').trim();

const SongFormat = {
  META: ['title', 't', 'artist', 'subtitle', 'st', 'key', 'tempo', 'x_tags', 'x_icon', 'x_listen'],
  parse(id, text, fallbackTitle = '') {
    const s = { id, title: '', artist: '', key: '', tempo: '', tags: [], icon: '', listen: '' };
    const body = [];
    for (const line of text.replace(/\r/g, '').split('\n')) {
      const m = DIRECTIVE.exec(line.trim());
      const name = m && m[1].toLowerCase();
      if (m && SongFormat.META.includes(name)) {
        const v = (m[2] || '').trim();
        if (name === 'title' || name === 't') s.title = v;
        else if (name === 'artist') s.artist = v;
        else if (name === 'subtitle' || name === 'st') { if (!s.artist) s.artist = v; }
        else if (name === 'key') s.key = v;
        else if (name === 'tempo') s.tempo = v;
        else if (name === 'x_tags') s.tags = v.split(',').map(x => x.trim()).filter(Boolean);
        else if (name === 'x_icon') s.icon = v;
        else if (name === 'x_listen') s.listen = v;
      } else body.push(line);
    }
    s.title = s.title || fallbackTitle || 'Sans titre';
    s.body = body.join('\n').trim();
    return s;
  },
  serialize(s) {
    let out = `{title: ${s.title}}\n`;
    if (s.artist) out += `{artist: ${s.artist}}\n`;
    if (s.key) out += `{key: ${s.key}}\n`;
    if (s.tempo) out += `{tempo: ${s.tempo}}\n`;
    if (s.tags && s.tags.length) out += `{x_tags: ${s.tags.join(', ')}}\n`;
    if (s.icon) out += `{x_icon: ${s.icon}}\n`;
    if (s.listen) out += `{x_listen: ${s.listen}}\n`;
    return out + '\n' + (s.body || '').trim() + '\n';
  },
  newId(title) {
    const slug = normalizeForSearch(title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'morceau';
    return slug + '-' + Date.now().toString(36);
  },
};

function guessTitleArtist(s) {
  const parts = (s || '').split(/\s+[-–—|]\s+/).map(x => x.trim()).filter(Boolean);
  const title = parts[0] || s || '';
  let artist = parts[1] || '';
  if (/paroles|accords/i.test(artist)) artist = '';
  return [title, artist];
}

if (typeof module !== 'undefined') module.exports = { Voices, Voicing, BodyNotes, Notes, Chord, ChordDictionary, ChordPro, ChordImport, SongFormat, normalizeForSearch, sortKeyOf, guessTitleArtist };
