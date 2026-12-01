// run these tests with the command node tests/test.js.
// these tests check the engine against real wartime messages and the machine's known properties.
'use strict';
var Enigma = require('../js/enigma.js');

var passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + name); }
  else { failed++; console.log('  FAIL ' + name + (detail ? '\n       ' + detail : '')); }
}
function idx(letters) { return letters.split('').map(Enigma.toIndex); }
function machine(over) {
  var s = Enigma.defaultSettings(over.model || 'I');
  Object.keys(over).forEach(function (k) { s[k] = over[k]; });
  return new Enigma.Machine(s);
}
function randPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

console.log('Wiring tables');
Object.keys(Enigma.ROTORS).forEach(function (n) {
  var w = Enigma.ROTORS[n].wiring;
  check('rotor ' + n + ' is a permutation', w.split('').sort().join('') === Enigma.ALPHABET);
});
Object.keys(Enigma.REFLECTORS).forEach(function (n) {
  var w = Enigma.REFLECTORS[n].wiring;
  if (!w) return;
  var ok = true;
  for (var i = 0; i < 26; i++) {
    var j = Enigma.toIndex(w[i]);
    if (j === i || Enigma.toIndex(w[j]) !== i) ok = false;
  }
  check('reflector ' + n + ' is a fixed-point-free involution', ok);
});
check('Uhr wiring is a permutation of 0..39',
  Enigma.UHR_WIRING.slice().sort(function (a, b) { return a - b; }).join() ===
  Array.from({ length: 40 }, function (_, i) { return i; }).join());

console.log('Known outputs');
check('Enigma I, I-II-III, B, AAA: AAAAA -> BDZGO', machine({}).process('AAAAA') === 'BDZGO');

var m = machine({ positions: idx('ADU') });
var seen = [];
for (var i = 0; i < 3; i++) { m.press('A'); seen.push(m.positionLetters()); }
check('Double step: ADU -> ADV -> AEW -> BFX', seen.join(' ') === 'ADV AEW BFX', seen.join(' '));

var m6 = machine({ model: 'M3', rotors: ['I', 'II', 'VI'], positions: idx('AAL') });
var s6 = [];
for (i = 0; i < 2; i++) { m6.press('A'); s6.push(m6.positionLetters()); }
m6.setPositions(idx('AAZ')); m6.press('A'); s6.push(m6.positionLetters());
check('Rotor VI turns over at both M and Z', s6.join(' ') === 'AAM ABN ABA', s6.join(' '));

// this is the operation barbarossa message of 7 july 1941, sent on an enigma i with reflector b, rotors ii iv v and rings 02 21 12.
var barb = {
  model: 'I', reflector: 'B', rotors: ['II', 'IV', 'V'], rings: [1, 20, 11],
  plugboard: 'AV BS CG DL FU HZ IN KM OW RX'
};
var key = machine(Object.assign({ positions: idx('WXC') }, barb)).process('KCH');
check('Barbarossa: indicator KCH at WXC gives message key BLA', key === 'BLA', key);
var barbCipher = 'EDPUDNRGYSZRCXNUYTPOMRMBOFKTBZREZKMLXLVEFGUEYSIOZVEQMIKUBPMMYLKLTTDEISMDICAGYKUACTCDOMOHWXMUUIAUBSTSLRNBZSZWNRFXWFYSSXJZVIJHIDISHPRKLKAYUPADTXQSPINQMATLPIFSVKDASCTACDPBOPVHJK';
var barbPlain = 'AUFKLXABTEILUNGXVONXKURTINOWAXKURTINOWAXNORDWESTLXSEBEZXSEBEZXUAFFLIEGERSTRASZERIQTUNGXDUBROWKIXDUBROWKIXOPOTSCHKAXOPOTSCHKAXUMXEINSAQTDREINULLXUHRANGETRETENXANGRIFFXINFXRGTX';
var barbOut = machine(Object.assign({ positions: idx('BLA') }, barb)).process(barbCipher);
check('Barbarossa message decrypts', barbOut === barbPlain, barbOut);

