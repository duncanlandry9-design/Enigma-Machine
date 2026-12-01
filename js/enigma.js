/* this file is the cipher engine for the enigma i, m3 and m4, including ukw-d and the enigma uhr, and it runs in both the browser and node. */
(function (root) {
  'use strict';

  var ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function toIndex(ch) { return ALPHABET.indexOf(ch); }
  function toChar(i) { return ALPHABET[((i % 26) + 26) % 26]; }
  function mod26(n) { return ((n % 26) + 26) % 26; }

  // each historical wiring string lists which left-hand contact every right-hand contact from a to z is wired to.

  var ROTORS = {
    'I':     { wiring: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', notches: 'Q',  info: 'Enigma I, 1930' },
    'II':    { wiring: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', notches: 'E',  info: 'Enigma I, 1930' },
    'III':   { wiring: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', notches: 'V',  info: 'Enigma I, 1930' },
    'IV':    { wiring: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', notches: 'J',  info: 'Added December 1938' },
    'V':     { wiring: 'VZBRGITYUPSDNHLXAWMJQOFECK', notches: 'Z',  info: 'Added December 1938' },
    'VI':    { wiring: 'JPGVOUMFYQBENHZRDKASXLICTW', notches: 'ZM', info: 'Kriegsmarine only, 1939' },
    'VII':   { wiring: 'NZJHGRCXMYSWBOUFAIVLPEKQDT', notches: 'ZM', info: 'Kriegsmarine only, 1940' },
    'VIII':  { wiring: 'FKQHTLXOCBJSPDZRAMEWNIUYGV', notches: 'ZM', info: 'Kriegsmarine only, 1940' },
    'Beta':  { wiring: 'LEYJVCNIXWPBQMDRTAKZGFUHOS', notches: '',   info: 'M4 Greek wheel, 1942. Never steps' },
    'Gamma': { wiring: 'FSOKANUERHMBTIYCWLQPZXVGJD', notches: '',   info: 'M4 Greek wheel, 1943. Never steps' }
  };

  var REFLECTORS = {
    'A':      { wiring: 'EJMZALYXVBWFCRQUONTSPIKHGD', label: 'UKW-A', info: 'Used until 1937' },
    'B':      { wiring: 'YRUHQSLDPXNGOKMIEBFZCWVJAT', label: 'UKW-B', info: 'Standard reflector from 1937' },
    'C':      { wiring: 'FVPJIAOYEDRZXWGCTKUQSBNMHL', label: 'UKW-C', info: 'Introduced 1940' },
    'D':      { wiring: null,                         label: 'UKW-D', info: 'Rewirable reflector, from January 1944' },
    'B-thin': { wiring: 'ENKQAUYWJICOPBLMDXZVFTHRGS', label: 'UKW-B dünn (Bruno)', info: 'M4 thin reflector' },
    'C-thin': { wiring: 'RDOBJNTKVEHMLFCWZAXGYIPSUQ', label: 'UKW-C dünn (Caesar)', info: 'M4 thin reflector' }
  };

  var MODELS = {
    'I': {
      name: 'Enigma I',
      description: 'Army and Air Force, 3 rotors',
      slots: 3,
      rotors: ['I', 'II', 'III', 'IV', 'V'],
      greek: [],
      reflectors: ['A', 'B', 'C', 'D'],
      uhr: true
    },
    'M3': {
      name: 'Enigma M3',
      description: 'Navy, 3 rotors',
      slots: 3,
      rotors: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'],
      greek: [],
      reflectors: ['B', 'C'],
      uhr: false
    },
    'M4': {
      name: 'Enigma M4',
      description: 'U-boat Navy, 4 rotors',
      slots: 4,
      rotors: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'],
      greek: ['Beta', 'Gamma'],
      reflectors: ['B-thin', 'C-thin'],
      uhr: false
    }
  };

  // ukw-d key sheets list 12 pairs in german ring lettering, which this table turns into the standard a-z contact positions.
  var UKWD_GERMAN_TO_BP = {
    A: 'A', Z: 'C', X: 'D', W: 'E', V: 'F', U: 'G', T: 'H', S: 'I', R: 'J', Q: 'K', P: 'L', O: 'M',
    N: 'N', M: 'P', L: 'Q', K: 'R', I: 'S', H: 'T', G: 'U', F: 'V', E: 'W', D: 'X', C: 'Y', B: 'Z'
  };
  // the contacts at b and o (bletchley park notation) carry no german letter because they are permanently wired together.
  var UKWD_FIXED = ['B', 'O'];
  var UKWD_DEFAULT = 'AF BV CP DI EZ GO HU KR LX MW NQ ST';

  // the uhr disc joins outer contact i to inner contact uhr_wiring[i], with red plugs on outer contacts 4k and 4k+2 and black plugs on the inner contacts that meet them at setting 00.
  var UHR_WIRING = [6, 31, 4, 29, 18, 39, 16, 25, 30, 23, 28, 1, 38, 11, 36, 37, 26, 27, 24, 21,
                    14, 3, 12, 17, 2, 7, 0, 33, 10, 35, 8, 5, 22, 19, 20, 13, 34, 15, 32, 9];
  var UHR_INVERSE = (function () {
    var inv = new Array(40);
    for (var i = 0; i < 40; i++) inv[UHR_WIRING[i]] = i;
    return inv;
  })();

  var KEYBOARD_ROWS = ['QWERTZUIO', 'ASDFGHJK', 'PYXCVBNML'];

  // these helper functions are shared by the rest of the engine.

  function cleanLetters(text) {
    return String(text || '').toUpperCase().replace(/[^A-Z]/g, '');
  }

  /** parses text such as "ab cd ef" into letter pairs and throws an error when a letter is repeated or left without a partner. */
  function parsePairs(text, what) {
    var letters = cleanLetters(text);
    if (letters.length % 2 !== 0) throw new Error(what + ': every letter needs a partner.');
    var pairs = [];
    var seen = {};
    for (var i = 0; i < letters.length; i += 2) {
      var a = letters[i], b = letters[i + 1];
      if (a === b) throw new Error(what + ': ' + a + ' cannot be paired with itself.');
      [a, b].forEach(function (c) {
        if (seen[c]) throw new Error(what + ': ' + c + ' is used more than once.');
        seen[c] = true;
      });
      pairs.push([a, b]);
    }
    return pairs;
  }

  function pairsToString(pairs) {
    return pairs.map(function (p) { return p[0] + p[1]; }).join(' ');
  }

  function identity() {
    var p = [];
    for (var i = 0; i < 26; i++) p.push(i);
    return p;
  }

  function invert(perm) {
    var inv = new Array(perm.length);
    for (var i = 0; i < perm.length; i++) inv[perm[i]] = i;
    return inv;
  }

  function wiringToArray(w) {
    var arr = [];
    for (var i = 0; i < 26; i++) arr.push(toIndex(w[i]));
    return arr;
  }

  /** builds the ukw-d wiring from 12 pairs written in german notation. */
  function buildUkwD(text) {
    var pairs = parsePairs(text, 'UKW-D');
    if (pairs.length !== 12) throw new Error('UKW-D needs exactly 12 pairs, got ' + pairs.length + '.');
    var map = new Array(26);
    map[toIndex('B')] = toIndex('O');
    map[toIndex('O')] = toIndex('B');
    pairs.forEach(function (p) {
      if (!UKWD_GERMAN_TO_BP[p[0]] || !UKWD_GERMAN_TO_BP[p[1]]) {
        throw new Error('UKW-D: the German index ring has no J or Y, so they cannot be plugged.');
      }
      var a = toIndex(UKWD_GERMAN_TO_BP[p[0]]), b = toIndex(UKWD_GERMAN_TO_BP[p[1]]);
      map[a] = b;
      map[b] = a;
    });
    return map;
  }

  /** returns the keyboard-to-entry-wheel substitution the uhr makes for 10 cable pairs at a dial setting from 0 to 39. */
  function uhrPermutation(pairs, setting) {
    if (pairs.length !== 10) throw new Error('The Uhr needs exactly 10 plug cables, got ' + pairs.length + '.');
    var s = ((setting % 40) + 40) % 40;
    var perm = identity();
    function outerToInner(o) { return (UHR_WIRING[(o + s) % 40] - s + 40) % 40; }
    function innerToOuter(i) { return (UHR_INVERSE[(i + s) % 40] - s + 40) % 40; }
    var bEntry = [], bKeys = [];
    for (var k = 0; k < 10; k++) {
      bEntry.push(UHR_WIRING[4 * k]);   // this is the entry-wheel pin of black plug k.
      bKeys.push(UHR_WIRING[4 * k + 2]); // this is the keyboard pin of black plug k.
    }
    for (k = 0; k < 10; k++) {
      var aLetter = toIndex(pairs[k][0]), bLetter = toIndex(pairs[k][1]);
      // current from red plug k's keyboard pin arrives at one black plug's entry-wheel pin.
      var inner = outerToInner(4 * k);
      var m = bEntry.indexOf(inner);
      if (m < 0) throw new Error('Uhr wiring error (red ' + (k + 1) + ').');
      perm[aLetter] = toIndex(pairs[m][1]);
      // current from black plug k's keyboard pin arrives at one red plug's entry-wheel pin.
      var outer = innerToOuter(bKeys[k]);
      if (outer % 4 !== 2) throw new Error('Uhr wiring error (black ' + (k + 1) + ').');
      perm[bLetter] = toIndex(pairs[(outer - 2) / 4][0]);
    }
    return perm;
  }

  // these functions create and check machine settings.

  function defaultSettings(model) {
    model = model || 'I';
    if (model === 'M4') {
      return {
        model: 'M4', reflector: 'B-thin',
        rotors: ['Beta', 'I', 'II', 'III'],
        rings: [0, 0, 0, 0], positions: [0, 0, 0, 0],
        plugboard: '', ukwd: UKWD_DEFAULT, uhr: { enabled: false, setting: 0 }
      };
    }
    return {
      model: model, reflector: 'B',
      rotors: ['I', 'II', 'III'],
      rings: [0, 0, 0], positions: [0, 0, 0],
      plugboard: '', ukwd: UKWD_DEFAULT, uhr: { enabled: false, setting: 0 }
    };
  }

  /** returns a list of readable problems with the settings, which is empty when the settings are valid. */
  function validate(settings) {
    var errors = [];
    var model = MODELS[settings.model];
    if (!model) return ['Unknown machine model "' + settings.model + '".'];
    if (!settings.rotors || settings.rotors.length !== model.slots) {
      errors.push(model.name + ' needs ' + model.slots + ' rotors.');
      return errors;
    }
    var walzen = settings.rotors.slice();
    if (model.greek.length) {
      var g = walzen.shift();
      if (model.greek.indexOf(g) < 0) errors.push('The leftmost M4 slot takes only Beta or Gamma.');
    }
    var used = {};
    walzen.forEach(function (r) {
      if (model.rotors.indexOf(r) < 0) errors.push('Rotor ' + r + ' does not fit the ' + model.name + '.');
      if (used[r]) errors.push('Rotor ' + r + ' is used twice. Each machine had only one of each rotor.');
      used[r] = true;
    });
    if (model.reflectors.indexOf(settings.reflector) < 0) {
      errors.push('Reflector ' + settings.reflector + ' does not fit the ' + model.name + '.');
    }
    if (settings.reflector === 'D') {
      try { buildUkwD(settings.ukwd); } catch (e) { errors.push(e.message); }
    }
    var pairs = null;
    try {
      pairs = parsePairs(settings.plugboard, 'Plugboard');
      if (pairs.length > 13) errors.push('Plugboard: at most 13 cables.');
    } catch (e) { errors.push(e.message); }
    if (settings.uhr && settings.uhr.enabled) {
      if (!model.uhr) errors.push('The Uhr was only used with the Enigma I.');
      else if (pairs && pairs.length !== 10) errors.push('The Uhr needs exactly 10 plug cables (you have ' + pairs.length + ').');
    }
    return errors;
  }

  // the machine object holds the rotors, reflector and plugboard and encrypts one key press at a time.

  function Machine(settings) {
    var errs = validate(settings);
    if (errs.length) throw new Error(errs.join(' '));
    this.settings = JSON.parse(JSON.stringify(settings));
    this.model = MODELS[settings.model];
    var self = this;

    this.rotors = settings.rotors.map(function (name, i) {
      var spec = ROTORS[name];
      var fwd = wiringToArray(spec.wiring);
      return {
        name: name,
        forward: fwd,
        backward: invert(fwd),
        notches: spec.notches.split('').map(toIndex),
        ring: mod26(settings.rings[i] || 0),
        position: mod26(settings.positions[i] || 0),
        greek: self.model.greek.length > 0 && i === 0
      };
    });

    this.reflectorName = settings.reflector;
    this.reflector = settings.reflector === 'D'
      ? buildUkwD(settings.ukwd)
      : wiringToArray(REFLECTORS[settings.reflector].wiring);

    this.pairs = parsePairs(settings.plugboard, 'Plugboard');
    this.uhrEnabled = !!(settings.uhr && settings.uhr.enabled);
    this.uhrSetting = this.uhrEnabled ? settings.uhr.setting : 0;
    this._buildPlugboard();
  }

  Machine.prototype._buildPlugboard = function () {
    var p = identity();
    if (this.uhrEnabled) {
      p = uhrPermutation(this.pairs, this.uhrSetting);
    } else {
      this.pairs.forEach(function (pair) {
        var a = toIndex(pair[0]), b = toIndex(pair[1]);
        p[a] = b; p[b] = a;
      });
    }
    this.plugIn = p;          // this maps a key to the letter that enters the entry wheel.
    this.plugOut = invert(p); // this maps the letter leaving the entry wheel back to a lamp.
  };

  Machine.prototype.getPositions = function () {
    return this.rotors.map(function (r) { return r.position; });
  };

  Machine.prototype.setPositions = function (positions) {
    var self = this;
    positions.forEach(function (p, i) { self.rotors[i].position = mod26(p); });
  };

  Machine.prototype.positionLetters = function () {
    return this.rotors.map(function (r) { return toChar(r.position); }).join('');
  };

  /** advances the rotors as a key press would and reports what moved and why. */
  Machine.prototype.step = function () {
    var n = this.rotors.length;
    var R = this.rotors[n - 1], M = this.rotors[n - 2], L = this.rotors[n - 3];
    var rightAtNotch = R.notches.indexOf(R.position) >= 0;
    var middleAtNotch = M.notches.indexOf(M.position) >= 0;
    var before = this.positionLetters();
    var moved = { right: true, middle: false, left: false, doubleStep: false };
    if (middleAtNotch) {
      // in the double step, the middle rotor's own notch pushes both the middle and left rotors forward.
      M.position = mod26(M.position + 1);
      L.position = mod26(L.position + 1);
      moved.middle = true; moved.left = true; moved.doubleStep = true;
    } else if (rightAtNotch) {
      M.position = mod26(M.position + 1);
      moved.middle = true;
    }
    R.position = mod26(R.position + 1);
    moved.before = before;
    moved.after = this.positionLetters();
    moved.rightAtNotch = rightAtNotch;
    moved.middleAtNotch = middleAtNotch;
    return moved;
  };

  function rotorThrough(rotor, input, table) {
    var shift = rotor.position - rotor.ring;
    var contact = mod26(input + shift);
    var wired = table[contact];
    return { out: mod26(wired - shift), contact: contact, wired: wired };
  }

  /** steps the rotors, sends the current through the machine and returns the output letter with every stage of its path. */
  Machine.prototype.press = function (letter) {
    var x = toIndex(String(letter).toUpperCase());
    if (x < 0) throw new Error('Only letters A-Z can be typed.');
    var stepping = this.step();
    var path = [];
    var n = this.rotors.length;
    var plugLabel = this.uhrEnabled ? 'Uhr (setting ' + pad2(this.uhrSetting) + ')' : 'Plugboard';

    var cur = x;
    path.push({ stage: 'keyboard', label: 'Key', from: cur, to: cur });

    var nxt = this.plugIn[cur];
    path.push({ stage: 'plugboard', direction: 'in', label: plugLabel, from: cur, to: nxt, swapped: nxt !== cur });
    cur = nxt;

    path.push({ stage: 'etw', direction: 'in', label: 'Entry wheel', from: cur, to: cur });

    for (var i = n - 1; i >= 0; i--) {
      var r = this.rotors[i];
      var res = rotorThrough(r, cur, r.forward);
      path.push({ stage: 'rotor', direction: 'in', slot: i, label: 'Rotor ' + r.name, rotor: r.name,
        position: r.position, ring: r.ring, from: cur, to: res.out, contact: res.contact, wired: res.wired });
      cur = res.out;
    }

    nxt = this.reflector[cur];
    path.push({ stage: 'reflector', label: REFLECTORS[this.reflectorName].label, from: cur, to: nxt });
    cur = nxt;

    for (i = 0; i < n; i++) {
      r = this.rotors[i];
      res = rotorThrough(r, cur, r.backward);
      path.push({ stage: 'rotor', direction: 'out', slot: i, label: 'Rotor ' + r.name, rotor: r.name,
        position: r.position, ring: r.ring, from: cur, to: res.out, contact: res.contact, wired: res.wired });
      cur = res.out;
    }

    path.push({ stage: 'etw', direction: 'out', label: 'Entry wheel', from: cur, to: cur });

    nxt = this.plugOut[cur];
    path.push({ stage: 'plugboard', direction: 'out', label: plugLabel, from: cur, to: nxt, swapped: nxt !== cur });
    cur = nxt;

    path.push({ stage: 'lamp', label: 'Lamp', from: cur, to: cur });

    return { input: toChar(x), output: toChar(cur), stepping: stepping, path: path, positions: this.positionLetters() };
  };

  /** encrypts or decrypts a string while skipping anything that is not a letter. */
  Machine.prototype.process = function (text) {
    var self = this;
    return cleanLetters(text).split('').map(function (c) { return self.press(c).output; }).join('');
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  var Enigma = {
    ALPHABET: ALPHABET,
    ROTORS: ROTORS,
    REFLECTORS: REFLECTORS,
    MODELS: MODELS,
    KEYBOARD_ROWS: KEYBOARD_ROWS,
    UKWD_FIXED: UKWD_FIXED,
    UKWD_GERMAN_TO_BP: UKWD_GERMAN_TO_BP,
    UKWD_DEFAULT: UKWD_DEFAULT,
    UHR_WIRING: UHR_WIRING,
    Machine: Machine,
    defaultSettings: defaultSettings,
    validate: validate,
    parsePairs: parsePairs,
    pairsToString: pairsToString,
    cleanLetters: cleanLetters,
    uhrPermutation: uhrPermutation,
    buildUkwD: buildUkwD,
    toChar: toChar,
    toIndex: toIndex,
    pad2: pad2
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Enigma;
  else root.Enigma = Enigma;
})(this);
