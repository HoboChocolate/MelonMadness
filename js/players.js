/* Melon Madness - players and high scores.
 *
 * Everything lives in the browser's local storage on this machine. There is
 * no server and nothing leaves the computer, so "high scores" means whoever
 * plays on this browser. Timed and free play are scored separately, because
 * a run with no clock is not the same achievement. */

var Players = (function () {

  var MAX_NAME = 14;
  var store = { list: [], current: null };

  function blank(name) {
    return { name: name, timed: { score: 0, level: 0 }, free: { score: 0, level: 0 } };
  }

  function clean(name) {
    return String(name || '')
      .replace(/[\u0000-\u001f]/g, '')
      .trim()
      .slice(0, MAX_NAME);
  }

  function save() {
    try {
      localStorage.setItem(CONFIG.storage.players, JSON.stringify(store.list));
      localStorage.setItem(CONFIG.storage.player, store.current || '');
    } catch (e) { /* storage blocked - scores just won't survive the session */ }
  }

  function load() {
    var raw = null, cur = null, legacy = 0, legacyFree = 0;
    try {
      raw = localStorage.getItem(CONFIG.storage.players);
      cur = localStorage.getItem(CONFIG.storage.player);
      legacy = parseInt(localStorage.getItem(CONFIG.storage.best) || '0', 10) || 0;
      legacyFree = parseInt(localStorage.getItem(CONFIG.storage.bestFree) || '0', 10) || 0;
    } catch (e) { /* storage blocked */ }

    if (raw) {
      try { store.list = JSON.parse(raw) || []; } catch (e) { store.list = []; }
    }
    if (!Array.isArray(store.list)) store.list = [];

    // tidy anything odd that might be in storage
    store.list = store.list.filter(function (p) { return p && clean(p.name); }).map(function (p) {
      var fixed = blank(clean(p.name));
      ['timed', 'free'].forEach(function (m) {
        if (p[m]) {
          fixed[m].score = parseInt(p[m].score, 10) || 0;
          fixed[m].level = parseInt(p[m].level, 10) || 0;
        }
      });
      return fixed;
    });

    // carry over the single score kept before players existed
    if (!store.list.length && (legacy || legacyFree)) {
      var first = blank('Player 1');
      first.timed.score = legacy;
      first.free.score = legacyFree;
      store.list.push(first);
    }

    if (!store.list.length) store.list.push(blank('Player 1'));

    store.current = clean(cur);
    if (!find(store.current)) store.current = store.list[0].name;
  }

  function find(name) {
    name = clean(name);
    for (var i = 0; i < store.list.length; i++) {
      if (store.list[i].name.toLowerCase() === name.toLowerCase()) return store.list[i];
    }
    return null;
  }

  load();

  return {
    all: function () { return store.list.slice(); },

    current: function () { return find(store.current) || store.list[0]; },

    currentName: function () { return (find(store.current) || store.list[0]).name; },

    setCurrent: function (name) {
      var p = find(name);
      if (!p) return false;
      store.current = p.name;
      save();
      return true;
    },

    /* Returns the name actually used, which may differ from what was asked
       for if it was blank or already taken. */
    add: function (name) {
      var wanted = clean(name) || 'Player ' + (store.list.length + 1);
      var unique = wanted;
      var n = 2;
      while (find(unique)) { unique = wanted.slice(0, MAX_NAME - 2) + ' ' + n; n++; }
      store.list.push(blank(unique));
      store.current = unique;
      save();
      return unique;
    },

    remove: function (name) {
      var p = find(name);
      if (!p || store.list.length < 2) return false;
      store.list = store.list.filter(function (q) { return q !== p; });
      if (store.current === p.name) store.current = store.list[0].name;
      save();
      return true;
    },

    best: function (mode) {
      var p = this.current();
      return (p[mode === 'free' ? 'free' : 'timed'] || {}).score || 0;
    },

    /* Called whenever a run ends or a level is cleared. Keeps the best of
       each, so a long run that scored less doesn't wipe a better one. */
    record: function (mode, score, level) {
      var p = this.current();
      var slot = p[mode === 'free' ? 'free' : 'timed'];
      var changed = false;
      if (score > slot.score) { slot.score = score; changed = true; }
      if (level > slot.level) { slot.level = level; changed = true; }
      if (changed) save();
      return changed;
    },

    /* Everyone who has a score in this mode, best first. */
    table: function (mode) {
      var key = mode === 'free' ? 'free' : 'timed';
      return store.list
        .map(function (p) {
          return { name: p.name, score: p[key].score, level: p[key].level };
        })
        .filter(function (row) { return row.score > 0; })
        .sort(function (a, b) { return b.score - a.score; });
    }
  };
})();