// this is a 1942 kriegsmarine m4 message using thin reflector b, beta ii iv i, rings a a a v and start position v j n a.
var m4 = machine({
  model: 'M4', reflector: 'B-thin', rotors: ['Beta', 'II', 'IV', 'I'],
  rings: [0, 0, 0, 21], positions: idx('VJNA'), plugboard: 'AT BL DF GJ HM NW OP QY RZ VX'
});
// only the first 137 letters of the message are used here.
var m4Cipher = 'NCZWVUSXPNYMINHZXMQXSFWXWLKJAHSHNMCOCCAKUQPMKCSMHKSEINJUSBLKIOSXCKUBHMLLXCSJUSRRDVKOHULXWCCBGVLIYXEOAHXRHKKFVDREWEZLXOBAFGYUJQUKGRTVUKAME';
var m4Plain = 'VONVONJLOOKSJHFFTTTEINSEINSDREIZWOYYQNNSNEUNINHALTXXBEIANGRIFFUNTERWASSERGEDRUECKTYWABOSXLETZTERGEGNERSTANDNULACHTDREINULUHRMARQUANTONJOTANEUNACHTSEYHSDREIYZWOZWONULGRADYACHTSMYSTOSSENACHXEKNSVIERMBFAELLTYNNNNNNOOOVIERYSICHTEINSNULL';
var m4Out = m4.process(m4Cipher);
check('M4 U-boat message decrypts', m4Out === m4Plain.slice(0, m4Out.length), m4Out);

// this is the scharnhorst signal from the battle of north cape, sent on 26 december 1943 on an m3 with rotors vi and viii.
var scharn = machine({
  model: 'M3', reflector: 'B', rotors: ['III', 'VI', 'VIII'], rings: [0, 7, 12],
  positions: idx('UZV'), plugboard: 'AN EZ HK IJ LR MQ OT PV SW UX'
}).process('YKAENZAPMSCHZBFOCUVMRMDPYCOFHADZIZMEFXTHFLOLPZLFGGBOTGOXGRETDWTJIQHLMXVJWKZUASTR');
check('Scharnhorst M3 message (rotors VI and VIII) decrypts',
  scharn === 'STEUEREJTANAFJORDJANSTANDORTQUAAACCCVIERNEUNNEUNZWOFAHRTZWONULSMXXSCHARNHORSTHCO', scharn);

console.log('UKW-D');
var g2b = Enigma.UKWD_GERMAN_TO_BP;
var bpLetters = Object.keys(g2b).map(function (k) { return g2b[k]; }).sort().join('');
check('German ring has 24 letters with no J or Y', Object.keys(g2b).sort().join('') === 'ABCDEFGHIKLMNOPQRSTUVWXZ');
check('German letters map onto every contact except the fixed B and O', bpLetters === 'ACDEFGHIJKLMNPQRSTUVWXYZ');
var ukwMap = Enigma.buildUkwD(Enigma.UKWD_DEFAULT);
check('UKW-D wiring is a fixed-point-free involution with B-O fixed',
  ukwMap.every(function (v, i) { return v !== i && ukwMap[v] === i; }) && ukwMap[1] === 14);

// this luftwaffe message from 1944 used ukw-d, and its key and wiring are published by ostwald and weierud (cryptologia, 2016).
var ukwdKey = 'AV BO CT DM EZ FN GX HQ IS KR LU PW';
var dMap = Enigma.buildUkwD(ukwdKey), dPairs = [];
for (i = 0; i < 26; i++) if (dMap[i] > i) dPairs.push(Enigma.toChar(i) + Enigma.toChar(dMap[i]));
check('UKW-D German wiring converts to the published Bletchley wiring', dPairs.join(' ') === 'AF BO CW DU EL GQ HY IS JR KT MZ NV PX', dPairs.join(' '));
var dOut = machine({
  model: 'I', reflector: 'D', ukwd: ukwdKey, rotors: ['I', 'II', 'V'], rings: idx('PLX'),
  positions: idx('LOU'), plugboard: 'AJ CP DO FU GI MX QZ RW SV TY'
}).process('KTZDYUXZIPBGGNLPHSBCGBJLMOJWJUYHXPYFKYUV');
check('1944 Luftwaffe UKW-D message decrypts', dOut === 'FOLGENDEBEGRIFFEFUERDIEVERSQIEDENENEINSA', dOut);

console.log('Machine equivalences');
var txt = 'THEQUICKBROWNFOXJUMPSOVERTHELAZYDOGANDKEEPSONRUNNINGFORAWHILE';
var a = machine({ model: 'M3', reflector: 'B', rotors: ['VII', 'III', 'V'], rings: [3, 9, 17], positions: idx('QEV'), plugboard: 'AB CD EF' }).process(txt);
var b = machine({ model: 'M4', reflector: 'B-thin', rotors: ['Beta', 'VII', 'III', 'V'], rings: [0, 3, 9, 17], positions: idx('AQEV'), plugboard: 'AB CD EF' }).process(txt);
check('M4 with Beta at A + thin B equals M3 with B', a === b);
a = machine({ model: 'M3', reflector: 'C', rotors: ['II', 'VIII', 'I'], rings: [5, 0, 25], positions: idx('ZZZ') }).process(txt);
b = machine({ model: 'M4', reflector: 'C-thin', rotors: ['Gamma', 'II', 'VIII', 'I'], rings: [0, 5, 0, 25], positions: idx('AZZZ') }).process(txt);
check('M4 with Gamma at A + thin C equals M3 with C', a === b);

