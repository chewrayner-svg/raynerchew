// main.js: scroll reveals and the "you are here" line under the menu.
// Everything here is an enhancement: if this file fails to load, the page reads exactly the same.

(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- 1. Reveal sections as they scroll into view --------------------
  // Groups of items (cards, timeline rows, awards) cascade in with a short stagger.
  var groups = [
    '.cards > .card',
    '.timeline > li',
    '.diamonds > li',
    '.facts > *',
    '.contact-links > li',
  ];
  var targets = [];

  document.querySelectorAll('.section').forEach(function (section) {
    // (the pitch carousel is revealed as one block: its off-screen cards scroll sideways, not down)
    section.querySelectorAll(':scope > .label, :scope > .content > p, :scope > .content > .carousel-head, :scope > .content > .carousel').forEach(function (el) {
      targets.push(el);
    });
  });
  groups.forEach(function (selector) {
    var parents = new Map();
    document.querySelectorAll(selector).forEach(function (el) {
      var i = parents.get(el.parentNode) || 0;
      parents.set(el.parentNode, i + 1);
      el.style.setProperty('--stagger', Math.min(i, 6) * 60 + 'ms'); // 60ms apart, capped
      targets.push(el);
    });
  });
  var portrait = document.querySelector('.portrait');

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        el.classList.add('is-in');
        io.unobserve(el);
        // once it has arrived, hand the element back to its normal styles (e.g. card hover)
        if (el !== portrait) el.addEventListener('transitionend', function done(e) {
          if (e.propertyName !== 'opacity') return;
          el.classList.remove('reveal', 'is-in');
          el.style.removeProperty('--stagger');
          el.removeEventListener('transitionend', done);
        });
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });

    targets.forEach(function (el) { el.classList.add('reveal'); io.observe(el); });

    if (portrait) {
      portrait.classList.add('reveal-clip');
      // once the wipe has finished, drop the clip so the shadow shows again
      portrait.addEventListener('transitionend', function (e) {
        if (e.propertyName === 'clip-path') portrait.classList.add('is-done');
      });
      // watch the About section rather than the clipped image (Chrome treats a fully clipped element as never visible)
      new IntersectionObserver(function (entries, obs) {
        if (!entries[0].isIntersecting) return;
        portrait.classList.add('is-in');
        obs.disconnect();
      }, { threshold: 0.15 }).observe(portrait.closest('.section') || portrait);
    }
  }

  // ---- 2. Phones: tuck the header away while scrolling down ----------
  var header = document.querySelector('.site-header');
  var small = window.matchMedia('(max-width: 760px)');
  var lastY = window.scrollY, pending = false;
  if (header) window.addEventListener('scroll', function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      var y = window.scrollY, dy = y - lastY;
      if (!small.matches || y < 120) header.classList.remove('is-tucked');
      else if (dy > 6) header.classList.add('is-tucked');      // reading down
      else if (dy < -6) header.classList.remove('is-tucked');  // heading back up
      if (Math.abs(dy) > 6) lastY = y;
    });
  }, { passive: true });
  // keyboard users tabbing into the menu always see it
  if (header) header.addEventListener('focusin', function () { header.classList.remove('is-tucked'); });

  // ---- 2b. Contact: "Copy email" button + toast ----------------------
  // Copies the address from the "Email me" link. If copying fails, nothing happens
  // and the "Email me" link right beside it still works as before.
  var copyBtn = document.querySelector('#contact .copy-email');
  var mailLink = document.querySelector('#contact a[href^="mailto:"]');
  var toast = document.querySelector('#contact .toast');
  if (copyBtn && mailLink && toast) {
    var address = decodeURIComponent(mailLink.getAttribute('href').slice(7).split('?')[0]);
    var toastTimer, clearTimer, labelTimer;
    copyBtn.closest('li').hidden = false;

    var fallbackCopy = function () {
      var input = document.createElement('input');
      input.value = address;
      input.readOnly = true;
      input.tabIndex = -1;
      input.setAttribute('aria-hidden', 'true');
      input.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;';
      document.body.appendChild(input);
      input.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      input.remove();
      copyBtn.focus({ preventScroll: true });
      return ok;
    };

    var showCopied = function () {
      clearTimeout(toastTimer); clearTimeout(clearTimer); clearTimeout(labelTimer);
      copyBtn.classList.add('is-copied');
      labelTimer = setTimeout(function () { copyBtn.classList.remove('is-copied'); }, 1600);
      // fresh text each time so screen readers announce it again
      toast.textContent = 'Email copied';
      void toast.offsetWidth; // let the hidden state paint first so the entrance can run
      toast.classList.add('is-on');
      toastTimer = setTimeout(function () {
        toast.classList.remove('is-on');
        clearTimer = setTimeout(function () { toast.textContent = ''; }, 200); // after the 150ms exit
      }, 1800);
    };

    copyBtn.addEventListener('click', function () {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(address).then(showCopied, function () {
          if (fallbackCopy()) showCopied();
        });
      } else if (fallbackCopy()) {
        showCopied();
      }
    });
  }

  // ---- 2c. Cards: a soft spotlight that follows the mouse --------------
  // Sets --mx/--my (px) on the hovered card only; style.css section 6 draws the glow.
  // Real mice only, and never for visitors who prefer reduced motion.
  if (!reduce && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.cards').forEach(function (list) {
      list.classList.add('has-spotlight');
      list.querySelectorAll(':scope > .card').forEach(function (card) {
        function follow(e) {
          if (e.pointerType !== 'mouse') return;
          var r = card.getBoundingClientRect();
          card.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px');
          card.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
        }
        card.addEventListener('pointerenter', follow);
        card.addEventListener('pointermove', follow);
      });
    });
  }

  // ---- 3. Menu: underline the section you are reading ----------------
  var nav = document.querySelector('.site-header nav');
  if (!nav || !('IntersectionObserver' in window)) return;
  var links = {};
  nav.querySelectorAll('a[href^="#"]').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
  var bar = document.createElement('span');
  bar.className = 'nav-indicator';
  bar.setAttribute('aria-hidden', 'true');
  nav.appendChild(bar);

  var current = null;
  function moveTo(a) {
    if (a === current) return;
    if (current) current.classList.remove('is-current');
    current = a;
    if (!a) { bar.classList.remove('is-on'); return; }
    a.classList.add('is-current');
    // position with transform only (no layout work): a 1px bar scaled to the link's width
    bar.style.transform = 'translateX(' + a.offsetLeft + 'px) scaleX(' + a.offsetWidth + ')';
    bar.style.top = (a.offsetTop + a.offsetHeight + 4) + 'px';
    bar.classList.add('is-on');
  }

  // A section counts as "current" when it crosses a line ~40% down the screen
  var spy = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) moveTo(links[entry.target.id] || null);
    });
  }, { rootMargin: '-40% 0px -59% 0px' });
  document.querySelectorAll('main [id]').forEach(function (s) { if (links[s.id]) spy.observe(s); });
  var hero = document.querySelector('.hero');
  if (hero) new IntersectionObserver(function (entries) {
    if (entries[0].isIntersecting) moveTo(null);
  }, { rootMargin: '-40% 0px -59% 0px' }).observe(hero);

  window.addEventListener('resize', function () { var a = current; current = null; moveTo(a); });
  // The last section is short and may never reach the middle of the screen,
  // so at the very bottom of the page the last menu item counts as current.
  var lastLink = nav.querySelector('a[href^="#"]:last-of-type');
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) moveTo(lastLink);
    });
  }, { passive: true });
  if (reduce) bar.classList.add('no-motion');
})();
