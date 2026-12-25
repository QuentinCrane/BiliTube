(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeTheme = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createTheme() {
  function resolve(preference, systemDark) {
    if (preference === 'dark') return 'dark';
    if (preference === 'light') return 'light';
    return systemDark ? 'dark' : 'light';
  }
  function nextExplicit(currentResolved) { return currentResolved === 'dark' ? 'light' : 'dark'; }
  function isColor(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  }
  // Keep the stored swatch unchanged. Only adjust the rendered shade when
  // it would disappear against the selected theme's surface.
  function readableShade(hex, dark, line = false) {
    if (!isColor(hex)) return '';
    const rgb = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16));
    const linear = byte => {
      const c = byte / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    };
    for (let step = 0; step <= 32; step++) {
      const shade = rgb.map(c => Math.round(c + ((dark ? 255 : 0) - c) * step / 32));
      const [r,g,b] = shade.map(linear);
      const luminance = .2126*r + .7152*g + .0722*b;
      if (dark ? luminance >= (line ? .13 : .36) : luminance <= (line ? .38 : .13)) {
        return '#' + shade.map(c => c.toString(16).padStart(2, '0')).join('');
      }
    }
  }
  function applyColors(html, settings, theme) {
    if (!html.style) return;
    const dark = theme === 'dark';
    const accent = readableShade(settings.accentColor, dark);
    const line = readableShade(settings.replyLineColor, dark, true);
    const set = (name, value) => value ? html.style.setProperty(name, value) : html.style.removeProperty(name);
    set('--bt-user-accent', accent);
    set('--bt-reply-line', line || (accent ? 'color-mix(in srgb, var(--bt-user-accent) 58%, var(--bt-bg))' : ''));
    html.toggleAttribute('data-bt-custom-accent', Boolean(accent));
  }
  function createRevealController(doc){
    let active=null,version=0;
    function run(commit,_origin,animate=true){
      const current=++version,html=doc.documentElement;
      if(active){try{active.skipTransition();}catch{}active=null;}
      const finish=()=>{if(current===version){active=null;html.classList.remove('bt-theme-reveal','bt-theme-switching','bt-theme-animating');}};
      if(!animate||typeof doc.startViewTransition!=='function'||typeof html.animate!=='function'){finish();commit();return;}
      html.classList.add('bt-theme-reveal');
      try{
        // Defer subtree style changes until the snapshot update. Enumerating
        // document animations here forces style/layout for offscreen cards.
        const transition=doc.startViewTransition(()=>{if(current===version){html.classList.add('bt-theme-switching','bt-theme-animating');commit();}});active=transition;
        transition.ready.then(()=>{
          if(current!==version)return;
          // Only composite the old snapshot's opacity. Animating a viewport-
          // sized clip path keeps the expensive reveal active on high-DPI pages.
          html.animate({opacity:[1,0]},
            {duration:260,easing:'cubic-bezier(.33,0,.24,1)',fill:'both',pseudoElement:'::view-transition-old(root)'});
        }).catch(()=>{try{transition.skipTransition();}catch{}});
        Promise.resolve(transition.finished).catch(()=>{}).finally(finish);
        return transition.finished.catch(()=>{});
      }catch{finish();commit();}
    }
    function cancel(){version++;if(active){try{active.skipTransition();}catch{}active=null;}doc.documentElement.classList.remove('bt-theme-reveal','bt-theme-switching','bt-theme-animating');}
    return {run,cancel};
  }
  return { resolve, nextExplicit, createRevealController, isColor, readableShade, applyColors };
});