console.log('Uhr');
var tenPairs = 'AZ BN GI KL PC ED QT HV MF JR';
var plain = machine({ plugboard: tenPairs, positions: idx('XKD') }).process(txt);
var uhr0 = machine({ plugboard: tenPairs, positions: idx('XKD'), uhr: { enabled: true, setting: 0 } }).process(txt);
check('Uhr at 00 behaves like normal plug cables', plain === uhr0);
var pairs = Enigma.parsePairs(tenPairs, 'x');
var allPerm = true, recipOk = true;
for (var s = 0; s < 40; s++) {
  var p = Enigma.uhrPermutation(pairs, s);
  if (p.slice().sort(function (x, y) { return x - y; }).join() !== Array.from({ length: 26 }, function (_, i) { return i; }).join()) allPerm = false;
  var recip = p.every(function (v, i) { return p[v] === i; });
  if (recip !== (s % 4 === 0)) recipOk = false;
}
check('Uhr gives a valid substitution at all 40 settings', allPerm);
check('Uhr is reciprocal exactly at every 4th setting (00, 04, ... 36)', recipOk);
var p3 = Enigma.uhrPermutation(pairs, 3);
// crypto museum's worked example at setting 03 sends 1a to 5b and 5b to 4a.
check('Uhr setting 03: plug 1a (A) leads to 5b (C)', Enigma.toChar(p3[Enigma.toIndex('A')]) === 'C');
check('Uhr setting 03: plug 5b (C) leads to 4a (K)', Enigma.toChar(p3[Enigma.toIndex('C')]) === 'K');

console.log('Randomised properties (2000 configurations)');
var reciprocal = true, noSelf = true;
var letters = Enigma.ALPHABET.split('');
for (var t = 0; t < 2000; t++) {
  var model = randPick(['I', 'M3', 'M4']);
  var spec = Enigma.MODELS[model];
  var pool = spec.rotors.slice().sort(function () { return Math.random() - 0.5; });
  var rot = pool.slice(0, 3);
  if (model === 'M4') rot.unshift(randPick(spec.greek));
  var shuffled = letters.slice().sort(function () { return Math.random() - 0.5; });
  var useUhr = model === 'I' && Math.random() < 0.3;
  var nPairs = useUhr ? 10 : Math.floor(Math.random() * 14);
  var pb = [];
  for (i = 0; i < nPairs; i++) pb.push(shuffled[2 * i] + shuffled[2 * i + 1]);
  var refl = randPick(spec.reflectors);
  var ukwLetters = letters.filter(function (c) { return c !== 'J' && c !== 'Y'; }).sort(function () { return Math.random() - 0.5; });
  var ukwd = [];
  for (i = 0; i < 12; i++) ukwd.push(ukwLetters[2 * i] + ukwLetters[2 * i + 1]);
  var settings = {
    model: model, reflector: refl, rotors: rot, ukwd: ukwd.join(' '),
    rings: rot.map(function () { return Math.floor(Math.random() * 26); }),
    positions: rot.map(function () { return Math.floor(Math.random() * 26); }),
    plugboard: pb.join(' '), uhr: { enabled: useUhr, setting: Math.floor(Math.random() * 40) }
  };
  var msg = shuffled.join('') + shuffled.join('');
  var enc = new Enigma.Machine(settings).process(msg);
  var dec = new Enigma.Machine(settings).process(enc);
  if (dec !== msg) reciprocal = false;
  for (i = 0; i < msg.length; i++) if (msg[i] === enc[i]) noSelf = false;
}
check('Decrypting with the same settings returns the original', reciprocal);
check('No letter ever encrypts to itself', noSelf);

console.log('Validation');
check('Rejects duplicate rotors', Enigma.validate(Object.assign(Enigma.defaultSettings('I'), { rotors: ['I', 'I', 'II'] })).length > 0);
check('Rejects rotor VI on Enigma I', Enigma.validate(Object.assign(Enigma.defaultSettings('I'), { rotors: ['VI', 'I', 'II'] })).length > 0);
check('Rejects Uhr without 10 cables', Enigma.validate(Object.assign(Enigma.defaultSettings('I'), { plugboard: 'AB', uhr: { enabled: true, setting: 0 } })).length > 0);
check('Rejects J in UKW-D pairs (the German ring has no J)', Enigma.validate(Object.assign(Enigma.defaultSettings('I'), { reflector: 'D', ukwd: 'AJ BV CP DI EZ GO HU KR LX MW NQ ST' })).length > 0);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
