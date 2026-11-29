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
  var pop = document.getElementById('hkPop');
  function popOpen(){ return pop && pop.classList.contains('is-open'); }
  function show(){ if(!done && armed && !reached && !npVisible() && !popOpen()) note.classList.add('visible'); }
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

  // Step aside while the enquiry card is open; come back afterwards if still relevant
  if(pop){
    new MutationObserver(function(){ popOpen() ? hide() : show(); })
      .observe(pop, {attributes:true, attributeFilter:['class']});
  }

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
   Cover → THIRIKE page → programme note, looping.

   Smoothness:
   - Driven by the Web Animations API (compositor-thread transform/opacity only).
   - A turn ends exactly when the page goes edge-on (90°) — no dead time.
   - Never turns onto an image that isn't decoded yet.
   Responsiveness:
   - Arrows/keys/swipes during a turn don't get ignored: the running turn
     snaps to its end and the next one starts straight away.
   - Drag (finger or mouse) scrubs the page under the pointer; let go and it
     completes or springs back depending on distance and flick speed.
   Calm:
   - Autoplay pauses on hover, off-screen, background tab, and for 15s after
     any interaction. Reduced-motion → short cross-fade.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
  var book = document.getElementById('stageBook');
  if(!book || !Element.prototype.animate) return;
  var stack = book.querySelector('.sb-stack');
  var pages = [].slice.call(book.querySelectorAll('.sb-page'));
  var cap = book.querySelector('.sb-caption'), cnt = book.querySelector('.sb-count');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var INTERVAL = 6500, HOLD = 15000;
  var AUTO = {duration: 950, easing: 'cubic-bezier(0.42, 0, 0.58, 1)'};   // unhurried, symmetric
  var USER = {duration: 520, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)'}; // moves the instant you click
  var SNAP = 260;                                                           // ms to finish/revert after a drag

  var i = 0, turn = null, queued = 0, hovering = false, inView = false, holdUntil = 0, lastTurn = Date.now();

  /* ── image readiness ─────────────────────────────────────────────── */
  var started = false;
  var ready = pages.map(function(pg){
    var img = pg.querySelector('img');
    if(!img) return Promise.resolve();
    return new Promise(function(res){
      function done(){
        (img.decode ? img.decode().catch(function(){}) : Promise.resolve())
          .then(function(){ pg.classList.add('is-loaded'); res(); });
      }
      if(img.complete && img.naturalWidth) done();
      else { img.addEventListener('load', done, {once:true}); img.addEventListener('error', function(){ res(); }, {once:true}); }
    });
  });
  function startLoading(){
    if(started) return; started = true;
    pages.forEach(function(pg){ var img = pg.querySelector('img'); if(img) img.loading = 'eager'; });
  }
  if('IntersectionObserver' in window){
    var pre = new IntersectionObserver(function(es){
      if(es.some(function(e){ return e.isIntersecting; })){ startLoading(); pre.disconnect(); }
    }, {rootMargin:'1600px 0px'});
    pre.observe(book);
  } else startLoading();
  window.addEventListener('load', function(){
    (window.requestIdleCallback || function(f){ setTimeout(f, 2500); })(startLoading);
  });

  function label(){
    cap.innerHTML = pages[i].getAttribute('data-caption');
    cnt.textContent = (i + 1) + ' / ' + pages.length;
  }
  function shade(pg){ return pg.querySelector('.sb-shade'); }

  /* ── one page turn, as a controllable object ─────────────────────── */
  function Turn(dir, timing){
    var from = pages[i], j = (i + dir + pages.length) % pages.length, to = pages[j];
    var top, under, kTop, kTopShade, kUnderShade;
    var D = timing.duration;

    if(reduce){
      to.classList.add('is-under');
      top = from; under = to;
      kTop = [{opacity:1},{opacity:0}]; kTopShade = null; kUnderShade = null;
      D = 300;
    } else if(dir > 0){                 // lift the current page away, revealing the next
      to.classList.add('is-under');
      top = from; under = to;
      kTop        = [{transform:'rotateY(0deg)'}, {transform:'rotateY(-90deg)'}];
      kTopShade   = [{opacity:0}, {opacity:0.6}];
      kUnderShade = [{opacity:0.45}, {opacity:0}];
    } else {                            // swing the previous page back in over this one
      from.classList.remove('is-current'); from.classList.add('is-under');
      to.classList.add('is-current');
      top = to; under = from;
      kTop        = [{transform:'rotateY(-90deg)'}, {transform:'rotateY(0deg)'}];
      kTopShade   = [{opacity:0.6}, {opacity:0}];
      kUnderShade = [{opacity:0}, {opacity:0.45}];
    }

    var t = {duration: D, easing: timing.easing, fill: 'both'};
    var anims = [top.animate(kTop, t)];
    if(kTopShade)   anims.push(shade(top).animate(kTopShade, t));
    if(kUnderShade) anims.push(shade(under).animate(kUnderShade, t));

    var self = this, ended = false;
    this.dir = dir;
    this.duration = D;

    function cleanup(){ anims.forEach(function(a){ a.cancel(); }); }
    function commit(){
      if(dir > 0 || reduce){ from.classList.remove('is-current'); to.classList.remove('is-under'); to.classList.add('is-current'); }
      else { from.classList.remove('is-under'); }
      cleanup();                         // same task as the class swap → no flash between them
      i = j; label();
    }
    function revert(){
      if(dir > 0 || reduce){ to.classList.remove('is-under'); }
      else { to.classList.remove('is-current'); from.classList.remove('is-under'); from.classList.add('is-current'); }
      cleanup();
    }

    this.done = new Promise(function(res){
      Promise.all(anims.map(function(a){ return a.finished; })).then(function(){
        if(ended) return; ended = true;
        var forward = anims[0].playbackRate >= 0;
        forward ? commit() : revert();
        res(forward);
      }).catch(function(){});
    });

    this.seek = function(p){            // 0..1, used while dragging
      anims.forEach(function(a){ a.pause(); a.currentTime = Math.max(0, Math.min(1, p)) * D; });
    };
    this.release = function(complete){  // finish or spring back from wherever the drag left it
      var p = anims[0].currentTime / D;
      var remaining = complete ? (1 - p) * D : p * D;
      var rate = Math.max(1, remaining / SNAP);
      anims.forEach(function(a){ a.updatePlaybackRate ? a.updatePlaybackRate(complete ? rate : -rate) : (a.playbackRate = complete ? rate : -rate); a.play(); });
    };
    this.hurry = function(){            // snap to the end right now
      anims.forEach(function(a){ a.finish(); });
    };
  }

  var root = document.documentElement;
  function calm(on){ window.__hkTurning = on; root.classList.toggle('sb-turning', on); }

  function after(t){
    t.done.then(function(){
      turn = null; lastTurn = Date.now();
      if(queued){ var d = queued; queued = 0; go(d, USER); }
      else if(!ptr) calm(false);
    });
  }

  function go(dir, timing){
    if(turn){ queued = dir; turn.hurry(); return; }    // never ignore the visitor
    var j = (i + dir + pages.length) % pages.length;
    startLoading();
    var proceed = function(){ calm(true); turn = new Turn(dir, timing); after(turn); };
    // only wait if the target image genuinely isn't ready yet
    pages[j].classList.contains('is-loaded') || !pages[j].querySelector('img') ? proceed() : ready[j].then(proceed);
  }

  function userTurn(dir){ holdUntil = Date.now() + HOLD; go(dir, USER); }

  book.querySelectorAll('.sb-btn').forEach(function(b){
    b.addEventListener('click', function(){ userTurn(+b.getAttribute('data-dir')); });
  });
  book.addEventListener('keydown', function(e){
    if(e.key === 'ArrowRight'){ e.preventDefault(); userTurn(1); }
    else if(e.key === 'ArrowLeft'){ e.preventDefault(); userTurn(-1); }
  });
  book.addEventListener('mouseenter', function(){ hovering = true; });
  book.addEventListener('mouseleave', function(){ hovering = false; lastTurn = Date.now(); });

  /* ── drag / swipe to turn, tracked live under the pointer ────────── */
  var ptr = null;
  stack.addEventListener('pointerdown', function(e){
    if(e.button !== 0) return;
    if(turn && !ptr) turn.hurry();
    ptr = {id:e.pointerId, x:e.clientX, y:e.clientY, t:performance.now(), lx:e.clientX, lt:performance.now(), v:0, drag:null, target:e.target};
  });
  stack.addEventListener('pointermove', function(e){
    if(!ptr || e.pointerId !== ptr.id) return;
    var dx = e.clientX - ptr.x, dy = e.clientY - ptr.y, now = performance.now();
    if(!ptr.drag){
      if(Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;      // let vertical scrolling through
      if(turn) return;
      var dir = dx < 0 ? 1 : -1;
      var j = (i + dir + pages.length) % pages.length;
      if(!(pages[j].classList.contains('is-loaded') || !pages[j].querySelector('img'))) return;
      holdUntil = Date.now() + HOLD;
      calm(true);
      ptr.drag = new Turn(dir, {duration: 1000, easing: 'linear'});
      ptr.dir = dir; turn = ptr.drag;
      try{ stack.setPointerCapture(e.pointerId); }catch(_){}
      stack.classList.add('is-dragging');
    }
    var w = stack.getBoundingClientRect().width;
    var p = (ptr.dir > 0 ? -dx : dx) / (w * 0.7);
    ptr.drag.seek(p);
    var dt = now - ptr.lt; if(dt > 0){ ptr.v = (e.clientX - ptr.lx) / dt; ptr.lx = e.clientX; ptr.lt = now; }
  });
  function endPointer(e){
    if(!ptr || e.pointerId !== ptr.id) return;
    var p0 = ptr;
    ptr = null; stack.classList.remove('is-dragging');
    if(p0.drag){
      var w = stack.getBoundingClientRect().width;
      var p = (p0.dir > 0 ? -(e.clientX - p0.x) : (e.clientX - p0.x)) / (w * 0.7);
      var flick = (p0.dir > 0 ? -p0.v : p0.v) > 0.45;                  // px/ms in the turn direction
      var complete = e.type !== 'pointercancel' && (p > 0.33 || flick);
      p0.drag.release(complete);
      after(p0.drag);
      return;
    }
    // a tap (no drag) on a scanned page opens the full-size view
    if(e.type === 'pointerup' && Math.abs(e.clientX - p0.x) < 6 && Math.abs(e.clientY - p0.y) < 6){
      var fig = pages[i];
      if(fig.classList.contains('sb-scan')) openLightbox(fig);
    }
  }
  stack.addEventListener('pointerup', endPointer);
  stack.addEventListener('pointercancel', endPointer);

  /* ── autoplay ────────────────────────────────────────────────────── */
  new IntersectionObserver(function(es){
    es.forEach(function(e){ inView = e.isIntersecting; if(inView) lastTurn = Date.now(); });
  }, {threshold:0.5}).observe(book);

  Promise.all(ready).then(function(){
    setInterval(function(){
      var now = Date.now();
      if(!turn && !ptr && inView && !hovering && !document.hidden && now > holdUntil && now - lastTurn >= INTERVAL) go(1, AUTO);
    }, 250);
  });

  /* ── full-size viewer: sharp 1800px scan, loaded only on demand ──── */
  var lb = document.getElementById('sbLightbox');
  var lbImg = lb ? lb.querySelector('img') : null;
  function closeLb(){
    lb.classList.remove('open'); lb.setAttribute('aria-hidden','true');
    document.body.style.overflow = ''; if(window._lenis) window._lenis.start();
  }
  function openLightbox(fig){
    if(!lb) return;
    var im = fig.querySelector('img');
    var cur = im.currentSrc || im.src;
    var ext = (cur.match(/\.(avif|webp|jpg)(\?|$)/) || [,'jpg'])[1];
    lbImg.src = cur; lbImg.alt = im.alt;
    var big = new Image(); big.src = im.getAttribute('data-full') + '.' + ext;
    big.onload = function(){ if(lb.classList.contains('open')) lbImg.src = big.src; };
    lb.classList.add('open'); lb.setAttribute('aria-hidden','false');
    holdUntil = Date.now() + HOLD;
    document.body.style.overflow = 'hidden'; if(window._lenis) window._lenis.stop();
  }
  if(lb){
    lb.addEventListener('click', closeLb);
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && lb.classList.contains('open')) closeLb(); });
  }

  label();
})();
