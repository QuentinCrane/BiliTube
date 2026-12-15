(function init(root, factory) {
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.BiliTubeReconcile=api;
})(typeof globalThis!=='undefined'?globalThis:this,function createReconcile(){
  // Staging must never detach live media. Represent unchanged cards with small
  // placeholders and resolve them only when reconciling the connected tree.
  function createReuse(articles){
    // The shelf and grid can show the same video. Reserve exact matches
    // during staging so a changed copy never steals another copy's media.
    const pool=new Map(),reserved=new Set();
    for(const node of articles){
      const key=node.__btCardKey;
      if(!key)continue;
      const copies=pool.get(key);
      if(copies)copies.push(node);
      else pool.set(key,[node]);
    }
    function take(className,key,signature){
      const copies=pool.get(key);
      if(!copies)return;
      for(const node of copies){
        if(node.className!==className||node.__btCardSignature!==signature||reserved.has(node))continue;
        reserved.add(node);
        return node;
      }
    }
    return {take,pool,reserved};
  }
  // Render new metadata offscreen, then update the connected tree. Keyed cards
  // and their media stay connected, including when home shelves arrive later.
  // `hooks.beforeApply/afterApply` bracket the single DOM mutation so a visual
  // layer can measure and transition around it without re-implementing the diff.
  // Deferred thumbnail sources and pending preview binds are collected while
  // diffing instead of re-scanning the connected tree afterwards.
  function update(target, fresh, callbacks={}, hooks={}, reuse=createReuse(target.querySelectorAll('article'))){
    const {pool,reserved}=reuse;
    const used=new Set(),removals=[];
    const deferredImgs=new Set(),pendingPreviews=new Set();
    function track(node){
      if(node.__btDeferredSrc&&node.tagName==='IMG')deferredImgs.add(node);
      if(node.__btPendingPreview)pendingPreviews.add(node);
    }
    const identity=node=>node.nodeType===3?'#text':node.nodeType===1?`${node.tagName}:${node.id||String(node.className||'').split(' ')[0]}`:String(node.nodeType);
    function place(parent,node,before){
      if(node===before)return;
      if(node.isConnected&&typeof parent.moveBefore==='function')parent.moveBefore(node,before);
      else parent.insertBefore(node,before);
    }
    function syncRetainedMedia(node,next){
      // Keep the image and any live preview connected, but refresh the
      // metadata painted over them when a later response changes the item.
      const currentThumb=node.querySelector('.bt-thumb');
      const nextThumb=next.querySelector('.bt-thumb');
      if(currentThumb&&nextThumb){
        for(const selector of ['.bt-duration','.bt-history-progress']){
          const current=currentThumb.querySelector(selector),replacement=nextThumb.querySelector(selector);
          if(current&&replacement)current.replaceWith(replacement);
          else if(current)current.remove();
          else if(replacement)currentThumb.append(replacement);
        }
      }
      const currentLink=node.matches('a')?node:node.querySelector('.bt-thumb-link,.bt-search-thumb');
      const nextLink=next.matches('a')?next:next.querySelector('.bt-thumb-link,.bt-search-thumb');
      if(currentLink&&nextLink)for(const name of ['href','target','rel']){
        if(nextLink.hasAttribute(name))currentLink.setAttribute(name,nextLink.getAttribute(name));
        else currentLink.removeAttribute(name);
      }
      const currentButton=node.querySelector('.bt-watchlater-quick');
      const nextButton=next.querySelector('.bt-watchlater-quick');
      if(currentButton&&nextButton){
        currentButton.dataset.bvid=nextButton.dataset.bvid;
        currentButton.dataset.aid=nextButton.dataset.aid;
      }
    }
    function children(parent,source){
      const old=Array.from(parent.childNodes),desired=Array.from(source.childNodes);
      const unkeyed=new Map();
      for(const node of old)if(!node.__btCardKey){
        const id=identity(node);if(!unkeyed.has(id))unkeyed.set(id,{nodes:[],index:0});
        unkeyed.get(id).nodes.push(node);
      }
      let cursor=parent.firstChild;
      for(const next of desired){
        const key=next.__btCardKey;
        let node=next.__btReuseCard;
        if(node&&used.has(node))node=null;
        if(!node&&key)node=(pool.get(key)||[]).find(item=>!used.has(item)&&!reserved.has(item)&&identity(item)===identity(next));
        if(!node&&!key){
          const group=unkeyed.get(identity(next));
          if(group){while(group.index<group.nodes.length&&used.has(group.nodes[group.index]))group.index++;node=group.nodes[group.index++];}
        }
        if(!node)node=next;
        used.add(node);place(parent,node,cursor);track(node);
        if(node!==next){
          if(next.__btSearchSource)node.__btSearchSource=next.__btSearchSource;
          if(node.nodeType===3){if(node.nodeValue!==next.nodeValue)node.nodeValue=next.nodeValue;}
          else if(node.__btCardSignature&&node.__btCardSignature===next.__btCardSignature){/* unchanged card */}
          else if(node.__btMediaKey&&node.__btMediaKey===next.__btMediaKey)syncRetainedMedia(node,next);
          else if(node.tagName==='INPUT'&&node.dataset.btPreserveDraft==='true'&&next.dataset.btPreserveDraft==='true'){
            // Keep an in-progress search and its focus when results arrive.
          }
          else if(node.tagName==='IMG'&&next.__btDeferredSrc&&node.dataset.btFullSrc===next.dataset.btFullSrc){/* retain the selected image source */}
          else if(next.__btDeferredSrc||(node.tagName==='BUTTON'||node.tagName==='INPUT')&&!(node.__btAction&&next.__btAction)){
            // A new thumbnail needs the load and fallback handlers for its own URL.
            parent.replaceChild(next,node);used.delete(node);used.add(next);node=next;track(node);
          }else{
            const previewActive=node.classList?.contains('bt-preview-active');
            if(next.__btAction)node.__btAction=next.__btAction;
            for(const attr of Array.from(node.attributes))if(!next.hasAttribute(attr.name))node.removeAttribute(attr.name);
            for(const attr of Array.from(next.attributes))if(node.getAttribute(attr.name)!==attr.value)node.setAttribute(attr.name,attr.value);
            if(previewActive)node.classList.add('bt-preview-active');
            children(node,next);node.__btCardSignature=next.__btCardSignature;node.__btMediaKey=next.__btMediaKey;node.__btCardItem=next.__btCardItem;
            if(node.__btPreviewHost&&!node.__btPreviewHost.isConnected&&next.__btPendingPreview){node.__btPendingPreview=next.__btPendingPreview;node.__btPreviewHost=next.__btPendingPreview.host;}
            track(node);
          }
        }else if(node.nodeType===1){children(node,node);}
        cursor=node.nextSibling;
      }
      for(const node of old)if(!used.has(node)){
        // Preview layers are owned by the preview controller, not the staged
        // render. A cover change must not detach an active or loading video.
        if(parent.classList?.contains('bt-thumb')&&node.classList?.contains('bt-preview-layer'))continue;
        removals.push(node);
      }
    }
    if(hooks&&typeof hooks.beforeApply==='function')hooks.beforeApply(target,fresh);
    children(target,fresh);
    for(const node of removals)if(!used.has(node))node.remove();
    if(hooks&&typeof hooks.afterApply==='function')hooks.afterApply(target);
    for(const img of deferredImgs){
      const {src,srcset}=img.__btDeferredSrc;
      delete img.__btDeferredSrc;
      if(srcset)img.srcset=srcset;
      img.src=src;
    }
    if(callbacks.bindPreview)for(const node of pendingPreviews){
      const pending=node.__btPendingPreview;if(!pending)continue;
      delete node.__btPendingPreview;callbacks.bindPreview(node,pending.item,pending.host);
    }
    if(callbacks.afterReconcile)callbacks.afterReconcile();
  }
  return {update,createReuse};
});
