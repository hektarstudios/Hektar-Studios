/* ══ "Got a song?" enquiry card ══════════════════════════════════════════
   VARIANT: data-variant on #hkPop → "hybrid" or "email".
   LAYOUT:  data-layout  on #hkPop → "corner" (slide-in card) or "center" (dimmed modal).
   Preview any time with  ?popup=hybrid  /  ?popup=email   (shows at once)
   and optionally          &layout=center  /  &layout=corner

   When it appears (once per visitor; again after 30 days if they never sent):
   - not before 12s on the page, then whichever comes first:
       · they've listened to a track in THE WORK for ~8s
       · they scroll past THE WORK
       · 45 seconds on the page
   - desktop "about to leave" (pointer exits through the top of the window):
     shows straight away (after 4s on the page), as it's the last chance.
   - never while: the contact section is on screen, the programme viewer or
     another modal is open, the tab is in the background, or after the main
     contact form has been sent. If the mini now-playing bar is up and would
     overlap, the card simply sits above it.
   Testing:  ?popup=email  shows it now ·  ?popup=reset  forgets this browser.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
  var pop = document.getElementById('hkPop');
  if(!pop) return;

  var FORM_URL  = 'https://formspree.io/f/mkoyoywo';
  var KEY_SEEN  = 'hk-pop-seen-at';
  var KEY_SENT  = 'hk-pop-sent';
  var RESHOW_MS = 30 * 24 * 3600 * 1000;
  var ARM_MS = 12000, TIME_MS = 45000, LISTEN_MS = 8000;

  var qs = new URLSearchParams(location.search).get('popup');
  if(qs === 'hybrid' || qs === 'email') pop.setAttribute('data-variant', qs);
  var lq = new URLSearchParams(location.search).get('layout');
  if(lq === 'center' || lq === 'corner') pop.setAttribute('data-layout', lq);
  var preview = qs === 'hybrid' || qs === 'email';
  var backdrop = document.getElementById('hkPopBackdrop');
  function centred(){ return pop.getAttribute('data-layout') === 'center'; }

  function get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
  function set(k,v){ try{ localStorage.setItem(k, v); }catch(e){} }
  if(qs === 'reset'){ try{ localStorage.removeItem(KEY_SEEN); localStorage.removeItem(KEY_SENT); }catch(e){} preview = false; }

  var email = pop.querySelector('.hk-pop-email');
  var note  = pop.querySelector('.hk-pop-note');
  var btn   = null; // set per submit (inline or block button)
  var err   = pop.querySelector('.hk-pop-error');
  var shown = false, armed = false, wanted = false;

  function eligible(){
    if(preview) return true;
    if(get(KEY_SENT)) return false;
    var seen = +get(KEY_SEEN) || 0;
    return !seen || (Date.now() - seen > RESHOW_MS);
  }
  if(!eligible()){ return; }

  /* things that should hold the card back */
  function busy(urgent){
    if(document.hidden) return true;                 // never open in a background tab
    // (the Incheon notice steps aside by itself while this card is open — see stage.js)
    var lb = document.getElementById('sbLightbox');
    if(lb && lb.classList.contains('open')) return true;
    if(document.querySelector('.modal-backdrop.open, .portfolio-modal-backdrop.open')) return true;
    var ok = document.getElementById('formSuccess');
    if(ok && ok.classList.contains('show')){ set(KEY_SENT, '1'); return true; }
    var c = document.getElementById('contact');
    if(c){ var r = c.getBoundingClientRect(); if(r.top < innerHeight * 0.85 && r.bottom > 0) return true; }
    return false;
  }

  /* keep clear of the mini now-playing bar if they'd overlap (phones / narrow tablets) */
  var np = document.getElementById('nowPlaying');
  function place(){
    if(!pop.classList.contains('is-open') || centred()) return;
    var lift = false, bottom = 0;
    if(np && np.classList.contains('visible')){
      var n = np.getBoundingClientRect(), p = pop.getBoundingClientRect();
      if(n.left < p.right && n.right > p.left){ lift = true; bottom = Math.ceil(innerHeight - n.top + 12); }
    }
    pop.classList.toggle('is-lifted', lift);
    pop.style.bottom = lift ? bottom + 'px' : '';
  }
  setInterval(place, 300);
  window.addEventListener('resize', place, {passive:true});

  function open(){
    if(shown) return;
    shown = true;
    if(!preview) set(KEY_SEEN, String(Date.now()));
    pop.classList.add('is-open');
    pop.setAttribute('aria-hidden', 'false');
    place();
    if(centred()){
      pop.setAttribute('aria-modal', 'true');
      if(backdrop) backdrop.classList.add('is-open');
      if(window._lenis) window._lenis.stop();
      lastFocus = document.activeElement;
      // focus the email box once the card has settled (desktop only — avoids popping the phone keyboard)
      if(window.matchMedia('(hover: hover)').matches) setTimeout(function(){ email.focus({preventScroll:true}); }, 450);
    }
  }
  var lastFocus = null;
  function close(){
    pop.classList.remove('is-open');
    pop.setAttribute('aria-hidden', 'true');
    if(backdrop) backdrop.classList.remove('is-open');
    if(centred()){
      if(window._lenis) window._lenis.start();
      if(lastFocus && lastFocus.focus) try{ lastFocus.focus({preventScroll:true}); }catch(e){}
    }
  }
  if(backdrop) backdrop.addEventListener('click', close);
  // keep Tab inside the card while the centred modal is open
  pop.addEventListener('keydown', function(e){
    if(e.key !== 'Tab' || !centred() || !pop.classList.contains('is-open')) return;
    var f = [].filter.call(pop.querySelectorAll('button, input'), function(el){ return el.offsetParent !== null && !el.disabled; });
    if(!f.length) return;
    var first = f[0], last = f[f.length-1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  });
  var t0 = Date.now();
  function request(){ wanted = true; tryOpen(); }
  function tryOpen(){ if(wanted && armed && !shown && !busy(false)) open(); }
  function leaving(){                      // last chance: skip the 12s wait
    if(shown || Date.now() - t0 < 4000) return;
    wanted = true;
    if(!busy(true)) open();
  }

  /* ── triggers ── */
  if(preview){ armed = true; setTimeout(request, 600); }
  else {
    setTimeout(function(){ armed = true; tryOpen(); }, ARM_MS);
    setTimeout(request, TIME_MS);

    // 1. listened to a track in THE WORK for a few seconds
    var work = document.getElementById('audio');
    var listenTimer = null;
    document.addEventListener('play', function(e){
      if(listenTimer || !work || !(e.target instanceof HTMLMediaElement) || !work.contains(e.target)) return;
      listenTimer = setTimeout(request, LISTEN_MS);
    }, true);   // media events don't bubble — capture them on the way down

    // 2. scrolled past THE WORK
    if(work && 'IntersectionObserver' in window){
      var io = new IntersectionObserver(function(es){
        es.forEach(function(e){
          if(!e.isIntersecting && e.boundingClientRect.bottom < 0){ request(); io.disconnect(); }
        });
      }, {threshold: 0});
      io.observe(work);
    }

    // 3. about to leave (mouse/trackpad devices)
    if(window.matchMedia('(hover: hover) and (pointer: fine)').matches){
      document.addEventListener('mouseout', function(e){
        if(e.relatedTarget || e.toElement) return;           // still inside the page
        if(e.clientY < 60) leaving();                          // heading for tabs / address bar / close
      });
      document.documentElement.addEventListener('mouseleave', function(e){ if(e.clientY < 60) leaving(); });
    }

    // retry while something was holding it back
    setInterval(tryOpen, 1500);
  }

  /* ── close ── */
  pop.querySelector('.hk-pop-close').addEventListener('click', close);
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && pop.classList.contains('is-open')) close(); });

  /* ── submit ── */
  function valid(v){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
  pop.querySelector('.hk-pop-form').addEventListener('submit', function(e){
    e.preventDefault();
    var v = email.value.trim();
    if(!valid(v)){
      email.classList.add('is-invalid'); err.textContent = 'That email doesn’t look quite right.'; email.focus(); return;
    }
    email.classList.remove('is-invalid'); err.textContent = '';
    var variant = pop.getAttribute('data-variant');
    btn = pop.querySelector(variant === 'email' ? '.hk-pop-submit--inline' : '.hk-pop-submit--block');
    var label = btn.innerHTML; btn.disabled = true; btn.textContent = 'Sending…';
    var msg = (variant === 'hybrid' && note && note.value.trim()) ? note.value.trim() : '(Left their email via the website pop-up.)';
    fetch(FORM_URL, {
      method: 'POST',
      headers: {'Content-Type':'application/json','Accept':'application/json'},
      body: JSON.stringify({
        email: v,
        message: msg,
        service: 'pop-up enquiry',
        source: 'Website pop-up (' + variant + ')',
        _subject: 'New enquiry from the website pop-up'
      })
    }).then(function(r){ return r.json().catch(function(){ return {ok: r.ok}; }); })
      .then(function(d){
        if(d && d.ok){ set(KEY_SENT, '1'); pop.classList.add('is-sent'); setTimeout(close, 6000); }
        else throw 0;
      })
      .catch(function(){
        err.textContent = 'Couldn’t send just now — try again, or DM us on Instagram @hektarstudios.';
        btn.disabled = false; btn.innerHTML = label;
      });
  });
  email.addEventListener('input', function(){ email.classList.remove('is-invalid'); err.textContent = ''; });

  /* ── "Open the full form" (hybrid) — carries over whatever they typed ── */
  var more = pop.querySelector('.hk-pop-more');
  if(more) more.addEventListener('click', function(){
    close();
    var c = document.getElementById('contact');
    function fill(id, val){
      var f = document.getElementById(id);
      if(f && val){ f.value = val; f.dispatchEvent(new Event('input', {bubbles:true})); f.dispatchEvent(new Event('change', {bubbles:true})); }
    }
    fill('email', email.value.trim());
    if(note) fill('message', note.value.trim());
    if(c){
      if(window._lenis) window._lenis.scrollTo(c, {offset:-60});
      else c.scrollIntoView({behavior:'smooth'});
    }
    setTimeout(function(){ var n = document.getElementById('name'); if(n) n.focus({preventScroll:true}); }, 1100);
  });
})();
