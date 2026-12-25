(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubePolicy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createPolicy() {
  const coreHost = 'bilibili.com';
  const bridgeHosts = new Set(['bilibili.com', 'www.bilibili.com', 'search.bilibili.com', 'space.bilibili.com', 't.bilibili.com']);
  const mediaCatalogs = new Map([
    ['anime', 'anime'], ['guochuang', 'guochuang'], ['tv', 'tv'], ['movie', 'movie'],
    ['variety', 'variety'], ['documentary', 'documentary'], ['mooc', 'courses'], ['cheese', 'courses'],
  ]);
  const subdomains = new Map([
    ['message', 'message'], ['member', 'creator'], ['account', 'account'],
    ['passport', 'signin'], ['pay', 'payment'], ['mall', 'store'], ['show', 'tickets'],
    ['game', 'games'], ['gamecenter', 'games'], ['esports', 'esports'], ['m', 'mobile'],
    ['app', 'downloads'], ['link', 'live-studio'], ['www.link', 'live-studio'], ['player', 'embedded-watch'],
  ]);
  const infrastructure = /(?:^|\.)(?:[^.]*api|data|cm|s[0-9]*|upos[^.]*|static|image|assets|cdn|log|report|broadcast|grpc|wss?)(?=\.|$)/;

  function adapt(route, extra) { return { route, strategy: 'adapt', ...extra }; }

  function navigationIdentity(locationLike){
    const params=new URLSearchParams(locationLike.search||'');
    for(const key of ['spm_id_from','vd_source','from','from_spmid','seid','search_source','vt'])params.delete(key);
    params.sort();
    return `${locationLike.hostname}${locationLike.pathname}?${params}${locationLike.hash||''}`;
  }
  function resolve(locationLike) {
    const hostname = String(locationLike?.hostname || '').toLowerCase();
    const pathname = String(locationLike && locationLike.pathname || '/');
    const search = String(locationLike && locationLike.search || '');
    const params = new URLSearchParams(search);
    if (params.get('bilitube_native') === '1') return { route: 'native-escape', strategy: 'passthrough' };
    if ((locationLike?.protocol && !/^https?:$/.test(locationLike.protocol)) ||
        (hostname !== coreHost && !hostname.endsWith(`.${coreHost}`))) {
      return { route: 'native', strategy: 'passthrough' };
    }
    const site = hostname === coreHost ? '' : hostname.slice(0, -coreHost.length - 1);
    if (infrastructure.test(site) || /\.(?:js|mjs|css|json|xml|svg|png|jpe?g|webp|gif|ico|woff2?|pdf|m3u8|mp4|m4s)$/i.test(pathname)) {
      return { route: 'resource', strategy: 'passthrough' };
    }

    if (!site || site === 'www') {
      if (pathname === '/' || pathname === '/index.html') return { route: 'home', strategy: 'replace' };
      if (/^\/dynamic\/?$/.test(pathname)) return { route: 'dynamic', strategy: 'replace' };
      if (/^\/video\/(?:BV[0-9A-Za-z]+|av\d+)\/?$/.test(pathname)) return { route: 'watch', strategy: 'decorate' };
      if (/^\/(?:history|account\/history)(?:\/|$)/.test(pathname)) return { route: 'history', strategy: 'adapt' };
      if (/^\/(?:list\/)?watchlater(?:\/|$)/.test(pathname)) {
        const listRoot=/^\/(?:list\/)?watchlater\/?$/.test(pathname);
        const hashPlayer=/^#\/(?:av\d+|BV[0-9A-Za-z]+)(?:[/?]|$)/i.test(locationLike.hash||'');
        return !listRoot || hashPlayer || params.get('bvid') || params.get('aid')
          ? {route:'playlist-watch',strategy:'adapt'} : {route:'watchlater',strategy:'replace'};
      }
      if (/^\/(?:medialist\/play|list)\/(?:ml|fav|rl)\d+(?:\/|$)/.test(pathname) || /^\/list\/\d+(?:\/|$)/.test(pathname)) return adapt('playlist-watch');
      if (/^\/cheese\/play\//.test(pathname)) return adapt('course-watch');
      if (/^\/bangumi\/play\//.test(pathname)) return adapt('bangumi-watch');
      if (/^\/bangumi\/media\//.test(pathname)) return adapt('media-detail');
      if (/^\/bangumi(?:\/|$)/.test(pathname)) return adapt('anime');
      if (/^\/opus(?:\/|$)/.test(pathname)) return adapt('dynamic-detail');
      if (/^\/read\/cv\d+\/?$/i.test(pathname)) return adapt('article');
      if (/^\/read(?:\/|$)/.test(pathname)) return adapt('articles');
      if (/^\/v\/popular\/rank(?:\/|$)/.test(pathname)) return adapt('ranking');
      if (/^\/v\/popular(?:\/|$)/.test(pathname)) return adapt('popular');
      const section = pathname.match(/^\/(?:c|v)\/([^/]+)/)?.[1];
      if (section) return adapt('section', { section });
      const firstSegment = pathname.split('/')[1];
      if (mediaCatalogs.has(firstSegment)) return adapt(mediaCatalogs.get(firstSegment));
      if (/^\/(?:account|blackroom)(?:\/|$)/.test(pathname)) return adapt('account');
      if (/^\/(?:festival|blackboard|activity|barn)(?:\/|$)/.test(pathname)) return adapt('activity');
      if (/^\/(?:license|copyright|help|about|support|contact)(?:\/|$)/.test(pathname)) return adapt('help');
      return { route: 'native', strategy: 'adapt' };
    }

    if (hostname === 'search.bilibili.com') {
      // Keep native search when the selected filter is outside our data model.
      const nativeFilter = ['tids','tid','pubtime_begin_s','pubtime_end_s','category_id','user_type','order_sort'].some(key => params.get(key) && params.get(key) !== '0');
      const order = params.get('order'), duration = params.get('duration');
      const videoPath = /^\/video\/?$/.test(pathname);
      const page = params.get('page');
      if (page && (!/^\d+$/.test(page) || Number(page) < 1 || Number(page) > 50)) return { route: 'search-native', strategy: 'adapt' };
      if (nativeFilter || order && (videoPath ? !['totalrank','click','pubdate','dm','stow','scores'].includes(order) : true) || duration && duration !== '0' && (!videoPath || !/^[1-4]$/.test(duration))) return { route: 'search-native', strategy: 'adapt' };
      if (/^\/(?:|all)\/?$/.test(pathname)) return { route: 'search-all', strategy: 'replace' };
      if (/^\/video\/?$/.test(pathname)) return { route: 'search-video', strategy: 'replace' };
      if (/^\/upuser\/?$/.test(pathname)) return { route: 'search-user', strategy: 'replace' };
      if (/^\/bangumi\/?$/.test(pathname)) return { route: 'search-bangumi', strategy: 'replace' };
      if (/^\/media_ft\/?$/.test(pathname)) return { route: 'search-media', strategy: 'replace' };
      return { route: 'search-native', strategy: 'adapt' };
    }

    if (hostname === 'space.bilibili.com') {
      const match = pathname.match(/^\/(\d+)(?:\/([^/?#]+))?(?:\/([^/?#]+))?\/?$/);
      if (!match) return { route: 'space-native', strategy: 'adapt' };
      const mid = match[1];
      const sub = String(match[2] || '').toLowerCase();
      const subPage = String(match[3] || '').toLowerCase();
      if (!sub || sub === 'home' && !subPage) return { route: 'space-home', strategy: 'replace', mid };
      if (sub === 'upload' || sub === 'video') {
        const videoTab = !subPage || sub === 'upload' && subPage === 'video';
        const filtered = params.get('keyword') || (params.get('tid') || '0') !== '0' ||
          (params.get('pn') || '1') !== '1' || (params.get('page') || '1') !== '1' ||
          (params.get('order') || 'pubdate') !== 'pubdate';
        return { route: 'space-upload', strategy: videoTab && !filtered ? 'replace' : 'adapt', mid };
      }
      if (sub === 'fans' && (subPage === 'follow' || subPage === 'fans')) {
        const route = subPage === 'follow' ? 'space-following' : 'space-fans';
        const nativeQuery = ['pn', 'page'].some(key => params.has(key) && !['', '1'].includes(params.get(key))) ||
          ['fid', 'tagid', 'order'].some(key => params.get(key) && params.get(key) !== '0');
        return { route, strategy: nativeQuery ? 'adapt' : 'replace', mid };
      }
      if (sub === 'favlist' && !subPage) return params.get('ftype') && params.get('ftype') !== 'create' ? { route: 'space-favlist', strategy: 'adapt', mid } : { route: 'favorites', strategy: 'replace', mid };
      return { route: `space-${sub}`, strategy: 'adapt', mid };
    }

    if (hostname === 't.bilibili.com') {
      if (pathname === '/' || pathname === '') return { route: 'dynamic', strategy: 'replace' };
      if (/^\/\d+\/?$/.test(pathname)) return { route: 'dynamic-detail', strategy: 'adapt' };
      return { route: 'dynamic-native', strategy: 'adapt' };
    }
    if (site === 'live') {
      if (/^\/(?:blanc\/)?\d+\/?$/.test(pathname)) return adapt('live-watch');
      if (/^\/p\/eden\/(?:area-tags|area|rank|search|my-follow|index)(?:\/|$)/.test(pathname) || pathname === '/') return adapt('live');
      return adapt('live-studio');
    }
    if (site === 'manga') {
      if (/^\/(?:m\/)?mc\d+\/\d+\/?$/i.test(pathname)) return adapt('manga-reader');
      if (/^\/(?:m\/)?detail\//.test(pathname)) return adapt('manga-detail');
      return adapt('manga');
    }

    return adapt(subdomains.get(site) || 'service');
  }

  const catalogs = new Set([...mediaCatalogs.values(), 'articles', 'live', 'games', 'manga', 'esports']);
  function nativeProfile(route) {
    if (['popular', 'ranking', 'section', 'history', 'search-native'].includes(route) || route.startsWith('space-')) {
      const layout = route.startsWith('space-') ? 'channel' :
        route === 'search-native' ? 'results' : route === 'history' ? 'history' : 'browse';
      return { layout, guide: layout !== 'history' };
    }
    if (catalogs.has(route)) {
      const keepHeader = ['games', 'manga', 'esports', 'live'].includes(route);
      return { layout:'catalog', keepHeader };
    }
    if (['manga-reader', 'embedded-watch'].includes(route)) return { layout:'immersive', compact:true, keepHeader:true };
    if (route.endsWith('-watch')) return { layout:'watch' };
    if (['dynamic-detail', 'article', 'media-detail', 'manga-detail'].includes(route)) {
      return { layout:'detail', keepHeader:route === 'manga-detail' };
    }
    if (['account', 'creator', 'message', 'live-studio'].includes(route)) {
      return { layout:'workspace', compact:true, keepHeader:true };
    }
    if (['signin', 'payment', 'store', 'tickets'].includes(route)) {
      return { layout:'transaction', compact:true, keepHeader:true };
    }
    return { layout:'service', compact:true, keepHeader:true };
  }
  return { resolve, navigationIdentity, nativeProfile, usesBridge: host => bridgeHosts.has(host) };
});
