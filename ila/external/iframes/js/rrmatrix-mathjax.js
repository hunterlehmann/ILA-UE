// external/iframes/js/rrmatrix-mathjax.js
// MathJax + responsive-layout adapter for the legacy RRMatrix in slideshow.js.
// Load: mathjax-setup.js (head), then slideshow.js, demo-theme.js, this file.
(function () {
  'use strict';
  if (!window.katex || typeof katex.renderToString !== 'function') throw new Error('Load after slideshow.js');
  if (typeof mathJaxReady === 'undefined') throw new Error('Load after mathjax-setup.js');

  function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function approx(tex) {
    return String(tex).replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g,'$1/$2')
      .replace(/\\(?:bigl|bigr|left|right)/g,'').replace(/\\times/g,'×').replace(/\\cdot/g,'·')
      .replace(/\\,/g,' ').replace(/\\!/g,'').replace(/[{}]/g,'');
  }
  // RRMatrix measures this HTML synchronously.  It must have a width, but it
  // must NOT be visible: otherwise the temporary text and MathJax can appear
  // together as doubled entries while async typesetting finishes.
  function placeholder(tex) {
    return '<span class="rr-mjx" style="visibility:hidden" data-rr-tex="'+
      esc(encodeURIComponent(String(tex)))+'">'+esc(approx(tex))+'</span>';
  }
  katex.renderToString = placeholder;
  katex.render = function(tex,el){
    mathJaxReady.then(function(){ return MathJax.tex2chtmlPromise(tex,{display:false}); })
      .then(function(node){ el.replaceChildren(node); });
  };

  var queued=new WeakSet();
  function convert(root){
    var nodes=[];
    if(root.nodeType===1 && root.matches && root.matches('.rr-mjx')) nodes.push(root);
    if(root.querySelectorAll) nodes=nodes.concat(Array.prototype.slice.call(root.querySelectorAll('.rr-mjx')));
    nodes.forEach(function(el){
      if(queued.has(el)) return; queued.add(el);
      var tex; try{tex=decodeURIComponent(el.getAttribute('data-rr-tex'));}catch(e){tex=el.textContent;}
      mathJaxReady.then(function(){
        MathJax.texReset();
        return MathJax.tex2chtmlPromise(tex,{display:false});
      }).then(function(node){
        // Crucial: remove the provisional text before revealing the span.
        el.replaceChildren(node);
        el.removeAttribute('data-rr-tex');
        el.style.visibility='visible';
      }).catch(function(err){ console.error('RRMatrix MathJax render failed:',err); });
    });
  }
  new MutationObserver(function(rs){rs.forEach(function(r){Array.prototype.forEach.call(r.addedNodes,convert);});})
    .observe(document.documentElement,{childList:true,subtree:true});

  // The converted iframe keeps the original 800px MathBox coordinate system,
  // but the original demo puts that canvas LEFT of the slideshow.  Scale only
  // the matrix canvas; never scale the controls/text.
  function installLayout(){
    var style=document.createElement('style');
    style.textContent='\
html,body{margin:0!important;width:100%!important;height:100%!important;overflow:hidden!important;background:#fff}\
#stage{width:100%!important;max-width:none!important;height:100%!important;display:flex!important;align-items:center!important;text-align:center}\
#mathbox{flex:0 0 800px!important;width:800px!important;height:300px!important;transform-origin:left center!important}\
.centered{flex:1 1 auto!important;width:auto!important;min-width:0!important;padding:0 12px!important}\
.slideshow.rrmat{width:100%!important;margin:0 0 18px!important;display:flex!important;align-items:center!important}\
.slideshow.rrmat .controls{flex:0 0 190px!important}\
.slideshow.rrmat .caption{float:none!important;display:block!important;flex:1 1 auto!important;width:auto!important;height:auto!important;min-height:44px!important;padding:0 8px!important;white-space:normal!important;overflow:visible!important;line-height:1.35!important}\
.my-turn{width:100%!important;min-width:0!important;text-align:center!important}\
.rr-mjx{display:inline-block!important;white-space:nowrap!important}\
.rr-mjx mjx-container{margin:0!important}\
';
    document.head.appendChild(style);
    function fit(){
      var box=document.getElementById('mathbox'), stage=document.getElementById('stage');
      if(!box||!stage)return;
      var target=Math.max(260,Math.min(440,stage.clientWidth*.42));
      var scale=target/800;
      box.style.transform='scale('+scale+')';
      // transform doesn't change flex layout size; cancel the unused width.
      box.style.marginRight=-(800-target)+'px';
    }
    fit(); window.addEventListener('resize',fit);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',installLayout);
  else installLayout();
})();
