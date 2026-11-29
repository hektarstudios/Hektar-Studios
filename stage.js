/* ══ Quiet "On Stage" notice ══════════════════════════════════════════════
   - Appears once, bottom-left, after the visitor scrolls past the hero.
   - Never shows if they've already reached the section, dismissed it, or
     clicked it before (remembered per browser).
   - Steps aside while the now-playing bar is up.
   - Stops showing entirely after SHOW_UNTIL. Bump KEY to re-show it for a
     future announcement.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
  var SHOW_UNTIL = new Date('2027-03-31T23:59:59+05:30');
  var KEY = 'hk-note-stage-incheon-2026';
  var note = document.getElementById('stageNote');
  var section = document.getElementById('stage');
  if(!note || !section) return;

  function seen(){ try{ return localStorage.getItem(KEY) === '1'; }catch(e){ return false; } }
  function markSeen(){ try{ localStorage.setItem(KEY,'1'); }catch(e){} }

  if(new Date() > SHOW_UNTIL || seen()){ note.remove(); return; }

  var armed = false, done = false, reached = false;
  var np = document.getElementById('nowPlaying');

  function npVisible(){ return np && np.classList.contains('visible'); }
  function show(){ if(!done && armed && !reached && !npVisible()) note.classList.add('visible'); }
  function hide(){ note.classList.remove('visible'); }
  function retire(){ done = true; markSeen(); hide(); setTimeout(function(){ note.remove(); }, 600); }

  // Arm after a short pause once the visitor has scrolled past the hero
  setTimeout(function(){
    function check(){
      if(window.scrollY > window.innerHeight * 0.6){
        armed = true; show();
        window.removeEventListener('scroll', check);
      }
    }
    window.addEventListener('scroll', check, {passive:true});
    check();
  }, 2500);

  // If they reach the section on their own, the note has done its job
  new IntersectionObserver(function(entries){
    entries.forEach(function(e){ if(e.isIntersecting){ reached = true; retire(); } });
  }, {threshold:0.35}).observe(section);

  // Make room for the audio mini-bar
  if(np){
    new MutationObserver(function(){ npVisible() ? hide() : show(); })
      .observe(np, {attributes:true, attributeFilter:['class']});
  }

  note.querySelector('.stage-note-link').addEventListener('click', function(ev){
    ev.preventDefault();
    retire();
    if(window._lenis){ window._lenis.scrollTo(section, {offset:-80}); }
    else { window.scrollTo({top: section.getBoundingClientRect().top + window.scrollY - 80, behavior:'smooth'}); }
  });
  note.querySelector('.stage-note-close').addEventListener('click', retire);
})();

/* ══ Programme flip-book ══════════════════════════════════════════════════
   Turns slowly through cover → THIRIKE page → programme note, then loops.
   Pauses on hover, off-screen, in a background tab, and for a while after
   the visitor uses the arrows / swipes. Reduced-motion → simple cross-fade.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
  var book = document.getElementById('stageBook');
  if(!book) return;
  var pages = [].slice.call(book.querySelectorAll('.sb-page'));
  var cap = book.querySelector('.sb-caption'), cnt = book.querySelector('.sb-count');
  var INTERVAL = 6500, DUR = 1200, HOLD = 15000;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var i = 0, busy = false, hovering = false, inView = false, holdUntil = 0, lastTurn = Date.now();

  function label(){
    cap.innerHTML = pages[i].getAttribute('data-caption');
    cnt.textContent = (i + 1) + ' / ' + pages.length;
  }
  function settle(j){ i = j; busy = false; lastTurn = Date.now(); label(); }

  function go(dir){
    if(busy) return;
    busy = true;
    var from = pages[i], j = (i + dir + pages.length) % pages.length, to = pages[j];

    if(reduce){
      to.classList.add('is-under'); from.classList.add('fade-out');
      setTimeout(function(){
        from.classList.remove('is-current','fade-out');
        to.classList.remove('is-under'); to.classList.add('is-current'); settle(j);
      }, 450);
      return;
    }
    if(dir > 0){            // lift the current page away to reveal the next
      to.classList.add('is-under'); from.classList.add('turn-out');
      setTimeout(function(){
        from.classList.remove('is-current','turn-out');
        to.classList.remove('is-under'); to.classList.add('is-current'); settle(j);
      }, DUR);
    } else {                // bring the previous page back over
      from.classList.remove('is-current'); from.classList.add('is-under');
      to.classList.add('is-current','turn-in');
      setTimeout(function(){
        to.classList.remove('turn-in'); from.classList.remove('is-under'); settle(j);
      }, DUR);
    }
  }

  function userTurn(dir){ holdUntil = Date.now() + HOLD; go(dir); }

  book.querySelectorAll('.sb-btn').forEach(function(b){
    b.addEventListener('click', function(){ userTurn(+b.getAttribute('data-dir')); });
  });
  book.addEventListener('keydown', function(e){
    if(e.key === 'ArrowRight'){ userTurn(1); } else if(e.key === 'ArrowLeft'){ userTurn(-1); }
  });
  book.addEventListener('mouseenter', function(){ hovering = true; });
  book.addEventListener('mouseleave', function(){ hovering = false; lastTurn = Date.now(); });

  var tx = null;
  book.addEventListener('touchstart', function(e){ tx = e.touches[0].clientX; }, {passive:true});
  book.addEventListener('touchend', function(e){
    if(tx === null) return;
    var dx = e.changedTouches[0].clientX - tx; tx = null;
    if(Math.abs(dx) > 40) userTurn(dx < 0 ? 1 : -1);
  }, {passive:true});

  new IntersectionObserver(function(es){
    es.forEach(function(e){ inView = e.isIntersecting; if(inView) lastTurn = Date.now(); });
  }, {threshold:0.5}).observe(book);

  setInterval(function(){
    var now = Date.now();
    if(inView && !hovering && !document.hidden && now > holdUntil && now - lastTurn >= INTERVAL) go(1);
  }, 500);

  /* full-size viewer for the scanned pages */
  var lb = document.getElementById('sbLightbox');
  if(lb){
    var lbImg = lb.querySelector('img');
    function closeLb(){
      lb.classList.remove('open'); lb.setAttribute('aria-hidden','true');
      document.body.style.overflow = ''; if(window._lenis) window._lenis.start();
    }
    book.querySelectorAll('.sb-scan').forEach(function(fig){
      fig.addEventListener('click', function(){
        if(busy) return;
        var im = fig.querySelector('img');
        lbImg.src = im.currentSrc || im.src; lbImg.alt = im.alt;
        lb.classList.add('open'); lb.setAttribute('aria-hidden','false');
        holdUntil = Date.now() + HOLD;
        document.body.style.overflow = 'hidden'; if(window._lenis) window._lenis.stop();
      });
    });
    lb.addEventListener('click', closeLb);
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && lb.classList.contains('open')) closeLb(); });
  }

  label();
})();
