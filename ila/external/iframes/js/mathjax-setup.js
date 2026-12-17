// external/iframes/js/mathjax-setup.js
// Shared MathJax setup for all converted ILA demos.
// Load with a plain (not defer/async) <script> in <head>, before demo code.

// MathJax build URL. Keep this IDENTICAL to the URL the book page loads, so the
// iframes reuse the copy the book has already downloaded (same URL = same
// cache entry). If the book pins a version, pin it here too.
var MATHJAX_SRC = 'https://cdn.jsdelivr.net/npm/mathjax@4/tex-mml-chtml.js';

// Longest time a demo waits for the book page's MathJax before starting anyway.
var PARENT_WAIT_MS = 15000;

(function () {
  // Book-wide macros. Copy definitions from the book's docinfo.
  var bookMacros = {
    // R: '\\mathbb{R}',
    // mhp: ['\\class{theme-math-highlight-purple}{#1}', 1],
  };
  // Optional per-demo additions: set window.MATHJAX_EXTRA_MACROS before this file.
  var macros = Object.assign({}, bookMacros, window.MATHJAX_EXTRA_MACROS || {});

  window.MathJax = {
    tex: {
      inlineMath: [['\\(', '\\)']],
      packages:   { '[+]': ['color'] },
      macros:     macros
    },
    loader:  { load: ['[tex]/color'] },
    startup: { typeset: false }
  };
})();

// ── Start gate ──────────────────────────────────────────────────────────────
// A page with several demos is slow because every iframe does heavy work at
// the same time as the book page: building MathBox/WebGL scenes, starting
// render loops, and loading and starting its own MathJax. Same-site iframes
// share the book page's main thread, so all of this delays the book's own
// typesetting.
//
// demoGate resolves only when ALL of these hold:
//   1. this iframe has finished loading (so it no longer delays the book
//      page's load event);
//   2. the book page's MathJax has finished its startup typesetting
//      (same-site parent only; capped at PARENT_WAIT_MS);
//   3. this iframe is on screen, or near it (IntersectionObserver).
// Opened standalone, 2 is skipped and 3 is immediate.
//
// Both MathJax loading and every DomReady.ready(...) callback (all demo setup
// code) wait for demoGate, so off-screen demos stay idle until scrolled to.

var demoGate = (function () {
  function loaded() {
    return new Promise(function (resolve) {
      if (document.readyState === 'complete') resolve();
      else window.addEventListener('load', function () { resolve(); });
    });
  }

  function parentMathDone() {
    var standalone = true;
    try {
      standalone = window.parent === window || !window.parent.MathJax;   // throws if cross-origin
    } catch (e) {
      return Promise.resolve();
    }
    if (standalone) return Promise.resolve();
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function poll() {
        var mj = window.parent.MathJax;
        // The book's MathJax may still be only its config object; wait for startup
        if (mj && mj.startup && mj.startup.promise) {
          mj.startup.promise.then(resolve, resolve);
        } else if (Date.now() - t0 > PARENT_WAIT_MS) {
          resolve();
        } else {
          setTimeout(poll, 100);
        }
      })();
      setTimeout(resolve, PARENT_WAIT_MS);                       // hard cap
    });
  }

  function visible() {
    if (window.parent === window || typeof IntersectionObserver === 'undefined') {
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      // Inside an iframe, observing the document element with the default
      // root measures the iframe against the top-level page's viewport.
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) {
          io.disconnect();
          resolve();
        }
      }, { rootMargin: '200px 0px' });                           // start just before it scrolls in
      io.observe(document.documentElement);
    });
  }

  return loaded()
    .then(parentMathDone)
    .then(visible)
    .then(function () { return new Promise(function (r) { setTimeout(r, 0); }); });
})();

// Load MathJax once the gate opens.
demoGate.then(function () {
  var s = document.createElement('script');
  s.src = MATHJAX_SRC;
  s.async = true;
  document.head.appendChild(s);
});

// Hold demo setup (DomReady.ready callbacks) until the gate opens.
// demo.js / rrinter.js assign window.DomReady when they load; intercept that
// assignment and wrap .ready(). Pages need no changes.
(function () {
  var real;
  function gate(dr) {
    if (!dr || typeof dr.ready !== 'function' || dr.__demoGated) return dr;
    var orig = dr.ready;
    dr.ready = function (fn) {
      return orig.call(this, function () {
        var self = this, args = arguments;
        demoGate.then(function () {
          try { fn.apply(self, args); }
          catch (err) { console.error('Demo setup failed:', err); }
        });
      });
    };
    dr.__demoGated = true;
    return dr;
  }
  try {
    Object.defineProperty(window, 'DomReady', {
      configurable: true,
      enumerable: true,
      get: function () { return real; },
      set: function (v) { real = gate(v); }
    });
  } catch (e) {
    console.warn('mathjax-setup.js: could not install demo start gate', e);
  }
})();

// Resolves once MathJax has loaded and finished startup.
var mathJaxReady = new Promise(function (resolve) {
  function check() {
    if (window.MathJax && MathJax.startup && MathJax.startup.promise) {
      MathJax.startup.promise.then(resolve);
    } else {
      setTimeout(check, 30);
    }
  }
  check();
});

// demo.js Color → \color[rgb]{r,g,b} spec.
function texColor(color) {
  var a = color.arr();
  var scale = (a[0] > 1 || a[1] > 1 || a[2] > 1) ? 255 : 1;
  return '[rgb]{' + [a[0], a[1], a[2]].map(function (c) {
    return (c / scale).toFixed(3);
  }).join(',') + '}';
}

// Coalescing renderer: only the latest TeX per element is typeset.
var pendingTex = new Map();
var renderChain = Promise.resolve();
function renderMath(tex, el) {
  var alreadyQueued = pendingTex.has(el);
  pendingTex.set(el, tex);
  if (alreadyQueued) return;
  renderChain = renderChain
    .then(function () { return mathJaxReady; })
    .then(function () {
      var latest = pendingTex.get(el);
      pendingTex.delete(el);
      MathJax.texReset();
      return MathJax.tex2chtmlPromise(latest, { display: false }).then(function (node) {
        el.replaceChildren(node);
        MathJax.startup.document.clear();
        MathJax.startup.document.updateDocument();
      });
    })
    .catch(function (err) { console.error('MathJax render failed:', err); });
}

// Typeset static \( \) math once both the DOM and MathJax are ready.
// The DOM check matters here because this file runs from <head>.
(function () {
  var domReady = new Promise(function (resolve) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', resolve);
    } else {
      resolve();
    }
  });
  Promise.all([domReady, mathJaxReady]).then(function () {
    return MathJax.typesetPromise(
      Array.prototype.slice.call(document.querySelectorAll('.mathjax-static'))
    );
  });
})();
