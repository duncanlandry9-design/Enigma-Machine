/* this file draws the machine on the page and connects it to the engine in js/enigma.js. */
(function () {
  'use strict';

  var E = window.Enigma;
  var A = E.ALPHABET;
  var STORAGE_KEY = 'enigma-settings-v1';
  var CABLE_COLORS = ['#c0392b', '#2471a3', '#d4ac0d', '#239b56', '#7d3c98', '#ca6f1e',
                      '#17a589', '#a93226', '#2e86c1', '#b7950b', '#1e8449', '#6c3483', '#ba4a00'];

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function pad2(n) { return E.pad2(n); }
  function slotNames(n) { return n === 4 ? ['Greek', 'Left', 'Middle', 'Right'] : ['Left', 'Middle', 'Right']; }

  // this object holds everything the interface needs to remember.

  var state = {
    settings: loadSettings(),
    machine: null,
    errors: [],
    mode: 'machine',
    explain: false,
    tapeIn: '',
    tapeOut: '',
    lastResult: null,
    selectedSocket: null,
    textResults: [],
    textSelected: -1,
    heldKey: null,
    wiring: false
  };

  function loadSettings() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        var d = E.defaultSettings(s.model);
        if (!s.uhr) s.uhr = d.uhr;
        if (typeof s.ukwd !== 'string') s.ukwd = d.ukwd;
        if (E.validate(s).length === 0 && s.rings.length === s.rotors.length && s.positions.length === s.rotors.length) return s;
      }
    } catch (e) { /* storage can be unavailable, so the saved settings are simply skipped. */ }
    return E.defaultSettings('I');
  }
  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); } catch (e) { /* a failed save is harmless, so it is ignored. */ }
  }

  /** rebuilds the machine from the settings and keeps the current rotor positions when asked to. */
  function rebuild(keepPositions) {
    var current = (keepPositions && state.machine && state.machine.rotors.length === state.settings.rotors.length)
      ? state.machine.getPositions() : null;
    state.errors = E.validate(state.settings);
    if (state.errors.length) {
      state.machine = null;
    } else {
      state.machine = new E.Machine(state.settings);
      if (current) state.machine.setPositions(current);
      saveSettings();
    }
    renderAll();
  }

  function currentPairs() {
    try { return E.parsePairs(state.settings.plugboard, 'Plugboard'); } catch (e) { return []; }
  }

  // these functions redraw parts of the page from the current state.

  function renderAll() {
    renderHeader();
    renderRotors();
    renderWarning();
    renderPlugboard();
    renderTape();
    if (state.mode === 'text') runText();
    renderExplain();
    if (drawerOpen()) renderSettingsForm();
  }

  function renderHeader() {
    var m = E.MODELS[state.settings.model];
    $('modelName').textContent = m.name;
    $('modelName').title = m.description;
  }

  function renderWarning() {
    var w = $('machineWarning');
    if (state.errors.length) {
      w.hidden = false;
      w.textContent = 'The machine cannot run with these settings: ' + state.errors.join(' ');
    } else {
      w.hidden = true;
    }
    $('machine').classList.toggle('disabled', !!state.errors.length);
  }

  function renderRotors() {
    var s = state.settings;
    var refl = E.REFLECTORS[s.reflector];
    $('ukwPlate').innerHTML = 'UKW<b>' + refl.label.replace('UKW-', '') + '</b>';
    $('ukwPlate').title = refl.label + ': ' + refl.info;

    var box = $('rotors');
    box.innerHTML = '';
    var names = slotNames(s.rotors.length);
    var positions = state.machine ? state.machine.getPositions() : s.positions;
    s.rotors.forEach(function (name, i) {
      var p = positions[i];
      var greek = s.model === 'M4' && i === 0;
      var win = el('div', { class: 'window', title: 'Scroll or drag to turn', 'aria-hidden': 'true', 'data-slot': i }, [
        el('span', { class: 'w-prev', text: E.toChar(p - 1) }),
        el('span', { class: 'w-cur', text: E.toChar(p) }),
        el('span', { class: 'w-num', text: pad2(p + 1) }),
        el('span', { class: 'w-next', text: E.toChar(p + 1) })
      ]);
      var rotor = el('div', { class: 'rotor' + (greek ? ' greek' : '') }, [
        el('div', { class: 'rotor-name', text: names[i] + ' · ' + name }),
        el('div', { class: 'rotor-body' }, [
          win,
          el('div', { class: 'thumbwheel' }, [
            el('button', { type: 'button', class: 'wheel-btn', 'aria-label': names[i] + ' rotor back', text: '▲', onclick: function () { turnRotor(i, -1); } }),
            el('button', { type: 'button', class: 'wheel-btn', 'aria-label': names[i] + ' rotor forward', text: '▼', onclick: function () { turnRotor(i, 1); } })
          ])
        ]),
        el('div', { class: 'ring-tag', text: 'Ring ' + pad2(s.rings[i] + 1) + ' ' + E.toChar(s.rings[i]) })
      ]);
      box.appendChild(rotor);
    });

    var uhr = $('uhrMini');
    if (s.uhr && s.uhr.enabled) {
      uhr.hidden = false;
      uhr.innerHTML = '';
      uhr.appendChild(el('button', { type: 'button', 'aria-label': 'Uhr setting down', text: '◀', onclick: function () { turnUhr(-1); } }));
      uhr.appendChild(el('div', { html: 'Uhr<b>' + pad2(s.uhr.setting) + '</b>' }));
      uhr.appendChild(el('button', { type: 'button', 'aria-label': 'Uhr setting up', text: '▶', onclick: function () { turnUhr(1); } }));
    } else {
      uhr.hidden = true;
    }
    $('textStart').textContent = s.positions.map(E.toChar).join(' ');
  }

  // the rotor windows are redrawn on every turn, so dragging and scrolling are handled once on their container.
  function attachRotorControls() {
    var box = $('rotors');
    var drag = null, wheelAcc = 0;
    function slotOf(ev) { var w = ev.target.closest && ev.target.closest('.window'); return w ? +w.getAttribute('data-slot') : -1; }
    box.addEventListener('pointerdown', function (ev) {
      var slot = slotOf(ev);
      if (slot < 0) return;
      ev.preventDefault();
      drag = { slot: slot, startY: ev.clientY, done: 0, id: ev.pointerId };
      box.setPointerCapture(ev.pointerId);
    });
    box.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var steps = Math.trunc((ev.clientY - drag.startY) / 18) - drag.done;
      if (steps !== 0) { drag.done += steps; turnRotor(drag.slot, -steps); }
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { box.addEventListener(t, function () { drag = null; }); });
    box.addEventListener('wheel', function (ev) {
      var slot = slotOf(ev);
      if (slot < 0) return;
      ev.preventDefault();
      // a mouse wheel notch turns one step, and small trackpad movements add up until they make a step.
      var dy = ev.deltaMode ? ev.deltaY * 50 : ev.deltaY;
      wheelAcc = Math.abs(dy) >= 50 ? dy : wheelAcc + dy;
      if (Math.abs(wheelAcc) >= 50) { turnRotor(slot, wheelAcc > 0 ? 1 : -1); wheelAcc = 0; }
    }, { passive: false });
  }

  /** turning a rotor by hand sets a new start position, just as an operator setting the message key would. */
  function turnRotor(slot, delta) {
    if (state.machine) {
      var pos = state.machine.getPositions();
      pos[slot] = (pos[slot] + delta + 26 * 10) % 26;
      state.machine.setPositions(pos);
      state.settings.positions = pos.slice();
    } else {
      state.settings.positions[slot] = (state.settings.positions[slot] + delta + 260) % 26;
    }
    saveSettings();
    renderRotors();
    if (state.mode === 'text') runText();
    if (drawerOpen()) renderSettingsForm();
  }

  function turnUhr(delta) {
    state.settings.uhr.setting = (state.settings.uhr.setting + delta + 40) % 40;
    rebuild(true);
  }

  function buildBoards() {
    var lb = $('lampboard'), kb = $('keyboard');
    lb.innerHTML = ''; kb.innerHTML = '';
    E.KEYBOARD_ROWS.forEach(function (row) {
      var lr = el('div', { class: 'kb-row' }), kr = el('div', { class: 'kb-row' });
      row.split('').forEach(function (c) {
        lr.appendChild(el('div', { class: 'lamp', id: 'lamp-' + c, text: c }));
        var key = el('button', { type: 'button', class: 'key', id: 'key-' + c, text: c, 'aria-label': 'Key ' + c });
        key.addEventListener('pointerdown', function (ev) { ev.preventDefault(); keyDown(c); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) {
          key.addEventListener(t, function () { if (state.heldKey === c) keyUp(); });
        });
        key.addEventListener('keydown', function (ev) {
          if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) { ev.preventDefault(); keyDown(c); }
        });
        key.addEventListener('keyup', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') keyUp(); });
        kr.appendChild(key);
      });
      lb.appendChild(lr); kb.appendChild(kr);
    });
  }

  function keyDown(c) {
    if (!state.machine || state.mode !== 'machine') return;
    if (state.heldKey) keyUp();
    var r = state.machine.press(c);
    state.heldKey = c;
    state.tapeIn += c;
    state.tapeOut += r.output;
    state.lastResult = r;
    $('key-' + c).classList.add('down');
    $('lamp-' + r.output).classList.add('lit');
    renderRotors();
    renderTape();
    renderExplain();
  }
  function keyUp() {
    document.querySelectorAll('.key.down').forEach(function (n) { n.classList.remove('down'); });
    document.querySelectorAll('.lamp.lit').forEach(function (n) { n.classList.remove('lit'); });
    state.heldKey = null;
  }

  function group5(s) { return s.replace(/(.{5})/g, '$1 ').trim(); }

  function updateExtras() {
    var x = $('extras');
    var text = state.mode === 'text';
    x.hidden = text && !state.explain;
    $('extrasTitle').textContent = text ? 'Explanation' : (state.explain ? 'Paper tape & explanation' : 'Paper tape');
    var out = text ? '' : group5(state.tapeOut);
    $('extrasPreview').textContent = out.length > 60 ? '…' + out.slice(-60) : out;
  }

  function renderTape() {
    updateExtras();
    $('tapeIn').textContent = group5(state.tapeIn);
    var out = group5(state.tapeOut);
    var t = $('tapeOut');
    t.innerHTML = '';
    if (out.length) {
      t.appendChild(document.createTextNode(out.slice(0, -1)));
      t.appendChild(el('span', { class: 'last', text: out.slice(-1) }));
    }
  }

  function resetToStart() {
    keyUp();
    if (state.machine) state.machine.setPositions(state.settings.positions);
    state.tapeIn = ''; state.tapeOut = ''; state.lastResult = null;
    renderRotors(); renderTape(); renderExplain();
  }

  // these functions draw the plugboard and handle clicks on its sockets.

  function renderPlugboard() {
    var pb = $('plugboard');
    if (!pb.childElementCount) {
      E.KEYBOARD_ROWS.forEach(function (row) {
        var r = el('div', { class: 'kb-row' });
        row.split('').forEach(function (c) {
          r.appendChild(el('button', {
            type: 'button', class: 'socket', id: 'sock-' + c, 'data-letter': c, 'aria-label': 'Plugboard socket ' + c,
            onclick: function () { onSocket(c); }
          }, [
            el('span', { class: 's-label', text: c }),
            el('span', { class: 's-face' }, [el('span', { class: 'hole big' }), el('span', { class: 'hole small' })])
          ]));
        });
        pb.appendChild(r);
      });
    }
    var pairs = currentPairs();
    var plugged = {};
    pairs.forEach(function (p) { plugged[p[0]] = true; plugged[p[1]] = true; });
    var uhr = state.settings.uhr && state.settings.uhr.enabled;
    A.split('').forEach(function (c) {
      var s = $('sock-' + c), face = s.querySelector('.s-face');
      s.classList.toggle('plugged', !!plugged[c]);
      s.classList.toggle('selected', state.selectedSocket === c);
      face.style.cssText = '';
      face.innerHTML = '<span class="hole big"></span><span class="hole small"></span>';
      s.setAttribute('aria-label', 'Plugboard socket ' + c);
    });
    pairs.forEach(function (p, i) {
      var color = CABLE_COLORS[i % CABLE_COLORS.length];
      p.forEach(function (c, end) {
        var s = $('sock-' + c), face = s.querySelector('.s-face');
        face.style.background = uhr ? (end === 0 ? '#b3261e' : '#161616') : 'linear-gradient(180deg,#3a3a3a,#151515)';
        face.style.boxShadow = '0 0 0 2px ' + (uhr && end === 1 ? '#e8e2d2' : color) + ', 0 2px 4px rgba(0,0,0,.6)';
        face.innerHTML = uhr ? '<span class="plug-num">' + (i + 1) + (end === 0 ? 'a' : 'b') + '</span>' : '';
        s.setAttribute('aria-label', 'Plugboard socket ' + c + ', cabled to ' + p[1 - end]);
      });
    });
    var hint = uhr
      ? 'Uhr attached: ' + pairs.length + ' of 10 cables. The first letter of each pair takes the red "a" plug.'
      : pairs.length + ' of 13 cables. Click two sockets to connect them; click a plugged socket to unplug.';
    if (state.selectedSocket) hint = 'Now click the socket to join with ' + state.selectedSocket + '.';
    $('plugHint').textContent = hint;
    drawCables(pairs, uhr);
  }

  function onSocket(c) {
    var pairs = currentPairs();
    var idx = -1;
    pairs.forEach(function (p, i) { if (p[0] === c || p[1] === c) idx = i; });
    var uhr = state.settings.uhr && state.settings.uhr.enabled;
    if (idx >= 0) {
      pairs.splice(idx, 1);
      state.selectedSocket = null;
    } else if (!state.selectedSocket) {
      if (pairs.length >= (uhr ? 10 : 13)) { $('plugHint').textContent = 'All cables are in use. Unplug one first.'; return; }
      state.selectedSocket = c;
      renderPlugboard();
      return;
    } else if (state.selectedSocket === c) {
      state.selectedSocket = null;
      renderPlugboard();
      return;
    } else {
      pairs.push([state.selectedSocket, c]);
      state.selectedSocket = null;
    }
    state.settings.plugboard = E.pairsToString(pairs);
    rebuild(true);
  }

  function drawCables(pairs, uhr) {
    var svg = $('cables');
    var wrap = $('plugboardWrap');
    svg.innerHTML = '';
    var box = wrap.getBoundingClientRect();
    if (!box.width) return;
    svg.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
    function centre(c) {
      var f = $('sock-' + c).querySelector('.s-face').getBoundingClientRect();
      return { x: f.left - box.left + f.width / 2, y: f.top - box.top + f.height / 2, r: f.width / 2 };
    }
    pairs.forEach(function (p, i) {
      var a = centre(p[0]), b = centre(p[1]);
      var color = CABLE_COLORS[i % CABLE_COLORS.length];
      var sag = 34 + Math.abs(a.x - b.x) * 0.12;
      var d = 'M' + a.x + ' ' + a.y + ' C' + a.x + ' ' + (a.y + sag) + ' ' + b.x + ' ' + (b.y + sag) + ' ' + b.x + ' ' + b.y;
      svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: 'rgba(0,0,0,.55)', 'stroke-width': 7, 'stroke-linecap': 'round', transform: 'translate(0,2)' }));
      svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round' }));
    });
  }

  // text mode encrypts a whole message from the start positions.

  function runText() {
    var out = $('textOut');
    out.innerHTML = '';
    state.textResults = [];
    var letters = E.cleanLetters($('textIn').value);
    if (!state.machine) { $('textHint').textContent = ''; renderTranslation('', ''); return; }
    var m = new E.Machine(state.settings);
    var grouped = $('group5').checked;
    var group = out;
    letters.split('').forEach(function (c, i) {
      var r = m.press(c);
      state.textResults.push(r);
      if (grouped && i % 5 === 0) {
        if (i > 0) out.appendChild(document.createTextNode(' '));
        group = out.appendChild(el('span', { class: 'grp' }));
      }
      group.appendChild(el('span', {
        class: 'ch' + (i === state.textSelected ? ' sel' : ''), text: r.output, 'data-i': i,
        title: c + ' → ' + r.output + ' (rotors ' + r.positions + ')'
      }));
    });
    if (state.textSelected >= state.textResults.length) state.textSelected = -1;
    renderTranslation(letters, state.textResults.map(function (r) { return r.output; }).join(''));
    $('textHint').textContent = letters.length
      ? '· ' + letters.length + ' letters' + (state.explain ? ' · click a letter to explain it' : '')
      : '';
    renderExplain();
  }

  // this shows the translation option when the message in text mode is one of the real wartime messages.
  function renderTranslation(input, output) {
    var match = null;
    PRESETS.forEach(function (p) { if (p.plain && (output === p.plain || input === p.plain)) match = p; });
    $('translateOpt').hidden = !match;
    var box = $('translation');
    box.hidden = !match || !$('showTranslation').checked;
    box.innerHTML = '';
    if (!match) return;
    box.appendChild(el('h4', { text: match.title }));
    box.appendChild(el('span', { class: 'tr-label', text: 'German' }));
    box.appendChild(el('div', { class: 'tr-german', text: match.german }));
    box.appendChild(el('span', { class: 'tr-label', text: 'English' }));
    box.appendChild(el('div', { class: 'tr-english', text: match.english }));
    box.appendChild(el('p', { class: 'tr-note', text: match.notes }));
  }

  function textOutputString() {
    var s = state.textResults.map(function (r) { return r.output; }).join('');
    return $('group5').checked ? group5(s) : s;
  }

  function copy(text) {
    if (!text) return;
    try { navigator.clipboard.writeText(text); } catch (e) { /* copying can fail in some browsers, so the error is ignored. */ }
  }

  // these functions build the step-by-step explanation of a letter.

  function currentExplainResult() {
    if (state.mode === 'text') {
      if (state.textSelected >= 0) return state.textResults[state.textSelected];
      return state.textResults.length ? state.textResults[state.textResults.length - 1] : null;
    }
    return state.lastResult;
  }

  function L(i) { return '<span class="letter">' + E.toChar(i) + '</span>'; }

  function stepText(st, model) {
    var parts = ['Before the current flows, the rotors turn: ' + spaced(st.before) + ' → ' + spaced(st.after) + '.'];
    parts.push('The right rotor always steps.');
    if (st.doubleStep) {
      parts.push('The middle rotor was sitting at its turnover notch, so it stepped again and pushed the left rotor along with it. This is the famous "double step".');
    } else if (st.rightAtNotch) {
      parts.push('The right rotor was at its turnover notch, so it carried the middle rotor one step.');
    }
    if (model === 'M4') parts.push('The Greek wheel never moves during typing.');
    return parts.join(' ');
  }
  function spaced(s) { return s.split('').join(' '); }

  function stageText(p, uhr) {
    switch (p.stage) {
      case 'keyboard': return 'You pressed ' + L(p.from) + '.';
      case 'plugboard':
        if (uhr) return 'The ' + p.label + ' routes ' + L(p.from) + ' to ' + L(p.to) + '.';
        if (p.direction === 'in') return p.swapped ? 'A plugboard cable swaps ' + L(p.from) + ' for ' + L(p.to) + '.' : L(p.from) + ' has no plugboard cable, so it passes straight through.';
        return p.swapped ? 'On the way back, the cable swaps ' + L(p.from) + ' for ' + L(p.to) + '.' : 'On the way back, ' + L(p.from) + ' has no cable and passes straight through.';
      case 'etw':
        return p.direction === 'in' ? 'The entry wheel hands ' + L(p.from) + ' to the rotors unchanged.' : 'The entry wheel hands ' + L(p.from) + ' back to the plugboard.';
      case 'rotor':
        var where = ' (window ' + E.toChar(p.position) + ', ring ' + E.toChar(p.ring) + ')';
        var offset = (p.position - p.ring + 26) % 26;
        var turn = offset ? 'Because the rotor is turned ' + offset + ' step' + (offset === 1 ? '' : 's') + ' from its ring setting, ' + L(p.from) + ' meets the rotor\'s internal contact ' + L(p.contact) + ', ' : L(p.from) + ' meets internal contact ' + L(p.contact) + ', ';
        return (p.direction === 'in' ? '' : 'Back through ') + '<b>' + p.label + '</b>' + where + ': ' + turn +
          'which is wired ' + (p.direction === 'in' ? 'to ' : 'back to ') + L(p.wired) + ' and leaves the rotor as ' + L(p.to) + '.';
      case 'reflector': return 'The reflector (' + p.label + ') turns the current around: ' + L(p.from) + ' comes back as ' + L(p.to) + '.';
      case 'lamp': return 'Lamp ' + L(p.from) + ' lights up.';
    }
    return '';
  }

  function renderExplain() {
    var panel = $('explainPanel');
    panel.hidden = !state.explain;
    updateExtras();
    if (!state.explain) return;
    var r = currentExplainResult();
    panel.innerHTML = '';
    if (!r) {
      panel.appendChild(el('h3', { text: 'Explain mode' }));
      panel.appendChild(el('p', { class: 'empty', text: state.mode === 'text'
        ? 'Type a message, then click any output letter to see how it was produced.'
        : 'Press a key and you will see the current\'s path through the machine, step by step.' }));
      return;
    }
    var uhr = state.settings.uhr && state.settings.uhr.enabled;
    panel.appendChild(el('h3', { html: 'How ' + L(E.toIndex(r.input)) + ' became ' + L(E.toIndex(r.output)) }));
    panel.appendChild(el('p', { class: 'ex-step', text: stepText(r.stepping, state.settings.model) }));
    var grid = el('div', { class: 'ex-grid' });
    var left = el('div');
    left.appendChild(buildDiagram(r));
    left.appendChild(el('div', { class: 'legend', html:
      '<span><span class="sw" style="background:var(--path-in)"></span>Into the machine</span>' +
      '<span><span class="sw" style="background:var(--path-out)"></span>Back out to the lamp</span>' }));
    grid.appendChild(left);
    var ol = el('ol');
    var turned = false;
    r.path.forEach(function (p) {
      if (p.stage === 'reflector') turned = true;
      ol.appendChild(el('li', { class: turned && p.stage !== 'reflector' ? 'li-out' : 'li-in', html: stageText(p, uhr) }));
    });
    grid.appendChild(ol);
    panel.appendChild(grid);

    var opt = el('input', { type: 'checkbox', id: 'wiringToggle' });
    opt.checked = state.wiring;
    opt.addEventListener('change', function () { state.wiring = opt.checked; renderExplain(); });
    panel.appendChild(el('label', { class: 'check wiring-opt' }, [opt, ' Show the wiring inside each rotor as a table']));
    if (state.wiring) panel.appendChild(buildWiringTables(r));
  }

  /** builds one table per rotor and one for the reflector, with the letter's way in and way back highlighted. */
  function buildWiringTables(r) {
    var box = el('div', { class: 'wiring' });
    box.appendChild(el('p', { class: 'wiring-intro', text: 'Each column is one of the 26 contacts. Going in, the current enters a rotor on its right side, is shifted by the rotor\'s offset (window letter minus ring letter) to a contact on the turning core, follows the fixed wire, and is shifted back as it leaves on the left. On the way back it runs the same table from the bottom row up. The amber column is the way in and the blue column is the way back.' }));
    var n = state.settings.rotors.length;
    for (var slot = n - 1; slot >= 0; slot--) {
      var pin = null, pout = null;
      r.path.forEach(function (p) {
        if (p.stage === 'rotor' && p.slot === slot) { if (p.direction === 'in') pin = p; else pout = p; }
      });
      if (pin && pout) box.appendChild(rotorTable(pin, pout, slot, n));
    }
    var refl = r.path.filter(function (p) { return p.stage === 'reflector'; })[0];
    if (refl) box.appendChild(reflectorTable(refl));
    return box;
  }

  function rotorTable(pin, pout, slot, n) {
    var wiring = E.ROTORS[pin.rotor].wiring;
    var shift = (pin.position - pin.ring + 26) % 26;
    var rows = [[], [], [], []];
    for (var x = 0; x < 26; x++) {
      var contact = (x + shift) % 26;
      var wired = E.toIndex(wiring[contact]);
      rows[0].push(x); rows[1].push(contact); rows[2].push(wired); rows[3].push((wired - shift + 26) % 26);
    }
    var labels = ['Enters on the right', 'Core contact', 'Wired to', 'Leaves on the left'];
    var title = slotNames(n)[slot] + ' rotor ' + pin.rotor;
    var info = 'window ' + E.toChar(pin.position) + ', ring ' + E.toChar(pin.ring) + ', offset ' + shift;
    var note = 'In: ' + E.toChar(pin.from) + ' → contact ' + E.toChar(pin.contact) + ' → wire to ' + E.toChar(pin.wired) + ' → out as ' + E.toChar(pin.to) +
      '. Back: ' + E.toChar(pout.from) + ' enters on the left, so it follows the column where the bottom row is ' + E.toChar(pout.from) + ' and comes out on the right as ' + E.toChar(pout.to) + '.';
    return wiringBlock(title, info, labels, rows, pin.from, pout.to, note);
  }

  function reflectorTable(p) {
    var map = state.settings.reflector === 'D'
      ? E.buildUkwD(state.settings.ukwd)
      : E.REFLECTORS[state.settings.reflector].wiring.split('').map(E.toIndex);
    var rows = [[], []];
    for (var x = 0; x < 26; x++) { rows[0].push(x); rows[1].push(map[x]); }
    var note = 'The reflector does not turn and simply swaps letters in pairs, so ' + E.toChar(p.from) + ' comes back as ' + E.toChar(p.to) + ' and the current starts its way back.';
    return wiringBlock('Reflector ' + p.label, 'fixed, never turns', ['Comes in as', 'Goes back as'], rows, p.from, -1, note, true);
  }

  // the reflector uses one column, with the way in on its top cell and the way back on its bottom cell.
  function wiringBlock(title, info, labels, rows, colIn, colOut, note, split) {
    var table = el('table', { class: 'wiring-table' });
    rows.forEach(function (row, ri) {
      var tr = el('tr', {}, [el('th', { scope: 'row', text: labels[ri] })]);
      row.forEach(function (v, x) {
        var cls = x === colIn ? (split && ri > 0 ? 'hl-out' : 'hl-in') : (x === colOut ? 'hl-out' : '');
        tr.appendChild(el('td', { class: cls, text: E.toChar(v) }));
      });
      table.appendChild(tr);
    });
    return el('div', { class: 'wiring-block' }, [
      el('h4', {}, [title + ' ', el('span', { class: 'muted', text: '(' + info + ')' })]),
      el('div', { class: 'wiring-scroll' }, [table]),
      el('p', { class: 'wiring-note', text: note })
    ]);
  }

  /** draws the signal path as columns for the keys, plugboard, entry wheel, rotors and reflector. */
  function buildDiagram(r) {
    var n = state.settings.rotors.length;
    var uhr = state.settings.uhr && state.settings.uhr.enabled;
    var cols = [{ head: 'Keys', sub: 'Lamps' }, { head: uhr ? 'Uhr' : 'Plugs', sub: uhr ? pad2(state.settings.uhr.setting) : 'Stecker' }, { head: 'Entry', sub: 'ETW' }];
    for (var i = n - 1; i >= 0; i--) {
      cols.push({ head: state.settings.rotors[i], sub: 'at ' + E.toChar(r.path.filter(function (p) { return p.stage === 'rotor' && p.slot === i; })[0].position) });
    }
    cols.push({ head: 'UKW', sub: state.settings.reflector.replace('-thin', ' thin') });

    var W = 640, top = 40, rowH = 13, H = top + 26 * rowH + 12;
    var left = 26, colW = 34;
    var gap = (W - left - 10 - colW * cols.length) / (cols.length - 1);
    function cx(k) { return left + k * (colW + gap); }
    function ry(letter) { return top + letter * rowH + rowH / 2; }

    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Signal path diagram' });
    for (var l = 0; l < 26; l++) {
      var t = svgEl('text', { x: 4, y: ry(l) + 4, class: 'ex-svg-text' }); t.textContent = A[l]; svg.appendChild(t);
    }
    cols.forEach(function (c, k) {
      svg.appendChild(svgEl('rect', { x: cx(k), y: top - 4, width: colW, height: 26 * rowH + 8, rx: 5, class: 'ex-svg-col' }));
      var h = svgEl('text', { x: cx(k) + colW / 2, y: 14, 'text-anchor': 'middle', class: 'ex-svg-head' }); h.textContent = c.head; svg.appendChild(h);
      var s = svgEl('text', { x: cx(k) + colW / 2, y: 28, 'text-anchor': 'middle', class: 'ex-svg-sub' }); s.textContent = c.sub; svg.appendChild(s);
    });

    // this finds the diagram column for each stage of the path.
    function colOf(p) {
      if (p.stage === 'keyboard' || p.stage === 'lamp') return 0;
      if (p.stage === 'plugboard') return 1;
      if (p.stage === 'etw') return 2;
      if (p.stage === 'rotor') return 3 + (n - 1 - p.slot);
      return cols.length - 1;
    }
    function trace(stages, color, forward) {
      var pts = [];
      stages.forEach(function (p) {
        var k = colOf(p), x0 = cx(k), x1 = cx(k) + colW;
        if (p.stage === 'keyboard') { pts.push([x0 + colW / 2, ry(p.from)], [x1, ry(p.to)]); return; }
        if (p.stage === 'lamp') { pts.push([x1, ry(p.from)], [x0 + colW / 2, ry(p.to)]); return; }
        if (p.stage === 'reflector') { pts.push([x0, ry(p.from)], [x0 + colW * 0.6, ry(p.from)], [x0 + colW * 0.6, ry(p.to)], [x0, ry(p.to)]); return; }
        if (forward) pts.push([x0, ry(p.from)], [x1, ry(p.to)]);
        else pts.push([x1, ry(p.from)], [x0, ry(p.to)]);
      });
      svg.appendChild(svgEl('polyline', { points: pts.map(function (q) { return q.join(','); }).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      pts.forEach(function (q) { svg.appendChild(svgEl('circle', { cx: q[0], cy: q[1], r: 2.6, fill: color })); });
    }
    var ri = r.path.findIndex(function (p) { return p.stage === 'reflector'; });
    trace(r.path.slice(0, ri + 1), 'var(--path-in)', true);
    trace(r.path.slice(ri + 1), 'var(--path-out)', false);

    // this marks the pressed key and the lit lamp on the diagram.
    [[r.input, 'var(--path-in)'], [r.output, 'var(--path-out)']].forEach(function (pair) {
      var y = ry(E.toIndex(pair[0]));
      svg.appendChild(svgEl('circle', { cx: cx(0) + colW / 2, cy: y, r: 7, fill: pair[1] }));
      var t = svgEl('text', { x: cx(0) + colW / 2, y: y + 3.5, 'text-anchor': 'middle', fill: '#fff', 'font-size': 10, 'font-weight': 700, 'font-family': 'monospace' });
      t.textContent = pair[0];
      svg.appendChild(t);
    });
    return svg;
  }

  // these functions build the settings drawer.

  function drawerOpen() { return $('drawer').classList.contains('open'); }
  function openDrawer() {
    renderSettingsForm();
    $('drawer').classList.add('open');
    $('drawer').setAttribute('aria-hidden', 'false');
    $('drawer').inert = false;
    $('scrim').hidden = false;
    $('closeDrawer').focus();
  }
  function closeDrawer() {
    var wasOpen = drawerOpen();
    $('drawer').classList.remove('open');
    $('drawer').setAttribute('aria-hidden', 'true');
    $('drawer').inert = true;
    $('scrim').hidden = true;
    if (wasOpen) $('settingsBtn').focus();
  }

  function option(value, label, selected) {
    var o = el('option', { value: value, text: label });
    if (selected) o.selected = true;
    return o;
  }

  function changeModel(model, fullReset) {
    var old = state.settings;
    var s = E.defaultSettings(model);
    if (!fullReset) { s.plugboard = old.plugboard; s.ukwd = old.ukwd; }
    state.settings = s;
    state.selectedSocket = null;
    state.tapeIn = ''; state.tapeOut = ''; state.lastResult = null;
    rebuild(false);
  }

  function renderSettingsForm() {
    var s = state.settings;
    var model = E.MODELS[s.model];
    var f = $('settingsForm');
    var scroll = f.scrollTop;
    f.innerHTML = '';

    // this section lets the user choose the machine model.
    var fsModel = el('fieldset', { class: 'fs' }, [el('legend', { text: 'Machine' })]);
    var cards = el('div', { class: 'model-cards' });
    Object.keys(E.MODELS).forEach(function (k) {
      var m = E.MODELS[k];
      cards.appendChild(el('button', { type: 'button', class: 'model-card' + (k === s.model ? ' on' : ''), onclick: function () { if (k !== s.model) changeModel(k); } },
        [el('b', { text: m.name }), el('span', { text: m.description })]));
    });
    fsModel.appendChild(cards);
    f.appendChild(fsModel);

    // this section lets the user choose the reflector.
    var fsRef = el('fieldset', { class: 'fs' }, [el('legend', { text: 'Reflector (Umkehrwalze)' })]);
    var refSel = el('select', { 'aria-label': 'Reflector' });
    model.reflectors.forEach(function (k) {
      refSel.appendChild(option(k, E.REFLECTORS[k].label + ': ' + E.REFLECTORS[k].info, k === s.reflector));
    });
    refSel.addEventListener('change', function () { s.reflector = refSel.value; rebuild(true); });
    fsRef.appendChild(refSel);
    if (s.reflector === 'D') {
      fsRef.appendChild(el('p', { class: 'help', text: 'Enter the 12 pairs exactly as a German key sheet lists them, in the reflector\'s own lettering (no J or Y). One further pair is wired permanently inside the reflector.' }));
      var ukw = el('input', { type: 'text', class: 'mono', value: s.ukwd, 'aria-label': 'UKW-D pairs', spellcheck: 'false' });
      ukw.addEventListener('change', function () { s.ukwd = ukw.value.toUpperCase(); rebuild(true); });
      fsRef.appendChild(ukw);
    }
    f.appendChild(fsRef);

    // this section lets the user choose the rotors, ring settings and start positions.
    var fsRot = el('fieldset', { class: 'fs' }, [el('legend', { text: 'Rotors (Walzenlage)' })]);
    fsRot.appendChild(el('p', { class: 'help', text: 'Left to right as seen from the operator. Choosing a rotor that is already in another slot swaps the two.' }));
    var table = el('table', { class: 'rotor-table' });
    table.appendChild(el('tr', {}, [el('th', { text: 'Slot' }), el('th', { text: 'Rotor' }), el('th', { text: 'Ring setting' }), el('th', { text: 'Start' })]));
    var names = slotNames(model.slots);
    s.rotors.forEach(function (name, i) {
      var isGreek = model.greek.length && i === 0;
      var choices = isGreek ? model.greek : model.rotors;
      var rs = el('select', { 'aria-label': names[i] + ' rotor' });
      choices.forEach(function (c) { rs.appendChild(option(c, c, c === name)); });
      rs.addEventListener('change', function () {
        var other = s.rotors.indexOf(rs.value);
        if (other >= 0 && other !== i) s.rotors[other] = s.rotors[i];
        s.rotors[i] = rs.value;
        rebuild(true);
      });
      var ring = el('select', { 'aria-label': names[i] + ' ring setting' });
      for (var k = 0; k < 26; k++) ring.appendChild(option(k, pad2(k + 1) + ' ' + A[k], k === s.rings[i]));
      ring.addEventListener('change', function () { s.rings[i] = +ring.value; rebuild(true); });
      var pos = el('select', { 'aria-label': names[i] + ' start position' });
      for (k = 0; k < 26; k++) pos.appendChild(option(k, A[k] + ' ' + pad2(k + 1), k === s.positions[i]));
      pos.addEventListener('change', function () {
        s.positions[i] = +pos.value;
        if (state.machine) state.machine.setPositions(s.positions);
        saveSettings(); renderRotors(); if (state.mode === 'text') runText();
      });
      table.appendChild(el('tr', {}, [el('td', { text: names[i] }), el('td', {}, [rs]), el('td', {}, [ring]), el('td', {}, [pos])]));
    });
    fsRot.appendChild(table);
    var notchInfo = s.rotors.map(function (r) {
      var n = E.ROTORS[r].notches;
      return r + (n ? ' turns over at ' + n.split('').join(' and ') : ' never turns over');
    }).join('; ');
    fsRot.appendChild(el('p', { class: 'help', text: notchInfo + '.' }));
    f.appendChild(fsRot);

    // this section lets the user type plugboard pairs.
    var fsPlug = el('fieldset', { class: 'fs' }, [el('legend', { text: 'Plugboard (Steckerbrett)' })]);
    fsPlug.appendChild(el('p', { class: 'help', text: 'Pairs of letters, for example "AV BS CG". Up to 13 cables; 10 was standard from 1939. You can also plug cables directly on the machine.' }));
    var plugIn = el('input', { type: 'text', class: 'mono', value: s.plugboard, 'aria-label': 'Plugboard pairs', spellcheck: 'false' });
    plugIn.addEventListener('change', function () { s.plugboard = E.pairsToString(safePairs(plugIn.value)); state.selectedSocket = null; rebuild(true); });
    fsPlug.appendChild(el('div', { class: 'inline' }, [plugIn, el('button', { type: 'button', class: 'btn', text: 'Clear', onclick: function () { s.plugboard = ''; rebuild(true); } })]));
    f.appendChild(fsPlug);

    // this section attaches the uhr and sets its dial.
    if (model.uhr) {
      var fsUhr = el('fieldset', { class: 'fs' }, [el('legend', { text: 'Enigma Uhr (1944)' })]);
      fsUhr.appendChild(el('p', { class: 'help', text: 'An attachment that replaced the 10 plugboard cables with a 40-position dial, making the plugboard non-reciprocal. Setting 00 behaves like ordinary cables. In each pair the first letter takes the red "a" plug and the second the black "b" plug.' }));
      var en = el('input', { type: 'checkbox' });
      en.checked = !!s.uhr.enabled;
      en.addEventListener('change', function () { s.uhr.enabled = en.checked; rebuild(true); });
      var set = el('input', { type: 'number', min: 0, max: 39, value: s.uhr.setting, 'aria-label': 'Uhr setting' });
      set.addEventListener('change', function () {
        var v = Math.max(0, Math.min(39, parseInt(set.value, 10) || 0));
        s.uhr.setting = v; rebuild(true);
      });
      fsUhr.appendChild(el('div', { class: 'inline' }, [el('label', { class: 'check' }, [en, ' Attach the Uhr']), el('label', { class: 'check' }, ['Setting', set])]));
      f.appendChild(fsUhr);
    }

    if (state.errors.length) {
      var ul = el('ul');
      state.errors.forEach(function (e) { ul.appendChild(el('li', { text: e })); });
      f.appendChild(el('div', { class: 'errors' }, [el('b', { text: 'Fix these to use the machine:' }), ul]));
    }

    // this section loads real wartime messages as examples.
    var fsEx = el('fieldset', { class: 'fs' }, [el('legend', { text: 'Try a real message' })]);
    fsEx.appendChild(el('p', { class: 'help', text: 'Loads the historical settings and ciphertext into Text mode so you can watch it decrypt.' }));
    var pb = el('div', { class: 'preset-btns' });
    PRESETS.forEach(function (p) {
      pb.appendChild(el('button', { type: 'button', class: 'btn', onclick: function () { loadPreset(p); } }, [el('b', { text: p.title }), el('br'), el('span', { class: 'muted', text: p.note })]));
    });
    fsEx.appendChild(pb);
    fsEx.appendChild(el('div', { class: 'row-btns' }, [el('button', { type: 'button', class: 'btn', text: 'Reset all settings', onclick: function () { changeModel(s.model, true); } })]));
    f.appendChild(fsEx);

    f.scrollTop = scroll;
  }

  function safePairs(text) {
    var letters = E.cleanLetters(text), seen = {}, out = [];
    for (var i = 0; i + 1 < letters.length; i += 2) {
      var a = letters[i], b = letters[i + 1];
      if (a === b || seen[a] || seen[b]) continue;
      seen[a] = seen[b] = true;
      out.push([a, b]);
    }
    return out.slice(0, 13);
  }

  var PRESETS = [
    {
      title: 'Operation Barbarossa, July 1941',
      note: 'German Army, Enigma I. Message key BLA.',
      settings: { model: 'I', reflector: 'B', rotors: ['II', 'IV', 'V'], rings: [1, 20, 11], positions: [1, 11, 0],
        plugboard: 'AV BS CG DL FU HZ IN KM OW RX', ukwd: E.UKWD_DEFAULT, uhr: { enabled: false, setting: 0 } },
      plain: 'AUFKLXABTEILUNGXVONXKURTINOWAXKURTINOWAXNORDWESTLXSEBEZXSEBEZXUAFFLIEGERSTRASZERIQTUNGXDUBROWKIXDUBROWKIXOPOTSCHKAXOPOTSCHKAXUMXEINSAQTDREINULLXUHRANGETRETENXANGRIFFXINFXRGTX',
      german: 'Aufkl. Abteilung von Kurtinowa, Kurtinowa, nordwestl. Sebez, Sebez, auf Fliegerstraße Richtung Dubrowki, Dubrowki, Opotschka, Opotschka. Um 18:30 Uhr angetreten. Angriff Inf. Rgt. …',
      english: 'Reconnaissance unit from Kurtinowa, northwest of Sebezh, on the flight corridor towards Dubrowki and Opochka. Set off at 18:30. Attack by the infantry regiment…',
      notes: 'This is the first part of a two-part report from the first weeks of the invasion of the Soviet Union, and the sentence carries on in the second part. Place names were sent twice so a garbled letter could not change them. X stands for a space or full stop, Q for CH, and SZ for ß.',
      text: 'EDPUD NRGYS ZRCXN UYTPO MRMBO FKTBZ REZKM LXLVE FGUEY SIOZV EQMIK UBPMM YLKLT TDEIS MDICA GYKUA CTCDO MOHWX MUUIA UBSTS LRNBZ SZWNR FXWFY SSXJZ VIJHI DISHP RKLKA YUPAD TXQSP INQMA TLPIF SVKDA SCTAC DPBOP VHJK'
    },
    {
      title: 'Luftwaffe signal with UKW-D, 1944',
      note: 'Enigma I with the rewirable reflector. First 40 letters.',
      settings: { model: 'I', reflector: 'D', rotors: ['I', 'II', 'V'], rings: [15, 11, 23], positions: [11, 14, 20],
        plugboard: 'AJ CP DO FU GI MX QZ RW SV TY', ukwd: 'AV BO CT DM EZ FN GX HQ IS KR LU PW', uhr: { enabled: false, setting: 0 } },
      plain: 'FOLGENDEBEGRIFFEFUERDIEVERSQIEDENENEINSA',
      german: 'Folgende Begriffe für die verschiedenen Einsa…',
      english: 'The following terms for the various operations…',
      notes: 'Only the first 40 letters of this Luftwaffe signal are included, so the sentence stops partway through a word. Q stands for CH, as in VERSQIEDENEN for verschiedenen.',
      text: 'KTZDY UXZIP BGGNL PHSBC GBJLM OJWJU YHXPY FKYUV'
    },
    {
      title: 'U-boat signal, 1942',
      note: 'Kriegsmarine, Enigma M4 with Beta and thin reflector B.',
      settings: { model: 'M4', reflector: 'B-thin', rotors: ['Beta', 'II', 'IV', 'I'], rings: [0, 0, 0, 21], positions: [21, 9, 13, 0],
        plugboard: 'AT BL DF GJ HM NW OP QY RZ VX', ukwd: E.UKWD_DEFAULT, uhr: { enabled: false, setting: 0 } },
      plain: 'VONVONJLOOKSJHFFTTTEINSEINSDREIZWOYYQNNSNEUNINHALTXXBEIANGRIFFUNTERWASSERGEDRUECKTYWABOSXLETZTERGEGNERSTANDNULACHTDREINULUHRMARQUANTONJOT',
      german: 'Von von „Looks“. FT 1132/19. Inhalt: Bei Angriff unter Wasser gedrückt, Wabos. Letzter Gegnerstand 08:30 Uhr, Mar. Qu. AJ …',
      english: 'From Looks. Radio signal 1132/19. Contents: forced to dive during the attack, depth charges. Last enemy position at 08:30, naval grid square AJ…',
      notes: 'Kapitänleutnant Hartwig Looks commanded U-264, and the M4 Project broke this signal in 2006. The full message goes on to give the grid number, course and weather, but only the first 137 letters are included here. FT means Funktelegramm (radio signal), Wabos means Wasserbomben (depth charges) and Mar. Qu. means Marinequadrat (naval grid square).',
      text: 'NCZWV USXPN YMINH ZXMQX SFWXW LKJAH SHNMC OCCAK UQPMK CSMHK SEINJ USBLK IOSXC KUBHM LLXCS JUSRR DVKOH ULXWC CBGVL IYXEO AHXRH KKFVD REWEZ LXOBA FGYUJ QUKGR TVUKA ME'
    }
  ];

  function loadPreset(p) {
    state.settings = JSON.parse(JSON.stringify(p.settings));
    state.tapeIn = ''; state.tapeOut = ''; state.lastResult = null; state.textSelected = -1;
    $('textIn').value = p.text;
    rebuild(false);
    setMode('text');
    closeDrawer();
  }

  // these functions switch between machine mode and text mode.

  function setMode(mode) {
    keyUp();
    state.mode = mode;
    document.querySelectorAll('.seg button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === mode); });
    $('machineView').hidden = mode !== 'machine';
    $('textView').hidden = mode !== 'text';
    $('tapeSection').hidden = mode !== 'machine';
    if (state.machine && state.machine.rotors.length === state.settings.positions.length) state.machine.setPositions(state.settings.positions);
    state.tapeIn = ''; state.tapeOut = ''; state.lastResult = null;
    renderRotors(); renderTape();
    if (mode === 'text') runText(); else renderExplain();
    renderPlugboard();
  }

  // this section connects the page's buttons and keys to the functions above.

  // this function draws the carved logo, a toothed brass rotor beside the word enigma.
  function renderLogo() {
    var stops = ['#f6dfa0', '#c99a45', '#8a6424', '#d9b46a'], rim = '#4a3410';
    var teeth = 24, ro = 23, ri = 20, d = '';
    for (var t = 0; t < teeth * 2; t++) {
      var r = t % 2 ? ri : ro;
      var a0 = (t / (teeth * 2)) * Math.PI * 2, a1 = ((t + 1) / (teeth * 2)) * Math.PI * 2;
      d += (t ? 'L' : 'M') + (24 + r * Math.cos(a0)).toFixed(2) + ' ' + (24 + r * Math.sin(a0)).toFixed(2) +
           'L' + (24 + r * Math.cos(a1)).toFixed(2) + ' ' + (24 + r * Math.sin(a1)).toFixed(2);
    }
    var svg = '<svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="g5" x1="0" y1="0" x2="0" y2="1">' +
      stops.map(function (s, i) { return '<stop offset="' + (i / (stops.length - 1)) + '" stop-color="' + s + '"/>'; }).join('') +
      '</linearGradient></defs><path d="' + d + 'Z" fill="url(#g5)" stroke="' + rim + '" stroke-width=".8"/>' +
      '<circle cx="24" cy="24" r="15" fill="none" stroke="' + rim + '" stroke-width="1" opacity=".6"/>' +
      '<rect x="17" y="15" width="14" height="18" rx="2.5" fill="#f4ead0" stroke="' + rim + '" stroke-width="1"/>' +
      '<text x="24" y="29" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="13" fill="#1b130a">E</text></svg>';
    $('logo').innerHTML = '<span class="logo logo-carved">' + svg + '<span class="stack"><span class="word">ENIGMA</span><small>Chiffriermaschine</small></span></span>';
  }

  function init() {
    buildBoards();
    renderLogo();
    attachRotorControls();
    $('drawer').inert = true;
    document.querySelectorAll('.seg button').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
    });
    $('explainToggle').addEventListener('change', function (ev) {
      state.explain = ev.target.checked;
      if (state.explain) $('extras').open = true;
      if (state.mode === 'text') runText(); else renderExplain();
    });
    $('settingsBtn').addEventListener('click', openDrawer);
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('scrim').addEventListener('click', closeDrawer);
    $('resetBtn').addEventListener('click', resetToStart);
    $('copyTape').addEventListener('click', function () { copy(group5(state.tapeOut)); });
    $('copyText').addEventListener('click', function () { copy(textOutputString()); });
    $('clearText').addEventListener('click', function () { $('textIn').value = ''; state.textSelected = -1; runText(); });
    $('textIn').addEventListener('input', function () { runText(); });
    $('group5').addEventListener('change', runText);
    $('showTranslation').addEventListener('change', runText);
    $('textOut').addEventListener('click', function (ev) {
      var t = ev.target.closest('.ch');
      if (!t) return;
      state.textSelected = +t.getAttribute('data-i');
      if (!state.explain) { state.explain = true; $('explainToggle').checked = true; }
      $('extras').open = true;
      runText();
      $('extras').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && drawerOpen()) { closeDrawer(); return; }
      if (state.mode !== 'machine' || drawerOpen() || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var tag = (ev.target.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'select' || (tag === 'input' && ev.target.type !== 'checkbox')) return;
      var c = (ev.key || '').toUpperCase();
      if (c.length === 1 && A.indexOf(c) >= 0) {
        ev.preventDefault();
        if (!ev.repeat) keyDown(c);
      }
    });
    document.addEventListener('keyup', function (ev) {
      var c = (ev.key || '').toUpperCase();
      if (state.heldKey && c === state.heldKey) keyUp();
    });
    window.addEventListener('blur', keyUp);
    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { drawCables(currentPairs(), state.settings.uhr && state.settings.uhr.enabled); }, 80);
    });

    rebuild(false);
  }

  init();
})();
