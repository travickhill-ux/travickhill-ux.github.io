(function(){
  "use strict";
  var GOLD = "#f1d27c", DIM = "rgba(217,173,78,.32)", PLAYED = "#e0b555";
  var players = [];
  var miniAudios = [];

  function fmt(t){ if(!isFinite(t)||t<0) t=0; var m=Math.floor(t/60), s=Math.floor(t%60); return m+":"+(s<10?"0":"")+s; }

  function peaksFromBuffer(buf, n){
    var d = buf.getChannelData(0), step = Math.floor(d.length / n) || 1, out = [];
    for (var i=0;i<n;i++){
      var s = i*step, e = Math.min(d.length, s+step), max = 0;
      for (var j=s;j<e;j+=4){ var v = Math.abs(d[j]); if (v>max) max=v; }
      out.push(max);
    }
    var top = Math.max.apply(null, out) || 1;
    return out.map(function(v){ return Math.max(0.08, v/top); });
  }

  function fallbackPeaks(n, seed){
    var out = [], x = seed || 7;
    for (var i=0;i<n;i++){ x = (x*9301+49297)%233280; var r = x/233280; var env = 0.55+0.45*Math.sin(i/n*Math.PI); out.push(Math.max(0.1,(0.35+0.65*r)*env)); }
    return out;
  }

  function Player(root){
    this.root = root;
    this.audio = root.querySelector("audio");
    this.btn = root.querySelector(".pp");
    this.wave = root.querySelector(".wave");
    this.canvas = root.querySelector("canvas");
    this.cur = root.querySelector(".t-cur");
    this.dur = root.querySelector(".t-dur");
    this.peaks = null;
    this.progress = 0;
    var self = this;
    this.btn.addEventListener("click", function(){ self.toggle(); });
    this.audio.addEventListener("play", function(){ self.onPlay(); });
    this.audio.addEventListener("pause", function(){ root.classList.remove("playing"); self.btn.setAttribute("aria-label","Play preview"); self.btn.setAttribute("aria-pressed","false"); });
    this.audio.addEventListener("ended", function(){ root.classList.remove("playing"); self.progress = 0; self.audio.currentTime = 0; self.draw(); self.cur.textContent = "0:00"; });
    this.audio.addEventListener("timeupdate", function(){ self.tick(); });
    this.audio.addEventListener("loadedmetadata", function(){ if(isFinite(self.audio.duration)) self.dur.textContent = fmt(self.audio.duration); });
    this.audio.addEventListener("error", function(){ root.classList.add("err"); });
    var seek = function(ev){
      var r = self.wave.getBoundingClientRect();
      var x = (ev.clientX - r.left) / r.width;
      x = Math.max(0, Math.min(1, x));
      if (isFinite(self.audio.duration) && self.audio.duration>0){ self.audio.currentTime = x * self.audio.duration; self.tick(); }
    };
    this.wave.addEventListener("pointerdown", function(ev){ seek(ev); self.wave.setPointerCapture && self.wave.setPointerCapture(ev.pointerId); self.drag=true; });
    this.wave.addEventListener("pointermove", function(ev){ if(self.drag) seek(ev); });
    this.wave.addEventListener("pointerup", function(){ self.drag=false; });
    this.wave.addEventListener("keydown", function(ev){
      var d = self.audio.duration; if(!isFinite(d)) return;
      if(ev.key==="ArrowRight"){ self.audio.currentTime=Math.min(d,self.audio.currentTime+2); ev.preventDefault(); }
      if(ev.key==="ArrowLeft"){ self.audio.currentTime=Math.max(0,self.audio.currentTime-2); ev.preventDefault(); }
      if(ev.key===" "||ev.key==="Enter"){ self.toggle(); ev.preventDefault(); }
    });
    window.addEventListener("resize", function(){ self.draw(); });
    this.draw();
    this.loadPeaks();
  }
  Player.prototype.toggle = function(){ if(this.audio.paused){ this.audio.play().catch(function(){}); } else { this.audio.pause(); } };
  Player.prototype.onPlay = function(){
    var me = this;
    players.forEach(function(p){ if(p!==me && !p.audio.paused) p.audio.pause(); });
    miniAudios.forEach(function(m){ if(!m.audio.paused) m.audio.pause(); });
    this.root.classList.add("playing");
    this.btn.setAttribute("aria-label","Pause preview"); this.btn.setAttribute("aria-pressed","true");
  };
  Player.prototype.tick = function(){
    var d = this.audio.duration;
    this.progress = (isFinite(d)&&d>0) ? this.audio.currentTime/d : 0;
    this.cur.textContent = fmt(this.audio.currentTime);
    this.wave.setAttribute("aria-valuenow", Math.round(this.progress*100));
    this.draw();
  };
  Player.prototype.draw = function(){
    var c = this.canvas, r = c.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (c.width !== w*dpr || c.height !== h*dpr){ c.width = w*dpr; c.height = h*dpr; }
    var ctx = c.getContext("2d");
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    var n = Math.max(24, Math.floor(w/5));
    var peaks = this.peaks;
    if (!peaks || peaks.length !== n){ peaks = this.rawPeaks ? resample(this.rawPeaks, n) : fallbackPeaks(n, 11); }
    var bw = w/n, gap = Math.max(1, bw*0.35);
    var px = this.progress * w;
    for (var i=0;i<n;i++){
      var bh = Math.max(3, peaks[i]*(h-4));
      var x = i*bw + gap/2, y = (h-bh)/2;
      ctx.fillStyle = (x+bw/2) <= px ? PLAYED : DIM;
      var rr = Math.min(2, (bw-gap)/2);
      roundRect(ctx, x, y, Math.max(1,bw-gap), bh, rr);
      ctx.fill();
    }
    if (this.progress>0){
      ctx.fillStyle = GOLD; ctx.fillRect(Math.min(w-2, px), 0, 2, h);
    }
  };
  function roundRect(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
  function resample(src, n){
    var out = [];
    for (var i=0;i<n;i++){ var a=Math.floor(i*src.length/n), b=Math.max(a+1, Math.floor((i+1)*src.length/n)), m=0; for(var j=a;j<b;j++){ if(src[j]>m) m=src[j]; } out.push(m); }
    return out;
  }
  Player.prototype.loadPeaks = function(){
    var self = this, src = this.audio.getAttribute("data-src") || this.audio.currentSrc || this.audio.src;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !window.fetch || !src) return;
    fetch(src).then(function(r){ if(!r.ok) throw new Error("audio "+r.status); return r.arrayBuffer(); }).then(function(ab){
      var ctx = new AC();
      return new Promise(function(res, rej){ var p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }).then(function(buf){ ctx.close && ctx.close(); return buf; });
    }).then(function(buf){ self.rawPeaks = peaksFromBuffer(buf, 240); self.draw(); }).catch(function(){ /* keep fallback bars */ });
  };

  document.querySelectorAll("[data-player]").forEach(function(el){ players.push(new Player(el)); });

  // Hub / card mini players: one shared audio element per card
  document.querySelectorAll("[data-mini]").forEach(function(btn){
    var audio = new Audio();
    audio.preload = "none";
    audio.src = btn.getAttribute("data-mini");
    var m = {audio: audio, btn: btn};
    miniAudios.push(m);
    btn.setAttribute("aria-pressed","false");
    btn.addEventListener("click", function(ev){
      ev.preventDefault(); ev.stopPropagation();
      if (audio.paused){
        players.forEach(function(p){ if(!p.audio.paused) p.audio.pause(); });
        miniAudios.forEach(function(o){ if(o!==m && !o.audio.paused) o.audio.pause(); });
        audio.play().catch(function(){});
      } else { audio.pause(); }
    });
    audio.addEventListener("play", function(){ btn.classList.add("playing"); btn.setAttribute("aria-pressed","true"); });
    audio.addEventListener("pause", function(){ btn.classList.remove("playing"); btn.setAttribute("aria-pressed","false"); });
    audio.addEventListener("ended", function(){ btn.classList.remove("playing"); audio.currentTime = 0; });
  });

  // Sticky mobile CTA: show after the hero CTA scrolls away
  var sticky = document.querySelector(".sticky");
  var anchor = document.querySelector("[data-sticky-anchor]");
  if (sticky && anchor && "IntersectionObserver" in window){
    new IntersectionObserver(function(entries){
      entries.forEach(function(e){ sticky.classList.toggle("on", !e.isIntersecting && e.boundingClientRect.top < 0); });
    }, {threshold: 0}).observe(anchor);
  } else if (sticky) { sticky.classList.add("on"); }

  // Copy Cash App note helper
  document.querySelectorAll("[data-copy-note]").forEach(function(b){
    b.addEventListener("click", function(){
      var t = b.getAttribute("data-copy-note");
      var done = function(){ var o=b.textContent; b.textContent="Copied"; setTimeout(function(){ b.textContent=o; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function(){});
    });
  });
})();
