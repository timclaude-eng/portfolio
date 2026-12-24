// Keeps an app's data in this browser, with sample data to try and undo. Shared by the rota and customer service apps.
(function (root) {
  "use strict";
  root.createStore = function ({ key, empty, sample, valid }) {
    let state, isSample, past = [];

    function load() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(key)); } catch (e) { /* unreadable or blocked: use the sample */ }
      isSample = !(saved && valid(saved));
      state = isSample ? sample() : saved;
      past = [];
    }
    // The sample is never saved, so it can't get mixed up with real data.
    function save() {
      if (isSample) return true;
      try { localStorage.setItem(key, JSON.stringify(state)); return true; } catch (e) { return false; }
    }
    load();
    return {
      get state() { return state; },
      get isSample() { return isSample; },
      get canUndo() { return past.length > 0; },
      // If fn throws, nothing changes. Returns false if the browser wouldn't save.
      change(fn) { const next = fn(state); past.push(state); state = next; return save(); },
      undo() { if (past.length) state = past.pop(); return save(); },
      useSample(on) { isSample = on; state = on ? sample() : empty(); past = []; return save(); },
      // Another tab changed the data, so show its version instead of overwriting it.
      onOtherTab(fn) { window.addEventListener("storage", (e) => { if (e.key === key) { load(); fn(); } }); },
    };
  };
})(window);
