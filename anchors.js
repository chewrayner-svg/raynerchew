// Shareable section links: a small "#" beside each section label.
// Clicking copies https://raynerchew.com/#<id>; if copying fails it just
// follows the hash, so the link always does something useful.
(function () {
  'use strict';
  var BASE = 'https://raynerchew.com/';
  var toast = document.querySelector('#contact .toast');
  var toastTimer, clearTimer;

  var fallbackCopy = function (text, keepFocus) {
    var input = document.createElement('input');
    input.value = text;
    input.readOnly = true;
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');
    input.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;';
    document.body.appendChild(input);
    input.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    input.remove();
    if (keepFocus) keepFocus.focus({ preventScroll: true });
    return ok;
  };

  var showCopied = function (link) {
    if (toast) {
      clearTimeout(toastTimer); clearTimeout(clearTimer);
      toast.textContent = 'Link copied';
      void toast.offsetWidth; // let the hidden state paint first so the entrance can run
      toast.classList.add('is-on');
      toastTimer = setTimeout(function () {
        toast.classList.remove('is-on');
        clearTimer = setTimeout(function () { toast.textContent = ''; }, 200);
      }, 1800);
      return;
    }
    clearTimeout(link._t);
    link.textContent = '✓';
    link._t = setTimeout(function () { link.textContent = '#'; }, 1200);
  };

  document.querySelectorAll('section.section[id]').forEach(function (section) {
    var label = section.querySelector(':scope > .label');
    if (!label || label.querySelector('.anchor-link')) return;
    var id = section.id;
    var name = label.textContent.replace(/^\s*\d+\s*/, '').trim();
    var link = document.createElement('a');
    link.className = 'anchor-link';
    link.href = '#' + id;
    link.textContent = '#';
    link.setAttribute('aria-label', 'Copy link to ' + name);
    label.appendChild(link);

    link.addEventListener('click', function (e) {
      var url = BASE + '#' + id;
      if (navigator.clipboard && window.isSecureContext) {
        e.preventDefault();
        navigator.clipboard.writeText(url).then(function () { showCopied(link); }, function () {
          if (fallbackCopy(url, link)) showCopied(link);
          else location.hash = id;
        });
      } else if (fallbackCopy(url, link)) {
        e.preventDefault();
        showCopied(link);
      }
      // otherwise let the browser follow the hash as normal
    });
  });
})();
