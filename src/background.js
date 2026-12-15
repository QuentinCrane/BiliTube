'use strict';

if (typeof importScripts === 'function') importScripts('core/wbi.js');
if (typeof importScripts === 'function') importScripts('core/vfi-model-format.js', 'core/vfi-model-store.js');

function t(key, fallback, substitutions) {
  try {
    const getMessage = typeof chrome !== 'undefined' && chrome.i18n && chrome.i18n.getMessage;
    if (typeof getMessage === 'function') {
      const values = Array.isArray(substitutions) ? substitutions : substitutions == null ? [] : [String(substitutions)];
      const message = getMessage.call(chrome.i18n, key, values);
      if (message) return message;
    }
  } catch {}
  return fallback;
}

const cache = new Map();
const CACHE_LIMIT = 256;
function cached(key, ttl, loader) {
  const now = Date.now();
  const item = cache.get(key);
  if (item && item.expiresAt > now) {
    cache.delete(key); cache.set(key, item);
    return item.value;
  }
  for (const [id, entry] of cache) if (entry.expiresAt <= now) cache.delete(id);
  const value = Promise.resolve().then(loader).catch(() => null);
  const entry = { value, expiresAt: now + ttl };
  cache.delete(key); cache.set(key, entry);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  // A write or eviction may invalidate this entry before the read completes.
  value.then((resolved) => {
    if (cache.get(key) !== entry) return;
    if (resolved == null || resolved.code != null && resolved.code !== 0) cache.delete(key);
    else entry.expiresAt = Date.now() + ttl;
  });
  return value;
}
function documentCacheKey(documentId, key) {
  return `document:${documentId}:${key}`;
}
function cachedForDocument(documentId, key, ttl, loader) {
  // Bilibili may have changed accounts since another document made this read.
  return documentId ? cached(documentCacheKey(documentId, key), ttl, loader) : loader();
}
function requestSignal() {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(3500) : undefined;
}
async function json(url) {
  const response = await fetch(url, { credentials:'include', cache:'no-store', signal:requestSignal(), headers:{ Accept:'application/json, text/plain, */*' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
async function postForm(url, data = {}) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null || value === '') continue;
    body.set(key, String(value));
  }
  const response = await fetch(url, {
    method:'POST',
    credentials:'include',
    signal:requestSignal(),
    headers:{
      Accept:'application/json, text/plain, */*',
      'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8',
    },
    body:body.toString(),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
async function first(urls) {
  let last = null;
  for (const url of urls) {
    try { const payload = await json(url); last = payload; if (payload && payload.code === 0) return payload; } catch {}
  }
  return last;
}
function digits(value) { return String(value || '').replace(/\D/g, ''); }
function validBvid(value) { const bvid = String(value || '').trim(); return /^BV[0-9A-Za-z]+$/.test(bvid) ? bvid : ''; }

function previewStreamUrls(stream) {
  const primary = stream?.baseUrl || stream?.base_url || stream?.url;
  const mirrors = stream?.backupUrl || stream?.backup_url;
  const sources = [];
  for (const value of [primary, ...(Array.isArray(mirrors) ? mirrors : [])]) {
    if (typeof value !== 'string' || !value) continue;
    try {
      const source = new URL(value.replace(/^http:/i, 'https:'));
      if (source.protocol === 'https:') sources.push(source);
    } catch {}
  }
  // Prefer Bilibili's video CDN when a third-party edge is listed first.
  const videoCdn = sources.filter(source => /(^|\.)bilivideo\.com$/i.test(source.hostname));
  const [url = '', backupUrl = ''] = new Set([...videoCdn, ...sources].map(source => source.href));
  return { url, backupUrl };
}

function loadDynamic(offset, documentId) {
  return cachedForDocument(documentId, `dynamic:${offset || 'first'}`, 10000, () => {
    const query = new URLSearchParams({ type:'all' });
    if (offset) query.set('offset', offset);
    return json(`https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?${query}`);
  });
}

let wbiKeysCache = null;
let wbiKeysPromise = null;
function loadAccount(documentId) {
  return cachedForDocument(documentId, 'account', 30000, async () => {
    const nav = await json('https://api.bilibili.com/x/web-interface/nav');
    // A guest response can still carry public signing keys. Reuse just those
    // for pagination even though failed account reads must not be cached.
    const keys = globalThis.BiliTubeWbi?.keysFromNav(nav);
    if (keys) wbiKeysCache = { ...keys, timestamp:Date.now() };
    return nav;
  });
}
const HOME_REGION_RIDS = { knowledge:36, tech:188, game:4, music:3, film:181 };
const SEARCH_TYPES = {video:'video',user:'bili_user',bangumi:'media_bangumi',media:'media_ft'};
function searchCachePrefix(category,keyword) {
  const type=category==='all'?'all':SEARCH_TYPES[category]||'video';
  return `search:${type}:${encodeURIComponent(String(keyword||'').trim())}:`;
}
async function getWbiKeys(documentId) {
  const now = Date.now();
  if (wbiKeysCache && now - wbiKeysCache.timestamp < 24 * 60 * 60 * 1000) return wbiKeysCache;
  if (wbiKeysPromise) return wbiKeysPromise;
  wbiKeysPromise = (async () => {
    try {
      // Account chrome and WBI signing need the same nav response at startup.
      wbiKeysCache = null;
      await loadAccount(documentId);
      return wbiKeysCache;
    } catch { return null; }
    finally { wbiKeysPromise = null; }
  })();
  return wbiKeysPromise;
}
async function wbiJson(path, params, documentId) {
  const keys = await getWbiKeys(documentId);
  if (!keys || !globalThis.BiliTubeWbi) return null;
  const signed = globalThis.BiliTubeWbi.sign(params, keys.imgKey, keys.subKey);
  return json(`https://api.bilibili.com${path}?${signed.query}`);
}
async function wbiFirst(path, params, fallbackUrls, documentId) {
  try {
    const payload = await wbiJson(path, params, documentId);
    if (payload && payload.code === 0) return payload;
  } catch {}
  return first(fallbackUrls);
}
async function resolveVideoIdentity(params = {}) {
  let aid = digits(params.aid);
  const bvid = validBvid(params.bvid);
  let view = null;
  if (!aid && bvid) {
    try {
      view = await json(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`);
      aid = digits(view && view.data && view.data.aid);
    } catch {}
  }
  return { aid, bvid, view };
}
function invalidateWatchLater() {
  for (const key of cache.keys()) if (key.startsWith('watchlater:')) cache.delete(key);
}
let watchLaterUpdateSequence = 0;
async function publishWatchLaterUpdate(clientId) {
  invalidateWatchLater();
  try {
    await chrome.storage.local.set({bilitubeWatchLaterUpdated:{
      clientId:typeof clientId==='string'?clientId:'',
      revision:`${Date.now()}-${++watchLaterUpdateSequence}`,
    }});
  } catch {}
}
function invalidateSpaceProfile(mid) {
  const suffix = `:space-profile:${mid}`;
  for (const key of cache.keys()) if (key.startsWith('document:') && key.endsWith(suffix)) cache.delete(key);
}

async function handle(type, params = {}, sender = {}) {
  const version = params.sessionVersion;
  const documentId = sender.documentId && (Number.isSafeInteger(version) && version > 0
    ? `${sender.documentId}.${version}` : sender.documentId);
  const scopedKey = key => documentCacheKey(documentId, key);
  // A fresh document may belong to a different signed-in session.
  const watchLaterKey = type === 'watchlater' && documentId ? `watchlater:${documentId}` : '';
  // Drop later pages too, so pagination after a refresh uses the new feed.
  // The cache's entry check prevents older reads from refilling these entries.
  if (params.forceFresh === true) {
    if (type === 'home-sections' && (!Array.isArray(params.sections) || params.sections.includes('followed'))) {
      cache.delete(scopedKey('dynamic:first'));
    }
    const prefixes = {
      home:[scopedKey('home:')], 'home-category':[`home-category:${params.category || ''}`],
      'home-sections':(Array.isArray(params.sections)?params.sections:['live','popular','bangumi']).map(section=>`home-sections:${section}`),
      search:[scopedKey(searchCachePrefix(params.category,params.keyword))], dynamic:[scopedKey('dynamic:')],
      'space-archives':[scopedKey(`space-archives:${digits(params.mid)}:`)],
      'space-relations':[scopedKey(`space-relations:${digits(params.mid)}:${params.kind === 'fans' ? 'fans' : 'following'}:`)],
      account:[scopedKey('account')], subscriptions:[scopedKey('subscriptions')],
    }[type] || [];
    if(watchLaterKey)cache.delete(watchLaterKey);
    if(type==='favorites')cache.delete(scopedKey(`favorite-folders:${digits(params.mid)}`));
    if(type==='space-profile')cache.delete(scopedKey(`space-profile:${digits(params.mid)}`));
    for (const key of cache.keys()) if (prefixes.some(prefix => key.startsWith(prefix))) cache.delete(key);
  }
  if (type === 'home') {
    const page = Math.max(1, Math.min(50, Number(params.page || params.freshIdx || 1) || 1));
    const ps = 30;
    const key = `home:${page}`;
    const recommendParams = {
      web_location:1430650, y_num:4, fresh_type:3, feed_version:'V8', homepage_ver:1,
      ps, fresh_idx:page, fresh_idx_1h:page, fetch_row:page, brush:0, device:'unknown', last_y_num:4,
    };
    return cachedForDocument(documentId, key, page === 1 ? 20000 : 8000, () => wbiFirst('/x/web-interface/wbi/index/top/feed/rcmd', recommendParams, [
      `https://api.bilibili.com/x/web-interface/index/top/feed/rcmd?fresh_type=3&version=1&ps=${ps}&fresh_idx=${page}&fresh_idx_1h=${page}`,
    ], documentId));
  }
  if (type === 'home-category') {
    const category = String(params.category || '');
    const rid = Number(HOME_REGION_RIDS[category] || 0);
    if (!rid) return { code:-400, message:t('unsupported_home_category','不支持的首页分类'), data:{ list:[] } };
    const key = `home-category:${category}`;
    return cached(key, 15000, () => first([
      `https://api.bilibili.com/x/web-interface/ranking/v2?rid=${rid}&type=all`,
      `https://api.bilibili.com/x/web-interface/newlist?rid=${rid}&pn=1&ps=30`,
    ]));
  }
  if (type === 'home-sections') {
    const endpoints = {
      followed:null,
      live:'https://api.live.bilibili.com/xlive/web-interface/v1/webMain/getMoreRecList?platform=web&web_location=333.1007',
      bangumi:'https://api.bilibili.com/pgc/web/timeline?types=1&before=2&after=2',
      popular:'https://api.bilibili.com/x/web-interface/popular?ps=12&pn=1',
    };
    // Cache each source independently so a category view waits only for its
    // own endpoint, and enabling another shelf can reuse successful reads.
    const sections = Array.isArray(params.sections) ? params.sections : Object.keys(endpoints);
    const requested = [...new Set(sections.filter(key => Object.hasOwn(endpoints, key)))];
    const values = await Promise.all(requested.map(key => key === 'followed' ? loadDynamic('', documentId) : cached(`home-sections:${key}`, 30000, () => json(endpoints[key]))));
    return Object.fromEntries(requested.map((key, index) => [key, values[index]]));
  }
  if (type === 'search-suggest') {
    const term = String(params.term || params.keyword || '').trim();
    if (!term) return { code:0, data:{ result:{ tag:[] } } };
    const q = new URLSearchParams({ term, highlight:'0', spmid:'333.337', web_location:'1430654' });
    return cached(`search-suggest:${term}`, 10000, () => json(`https://api.bilibili.com/x/web-interface/suggest?${q}`));
  }
  // The native header uses this promoted word as the empty search placeholder.
  if (type === 'search-default') {
    return cached('search-default', 60000, () => json('https://api.bilibili.com/x/web-interface/search/default'));
  }
  // `search/square` is what the native focus panel renders as "bilibili热搜".
  if (type === 'search-trending') {
    return cached('search-trending', 60000, () => json('https://api.bilibili.com/x/web-interface/search/square?limit=10&platform=web'));
  }
  if (type === 'search-detail') {
    const bvid=String(params.bvid||'').trim();
    if(!/^BV[0-9A-Za-z]+$/.test(bvid))return null;
    return cached(`preview-view:${bvid}`,300000,()=>json(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`));
  }
  if (type === 'search') {
    const keyword = String(params.keyword || '').trim();
    const page = Math.max(1, Math.min(50, Number(params.page || 1) || 1));
    const category = String(params.category || 'video');
    const order = ['totalrank','click','pubdate','dm','stow','scores'].includes(params.order) ? params.order : 'totalrank';
    const duration = /^[0-4]$/.test(String(params.duration ?? 0)) ? Number(params.duration || 0) : 0;
    if (!keyword) return null;
    const cachePrefix=searchCachePrefix(category,keyword);
    const runTypedSearch = (searchType) => {
      const searchParams = {
        search_type:searchType, keyword, page, page_size:searchType==='bili_user'?36:searchType==='video'?42:12,
        order:searchType==='video'?order:'', duration:searchType==='video'?duration:0,
        category_id:'', ad_resource:searchType==='video'?5654:5646, __refresh__:true, context:'', from_spmid:'333.337',
        platform:'pc', highlight:1, single_column:0, source_tag:3, dynamic_offset:0,
        web_roll_page:1, web_location:1430654, order_sort:0, user_type:0,
      };
      const legacy = new URLSearchParams({ search_type:searchType, keyword, page:String(page), page_size:String(searchParams.page_size) });
      if (searchParams.order) legacy.set('order', searchParams.order);
      if (searchType === 'video') legacy.set('duration', String(duration));
      return wbiFirst('/x/web-interface/wbi/search/type', searchParams, [
        `https://api.bilibili.com/x/web-interface/search/type?${legacy}`,
      ], documentId);
    };
    if (category === 'all') {
      const allParams = {
        __refresh__:true, _extra:'', context:'', page, page_size:42, order:'', pubtime_begin_s:0, pubtime_end_s:0,
        duration:'', from_source:'', from_spmid:'333.337', platform:'pc', highlight:1, single_column:0,
        keyword, qv_id:'', ad_resource:5646, source_tag:3, web_roll_page:page, web_location:1430654,
      };
      const legacy = new URLSearchParams({ keyword, page:String(page), page_size:'42' });
      return cachedForDocument(documentId, `${cachePrefix}${page}`, 12000, () => wbiFirst('/x/web-interface/wbi/search/all/v2', allParams, [
        `https://api.bilibili.com/x/web-interface/search/all/v2?${legacy}`,
      ], documentId));
    }
    const searchType = SEARCH_TYPES[category] || 'video';
    return cachedForDocument(documentId, `${cachePrefix}${page}:${order}:${duration}`, 12000, () => runTypedSearch(searchType));
  }
  if (type === 'account') return loadAccount(documentId);
  if (type === 'subscriptions') return cachedForDocument(documentId, 'subscriptions', 45000, () => json('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/nav'));
  if (type === 'dynamic') return loadDynamic(String(params.offset || ''), documentId);
  // Fixed, read-only first pages. Only the requesting tab briefly caches the normalized rows.
  if (type === 'sidebar-history') return json('https://api.bilibili.com/x/web-interface/history/cursor?type=archive&ps=20');
  if (type === 'sidebar-dynamic') return json('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video');
  if (type === 'watchlater') {
    const load = () => first([
      'https://api.bilibili.com/x/v2/history/toview/web',
      'https://api.bilibili.com/x/v2/history/toview',
    ]);
    return watchLaterKey ? cached(watchLaterKey, 15000, load) : load();
  }
  if (type === 'watchlater-invalidate') {
    await publishWatchLaterUpdate(params.clientId);
    return { code:0 };
  }
  if (type === 'watchlater-toggle') {
    // A same-site fallback may complete the write even if this request fails.
    // Invalidate any read already in flight before attempting the mutation.
    invalidateWatchLater();
    const csrf = String(params.csrf || '').trim();
    const identity = await resolveVideoIdentity(params);
    const aid = digits(identity && identity.aid);
    const bvid = validBvid(identity && identity.bvid || params.bvid);
    if (!csrf || !aid) return { code:-101, message:t('login_required','请先登录 Bilibili'), aid:Number(aid||0), bvid };
    const add = params.add !== false;
    const endpoint = add ? 'https://api.bilibili.com/x/v2/history/toview/add' : 'https://api.bilibili.com/x/v2/history/toview/del';
    const result = await postForm(endpoint, { aid, csrf });
    if (result && result.code === 0) await publishWatchLaterUpdate(params.clientId);
    return { ...(result || { code:-1, message:t('request_failed','请求失败') }), aid:Number(aid), bvid };
  }
  if (type === 'space-profile') {
    const mid = digits(params.mid); if (!mid) return null;
    return cachedForDocument(documentId, `space-profile:${mid}`, 120000, () => json(`https://api.bilibili.com/x/web-interface/card?mid=${encodeURIComponent(mid)}&photo=true`));
  }
  if (type === 'space-profile-invalidate') {
    const mid = digits(params.mid);
    if (mid) invalidateSpaceProfile(mid);
    return {code:0};
  }
  if (type === 'space-follow') {
    const fid = digits(params.mid); const csrf = String(params.csrf || '').trim();
    if (!fid || !csrf) return { code:-101, message:t('login_required','请先登录 Bilibili') };
    const following = Boolean(params.following);
    const result = await postForm('https://api.bilibili.com/x/relation/modify', { fid, act:following ? 2 : 1, re_src:11, csrf });
    if (result && result.code === 0) invalidateSpaceProfile(fid);
    return result;
  }
  if (type === 'space-archives') {
    const mid = digits(params.mid); if (!mid) return null;
    const page = Math.max(1, Math.min(100, Number(params.page || 1) || 1));
    const archiveParams = { mid, pn:page, ps:30, tid:0, keyword:'', order:'pubdate' };
    const legacy = new URLSearchParams({ mid, pn:String(page), ps:'30', tid:'0', keyword:'', order:'pubdate', jsonp:'jsonp' });
    return cachedForDocument(documentId, `space-archives:${mid}:${page}`, 20000, () => wbiFirst('/x/space/wbi/arc/search', archiveParams, [
      `https://api.bilibili.com/x/space/arc/search?${legacy}`,
    ], documentId));
  }
  if (type === 'space-relations') {
    const mid = digits(params.mid); if (!mid) return null;
    const kind = params.kind === 'fans' ? 'fans' : 'following';
    const page = Math.max(1, Math.min(200, Number(params.page || 1) || 1));
    const endpoint = kind === 'fans' ? 'fans' : 'followings';
    const q = new URLSearchParams({ vmid:mid, pn:String(page), ps:'50' });
    return cachedForDocument(documentId, `space-relations:${mid}:${kind}:${page}`, 12000, () => json(`https://api.bilibili.com/x/relation/${endpoint}?${q}`));
  }
  if (type === 'favorites') {
    const mid = digits(params.mid); if (!mid) return { mid:'', folders:null, resources:null, mediaId:'', page:1, hasMore:false };
    const page = Math.max(1, Math.min(100, Number(params.page || 1) || 1));
    const keyword = String(params.keyword || '').trim();
    let mediaId = digits(params.mediaId);
    const loadResources = id => {
      if(params.forceFresh)for(const key of cache.keys())if(key.startsWith(scopedKey(`favorite-resources:${id}:`)))cache.delete(key);
      const query = new URLSearchParams({media_id:id,pn:String(page),ps:'30',keyword,order:'mtime',type:'0',tid:'0',platform:'web'});
      return cachedForDocument(documentId, `favorite-resources:${id}:${page}:${encodeURIComponent(keyword)}`, 15000, () => json(`https://api.bilibili.com/x/v3/fav/resource/list?${query}`));
    };
    const folderRequest = cachedForDocument(documentId, `favorite-folders:${mid}`, 30000, () => json(`https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=${encodeURIComponent(mid)}`));
    // Deep links and pagination already know the folder ID.
    let [folders, resources] = await Promise.all([folderRequest, mediaId ? loadResources(mediaId) : null]);
    if (!mediaId && folders?.code === 0 && Array.isArray(folders.data?.list)) {
      for (const folder of folders.data.list) {
        const id = String(folder?.id || folder?.media_id || '').trim();
        if (!/^[1-9]\d*$/.test(id)) continue;
        mediaId = id;
        break;
      }
      if (mediaId) resources = await loadResources(mediaId);
    }
    const hasMore = Boolean(resources && resources.code === 0 && resources.data && resources.data.has_more);
    return { mid, folders, resources, mediaId, page, hasMore };
  }
  if (type === 'preview') {
    const bvid = validBvid(params.bvid);
    if (!bvid) return { bvid, url:'' };
    let cid = Number(params.cid) || 0;
    if (!cid) {
      // `pagelist` returns the same first-page cid as `view` for a fraction of
      // the payload; `view` stays as the fallback for videos without pages.
      const pages = await cached(`preview-pages:${bvid}`, 300000, () => json(`https://api.bilibili.com/x/player/pagelist?bvid=${encodeURIComponent(bvid)}`));
      cid = Array.isArray(pages && pages.data) && pages.data[0] && Number(pages.data[0].cid) || 0;
      if (!cid) {
        const view = await cached(`preview-view:${bvid}`, 300000, () => json(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`));
        const info = view && view.code === 0 ? view.data || {} : {};
        cid = Number(info.cid) || Number(Array.isArray(info.pages) && info.pages[0] && info.pages[0].cid) || 0;
      }
    }
    if (!cid) return { bvid, url:'' };
    const playUrl = `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(cid)}&fnver=0&fourk=0`;
    // Silent previews can use a small AVC video stream without an audio track.
    const dash = await cached(`preview-dash:${bvid}:${cid}`, 180000, () => json(`${playUrl}&qn=16&fnval=16&platform=pc`));
    const video = dash?.code === 0 ? dash.data?.dash?.video : null;
    if (Array.isArray(video)) {
      const streams = video.filter(stream => Number(stream?.codecid) === 7)
        .sort((a, b) => (Number(a.bandwidth) || Infinity) - (Number(b.bandwidth) || Infinity));
      for (const stream of streams) {
        const sources = previewStreamUrls(stream);
        if (sources.url) return { bvid, ...sources };
      }
    }
    const play = await cached(`preview-play:${bvid}:${cid}`, 180000, () => json(`${playUrl}&qn=32&fnval=0&platform=html5&high_quality=1`));
    const item = play && play.code === 0 && play.data && Array.isArray(play.data.durl) ? play.data.durl[0] : null;
    return { bvid, ...previewStreamUrls(item) };
  }
  return null;
}

async function openOptions() {
  try {
    if (chrome.runtime && chrome.runtime.openOptionsPage) {
      await chrome.runtime.openOptionsPage();
      return true;
    }
  } catch {}
  try {
    if (chrome.tabs && chrome.tabs.create) {
      await chrome.tabs.create({ url:chrome.runtime.getURL('src/options/options.html') });
      return true;
    }
  } catch {}
  return false;
}

// Options pages and content scripts may edit the same storage keys at once.
let storageWrite = Promise.resolve();
function updateLocalStorage(key, apply, sendResponse) {
  const write = storageWrite.then(async () => {
    const current = await chrome.storage.local.get(key);
    const value = apply(current[key]);
    await chrome.storage.local.set({ [key]:value });
    return value;
  });
  storageWrite = write.catch(() => {});
  write.then(value => sendResponse({ ok:true, value }), () => sendResponse({ ok:false }));
  return true;
}

function editSearchHistory(current, edit, legacy) {
  if (edit.action === 'clear') return [];
  const rows = Array.isArray(current) ? current : Array.isArray(legacy) ? legacy : [];
  const keyword = String(edit.keyword || '').trim();
  const next = edit.action === 'add' && keyword ? [{ value:keyword, timestamp:Date.now() }] : [];
  const seen = new Set([keyword]);
  for (const row of rows) {
    const value = String(typeof row === 'string' ? row : row?.value || row?.keyword || '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    next.push({ value, timestamp:Number(row?.timestamp) || 0 });
    if (next.length >= 20) break;
  }
  return next;
}

function encodeBase64Chunk(uint8) {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < uint8.length; i += step) {
    binary += String.fromCharCode(...uint8.subarray(i, i + step));
  }
  return btoa(binary);
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onConnect) {
  chrome.runtime.onConnect.addListener((port) => {
    if (!port || port.name !== 'bilitube-vfi-model') return;
    let disconnected = false;
    port.onDisconnect.addListener(() => { disconnected = true; });
    (async () => {
      try {
        const store = typeof BiliTubeVfiModelStore !== 'undefined' ? BiliTubeVfiModelStore : null;
        if (!store) {
          if (!disconnected) port.postMessage({ type: 'error', error: 'VFI model store unavailable' });
          return;
        }
        const entry = await store.getModel();
        if (disconnected) return;
        if (!entry || !entry.buffer) {
          port.postMessage({ type: 'missing' });
          return;
        }
        const bytes = new Uint8Array(entry.buffer);
        const chunkSize = 1024 * 1024;
        const chunkCount = Math.ceil(bytes.byteLength / chunkSize);
        port.postMessage({ type: 'meta', meta: entry.meta, totalBytes: bytes.byteLength, chunkCount });
        for (let i = 0; i < chunkCount; i += 1) {
          if (disconnected) return;
          const slice = bytes.subarray(i * chunkSize, Math.min(bytes.byteLength, (i + 1) * chunkSize));
          port.postMessage({ type: 'chunk', index: i, data: encodeBase64Chunk(slice) });
        }
        if (!disconnected) port.postMessage({ type: 'done' });
      } catch (error) {
        if (!disconnected) port.postMessage({ type: 'error', error: String(error && error.message || error) });
      }
    })();
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;
  if (message.source === 'bilitube-vfi' && message.type === 'model-status') {
    const store = typeof BiliTubeVfiModelStore !== 'undefined' ? BiliTubeVfiModelStore : null;
    if (!store) { sendResponse({ ok: false, error: 'VFI model store unavailable' }); return false; }
    store.getMeta()
      .then(meta => sendResponse({ ok: true, meta }))
      .catch(error => sendResponse({ ok: false, error: String(error && error.message || error) }));
    return true;
  }
  if (message.source === 'bilitube-control' && message.type === 'update-settings') {
    const patch = message.patch;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
    return updateLocalStorage('bilitubeCoreSettings', current => ({ ...current, ...patch }), sendResponse);
  }
  if (message.source === 'bilitube-control' && message.type === 'update-sidebar') {
    const patch = message.patch;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
    return updateLocalStorage('bilitubeSidebarHiddenItems', current => {
      const hidden = new Set(Array.isArray(current) ? current : []);
      for (const [key, visible] of Object.entries(patch)) {
        if (visible === true) hidden.delete(key);
        else if (visible === false) hidden.add(key);
      }
      return [...hidden];
    }, sendResponse);
  }
  if (message.source === 'bilitube-control' && message.type === 'update-search-history') {
    if (!['add','remove','clear'].includes(message.edit?.action)) return false;
    return updateLocalStorage('bilitube_search_history', current => editSearchHistory(current, message.edit, message.legacy), sendResponse);
  }
  if (message.source === 'bilitube-control' && message.type === 'open-options') {
    openOptions().then(ok => sendResponse({ ok })).catch(error => sendResponse({ ok:false, error:String(error && error.message || error) }));
    return true;
  }
  if (message.source !== 'bilitube-api') return false;
  handle(message.type, message.params || {}, sender).then(data => sendResponse({ ok:true, data })).catch(error => sendResponse({ ok:false, error:String(error && error.message || error) }));
  return true;
});
