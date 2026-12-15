(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createData() {
  const T = (key, fallback, substitutions) => {
    const i18n = typeof globalThis !== 'undefined' && globalThis.BiliTubeI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(key, fallback, substitutions) : fallback;
  };
  function absoluteUrl(value, base = 'https://www.bilibili.com/') {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw, base);
      if (!['http:','https:'].includes(url.protocol)) return '';
      if (url.protocol === 'http:' && /(?:^|\.)(?:hdslb\.com|bilivideo\.com)$/i.test(url.hostname)) url.protocol = 'https:';
      return url.href;
    } catch { return ''; }
  }
  function mediaUrl(value) {
    if (/^(?:data:image\/|blob:)/i.test(String(value || ''))) return String(value);
    return absoluteUrl(value);
  }
  // 中文按「万 / 亿」缩写；其他语言交给 Intl 的紧凑式（12K / 1.2M / 3B）。
  // 若沿用 10000 的除数再配 K 后缀，12,345 会显示成错误的 1.2K。
  let numberUnits = null;
  function numberFormat() {
    const i18n = typeof globalThis !== 'undefined' && globalThis.BiliTubeI18n;
    if (!i18n || typeof i18n.getUILanguage !== 'function') return null;
    if (numberUnits && numberUnits.source === i18n) return numberUnits;
    const locale = String(i18n.getUILanguage() || 'zh-CN');
    const latin = !/^zh/i.test(locale);
    let formatter = null;
    if (latin) {
      try { formatter = new Intl.NumberFormat(locale, { notation:'compact', maximumFractionDigits:1 }); } catch { formatter = null; }
    }
    numberUnits = { source:i18n, latin, formatter };
    return numberUnits;
  }
  function compactLatin(n) {
    const units = numberFormat();
    if (units && units.formatter) {
      try { return units.formatter.format(n); } catch {}
    }
    if (n >= 1000000000) return `${(n / 1000000000).toFixed(n >= 10000000000 ? 0 : 1).replace(/\.0$/, '')}B`;
    if (n >= 1000000) return `${(n / 1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}K`;
    return String(Math.round(n));
  }
  function compactNumber(value) {
    const n = Number(value || 0);
    if (!Number.isFinite(n)) return '';
    const units = numberFormat();
    if (units && units.latin) return compactLatin(n);
    if (n >= 100000000) return `${(n / 100000000).toFixed(n >= 1000000000 ? 0 : 1).replace(/\.0$/, '')}${T('unit_billion','亿')}`;
    if (n >= 10000) return `${(n / 10000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}${T('unit_ten_thousand','万')}`;
    return String(Math.round(n));
  }
  function formatDuration(seconds) {
    if(typeof seconds==='string' && /^\d+:[0-5]\d(?::[0-5]\d)?$/.test(seconds))return seconds;
    if(!Number.isFinite(Number(seconds)))return '';
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!total) return '';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }
  function timestampSeconds(value) {
    const n = Number(value || 0);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.floor(n > 1e12 ? n / 1000 : n);
  }
  function formatRelativeTime(value, nowSeconds = Math.floor(Date.now() / 1000)) {
    const ts = timestampSeconds(value);
    const now = timestampSeconds(nowSeconds) || Math.floor(Date.now() / 1000);
    if (!ts) return '';
    const diff = Math.max(0, now - ts);
    if (diff < 60) return T('just_now','刚刚');
    if (diff < 3600) { const count=Math.max(1, Math.floor(diff / 60)); return T('minutes_ago',`${count}分钟前`,[count]); }
    if (diff < 86400) { const count=Math.max(1, Math.floor(diff / 3600)); return T('hours_ago',`${count}小时前`,[count]); }
    if (diff < 30 * 86400) { const count=Math.max(1, Math.floor(diff / 86400)); return T('days_ago',`${count}天前`,[count]); }
    if (diff < 365 * 86400) { const count=Math.max(1, Math.floor(diff / (30 * 86400))); return T('months_ago',`${count}个月前`,[count]); }
    const count=Math.max(1, Math.floor(diff / (365 * 86400))); return T('years_ago',`${count}年前`,[count]);
  }
  function stripHtml(value) {
    return String(value || '')
      .replace(/<em\b[^>]*>/gi, '')
      .replace(/<\/em>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ').trim();
  }
  function homeCategoryKey(value, tid = 0) {
    const label = String(value || '').trim().toLowerCase();
    if (/直播|live/.test(label)) return 'live';
    if (/番剧|动画|anime|bangumi/.test(label)) return 'anime';
    if (/知识|knowledge/.test(label)) return 'knowledge';
    if (/科技|数码|tech|digital/.test(label)) return 'tech';
    if (/游戏|game/.test(label)) return 'game';
    if (/音乐|music/.test(label)) return 'music';
    if (/影视|电影|电视剧|纪录片|综艺|cine|film|movie|tv|documentary|variety/.test(label)) return 'film';
    const numericTid = Number(tid || 0);
    if (numericTid === 1) return 'anime';
    if (numericTid === 3) return 'music';
    if (numericTid === 4) return 'game';
    if (numericTid === 36) return 'knowledge';
    if (numericTid === 155 || numericTid === 160 || numericTid === 165 || numericTid === 211) return '';
    if (numericTid === 177 || numericTid === 181 || numericTid === 182 || numericTid === 183) return 'film';
    if (numericTid === 188 || numericTid === 95) return 'tech';
    return '';
  }
  function normalizeAccount(payload) {
    if (payload?.code === -101 || payload?.code === 0 && payload.data?.isLogin === false) {
      return { mid:'', name:'', face:'', isLogin:false };
    }
    const data = payload && payload.code === 0 && payload.data ? payload.data : null;
    if (!data) return null;
    const mid = data.mid ? String(data.mid) : '';
    return {
      mid,
      name: String(data.uname || data.name || '').trim(),
      face: mediaUrl(data.face || data.avatar || ''),
      isLogin: Boolean(data.isLogin && mid),
    };
  }
  function normalizeHome(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const items = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.item) ? payload.data.item : [];
    return items.map((raw) => {
      const item = raw && raw.business_info && raw.business_info.archive ? raw.business_info.archive : raw;
      const owner = item && item.owner || {};
      const bvid = String(item && item.bvid || '').trim();
      const title = String(item && item.title || '').trim();
      if (!bvid || !title) return null;
      const category = String(item && (item.tname || item.type_name || item.category || item.category_name) || raw && (raw.tname || raw.type_name || raw.category || raw.category_name) || '').trim();
      const categoryKey = homeCategoryKey(category, item && (item.tid || item.type_id) || raw && (raw.tid || raw.type_id));
      const publishedAt = timestampSeconds(item.pubdate || item.ctime || raw && (raw.pubdate || raw.ctime));
      const viewText = item.stat && item.stat.view != null ? `${compactNumber(item.stat.view)}${T('views','播放')}` : '';
      const publishedText = formatRelativeTime(publishedAt, nowSeconds);
      return {
        kind: 'video', bvid, title, category, categoryKey,
        aid: Number(item.aid || (item.goto==='av' && item.id)) || 0,
        href: `https://www.bilibili.com/video/${bvid}`,
        thumbnail: mediaUrl(item.pic),
        // Feed payloads already carry the first page id; the Hover Preview uses
        // it to skip a lookup round trip before it can request the stream.
        cid: Number(item.cid || raw && raw.cid) || 0,
        duration: formatDuration(item.duration || item.duraion),
        author: String(owner.name || '').trim(),
        authorMid: owner.mid ? String(owner.mid) : '',
        authorHref: owner.mid ? `https://space.bilibili.com/${owner.mid}` : '',
        avatar: mediaUrl(owner.face),
        publishedAt,
        meta: [viewText, publishedText].filter(Boolean).join(' · '),
      };
    }).filter(Boolean);
  }
  function normalizeHomeCategory(payload, categoryKey = '', nowSeconds = Math.floor(Date.now() / 1000)) {
    const list = payload && payload.code === 0 && payload.data
      ? (Array.isArray(payload.data.list) ? payload.data.list : Array.isArray(payload.data.item) ? payload.data.item : [])
      : [];
    return normalizeHome({ code:0, data:{ item:list } }, nowSeconds).map(item => ({ ...item, categoryKey:String(categoryKey || item.categoryKey || '') }));
  }
  function normalizeSpaceProfile(payload, mid) {
    if (!payload || payload.code !== 0 || !payload.data) return null;
    const data = payload.data;
    const card = data.card || {};
    const resolvedMid = String(card.mid || mid || '').replace(/\D/g, '');
    const name = String(card.name || '').trim();
    if (!resolvedMid || !name) return null;
    const fans = Number(data.follower != null ? data.follower : card.fans || 0);
    const attention = Number(card.attention || 0);
    const archiveCount = Number(card.archive_count || card.video || 0);
    return {
      mid: resolvedMid, name,
      avatar: mediaUrl(card.face),
      banner: mediaUrl(data.space && (data.space.l_img || data.space.s_img)),
      sign: String(card.sign || '').trim(),
      fans, attention, archiveCount,
      stats: [fans ? `${compactNumber(fans)}${T('fans',' 粉丝')}` : '', attention ? `${compactNumber(attention)}${T('following_count',' 关注')}` : '', archiveCount ? `${compactNumber(archiveCount)}${T('uploads',' 投稿')}` : ''].filter(Boolean).join(' · '),
      following: Boolean(data.following),
      href: `https://space.bilibili.com/${resolvedMid}`,
    };
  }
  function normalizeSpaceArchives(payload, mid, profile = {}, nowSeconds = Math.floor(Date.now() / 1000)) {
    const list = payload && payload.code === 0 && payload.data && payload.data.list && Array.isArray(payload.data.list.vlist) ? payload.data.list.vlist : [];
    const resolvedMid = String(mid || profile.mid || '').replace(/\D/g, '');
    return list.map((item) => {
      const bvid = String(item && item.bvid || '').trim();
      const title = String(item && item.title || '').trim();
      if (!bvid || !title) return null;
      return {
        kind: 'video', bvid, title,
        href: `https://www.bilibili.com/video/${bvid}`,
        aid:Number(item.aid)||0, cid:Number(item.cid)||0,
        thumbnail: mediaUrl(item.pic), duration: formatDuration(item.length || item.duration),
        author: String(profile.name || ''), avatar: mediaUrl(profile.avatar),
        authorHref: resolvedMid ? `https://space.bilibili.com/${resolvedMid}` : '',
        publishedAt: Number(item.created || 0),
        meta: [item.play != null ? `${compactNumber(item.play)}${T('views','播放')}` : '', formatRelativeTime(item.created, nowSeconds)].filter(Boolean).join(' · '),
      };
    }).filter(Boolean);
  }
  function normalizeSpaceRelations(payload, kind = 'following', page = 1) {
    if (!payload || payload.code !== 0 || !payload.data) return null;
    const data = payload.data;
    const list = Array.isArray(data.list) ? data.list : [];
    const seen = new Set();
    const items = [];
    for (const raw of list) {
      const mid = String(raw && raw.mid || '').replace(/\D/g, '');
      if (!mid || seen.has(mid)) continue;
      seen.add(mid);
      const name = stripHtml(raw.uname || raw.name || '');
      items.push({
        mid,
        name: name || `UID ${mid}`,
        avatar: mediaUrl(raw.face || raw.avatar || ''),
        sign: stripHtml(raw.sign || ''),
        href: `https://space.bilibili.com/${mid}`,
        following: kind === 'following',
      });
    }
    const parsedTotal = Number(data.total ?? undefined);
    return {
      kind: kind === 'fans' ? 'fans' : 'following',
      page: Math.max(1, Number(page) || 1),
      total: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : items.length,
      items,
    };
  }
  function normalizeSubscriptions(payload) {
    const items = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.items) ? payload.data.items : [];
    const seen = new Set();
    const output = [];
    for (const item of items) {
      const author = item && item.author || {};
      const mid = String(author.mid || '').trim();
      if (!mid || seen.has(mid)) continue;
      seen.add(mid);
      output.push({
        mid, name: String(author.name || '').trim(), avatar: mediaUrl(author.face),
        href: `https://space.bilibili.com/${mid}`,
        live: Boolean(Number(author.live_status || item.live_status || 0) > 0),
        unread: Boolean(item.has_update || item.is_new || author.has_update),
      });
      if (output.length >= 12) break;
    }
    return output;
  }

  function normalizeDynamic(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const items = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.items) ? payload.data.items : [];
    return items.map((item) => {
      const modules = item && item.modules || {};
      const author = modules.module_author || {};
      const dynamic = modules.module_dynamic || {};
      const major = dynamic.major || {};
      const archive = major.archive || null;
      const draw = major.draw || null;
      const opus = major.opus || null;
      const mid = String(author.mid || '').trim();
      const publishedAt = timestampSeconds(author.pub_ts || author.pub_time_ts || item && item.pub_ts);
      const publishedText = String(author.pub_time || '').trim() || formatRelativeTime(publishedAt, nowSeconds);
      const output = {
        id: String(item && (item.id_str || item.id) || ''),
        href: /^\d+$/.test(String(item && (item.id_str || item.id) || '')) ? `https://t.bilibili.com/${item.id_str || item.id}` : '',
        type: String(item && item.type || ''),
        author: String(author.name || '').trim(),
        avatar: mediaUrl(author.face),
        authorHref: mid ? `https://space.bilibili.com/${mid}` : '',
        time: publishedText,
        publishedAt,
        text: [...new Set([opus?.title || major.article?.title, dynamic.desc?.text || opus?.summary?.text || major.article?.desc].filter(Boolean))].join('\n').trim(),
        images: [],
        video: null,
      };
      if (draw && Array.isArray(draw.items)) output.images = draw.items.map(x => mediaUrl(x && x.src)).filter(Boolean);
      if (opus && Array.isArray(opus.pics) && !output.images.length) output.images = opus.pics.map(x => mediaUrl(x && (x.url || x.src))).filter(Boolean);
      const original = item?.orig;
      if (original) {
        const source = original.modules?.module_dynamic || {};
        const id = String(original.id_str || original.id || '');
        output.original = {
          author:String(original.modules?.module_author?.name || '').trim(),
          text:String(source.desc?.text || source.major?.archive?.title || source.major?.opus?.title || source.major?.opus?.summary?.text || source.major?.article?.title || '').trim(),
          href:/^\d+$/.test(id) ? `https://t.bilibili.com/${id}` : '',
        };
      }
      if (archive && archive.bvid && archive.title) {
        const rawViews = archive.stat && (archive.stat.play ?? archive.stat.view);
        const views = rawViews == null ? '' : String(rawViews).trim();
        const viewText = views ? (views.endsWith(T('views','播放')) ? views : `${views}${T('views','播放')}`) : '';
        output.video = {
          kind: 'video', bvid: String(archive.bvid), title: String(archive.title),
          href: `https://www.bilibili.com/video/${archive.bvid}`,
          dynamicHref: output.href,
          aid:Number(archive.aid)||0, cid:Number(archive.cid)||0,
          thumbnail: mediaUrl(archive.cover), duration: formatDuration(archive.duration_text || archive.duration),
          author: output.author, avatar: output.avatar, authorHref: output.authorHref,
          publishedAt,
          meta: [viewText, publishedText].filter(Boolean).join(' · '),
        };
      }
      return output.author || output.text || output.images.length || output.video || output.original ? output : null;
    }).filter(Boolean);
  }
  function normalizeDynamicSubscriptions(items) {
    const output = [];
    const seen = new Set();
    for (const item of Array.isArray(items) ? items : []) {
      const href = String(item && item.authorHref || '').trim();
      const mid = (href.match(/space\.bilibili\.com\/(\d+)/) || [,''])[1];
      const key = mid || href;
      if (!key || seen.has(key) || !item.author) continue;
      seen.add(key);
      output.push({
        mid, name:String(item.author || '').trim(), avatar:mediaUrl(item.avatar || ''),
        href, live:false, unread:false,
      });
      if (output.length >= 12) break;
    }
    return output;
  }
  function normalizeSidebarVideos(kind, payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    if (payload?.code !== 0) return [];
    const videos = [], seen = new Set();
    function add(item, identity = item.href) {
      if (!item.title || seen.has(identity)) return;
      seen.add(identity);
      videos.push(item);
    }
    if (kind === 'dynamic') {
      for (const {video, time} of normalizeDynamic(payload, nowSeconds)) {
        if (!video || !/^BV[0-9A-Za-z]+$/.test(video.bvid)) continue;
        const {title, href, thumbnail, duration, author} = video;
        add({title, href, thumbnail, duration, author, time});
        if (videos.length === 20) break;
      }
      return videos;
    }
    if (kind !== 'history' || !Array.isArray(payload.data?.list)) return [];
    for (const item of payload.data.list) {
      const record = item?.history;
      if (!record || record.business !== 'archive') continue;
      const bvid = String(record.bvid || '').trim();
      const id = /^BV[0-9A-Za-z]+$/.test(bvid) ? bvid : /^[1-9]\d*$/.test(record.oid) ? `av${record.oid}` : '';
      if (!id) continue;
      const url = new URL(`https://www.bilibili.com/video/${id}`);
      const page = Number(record.page);
      if (Number.isSafeInteger(page) && page > 1) url.searchParams.set('p', page);
      const identity = url.href;
      const duration = Number(item.duration);
      const seconds = Math.floor(Number(item.progress));
      const finished = seconds === -1 || (duration > 0 && seconds >= duration);
      const resume = !finished && Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
      if (resume) url.searchParams.set('t', resume);
      add({
        title:String(item.title || '').trim(), href:url.href, thumbnail:mediaUrl(item.cover),
        author:String(item.author_name || '').trim(), time:formatRelativeTime(item.view_at, nowSeconds),
        duration:formatDuration(duration), elapsed:formatDuration(resume), finished,
        progress:finished ? 1 : duration > 0 ? resume / duration : 0,
      }, identity);
      if (videos.length === 20) break;
    }
    return videos;
  }
  function normalizeWatchLater(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const items = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.list) ? payload.data.list : [];
    return items.map((item) => {
      if (!item?.title) return null;
      const owner = item.owner || {};
      const rawBvid = String(item.bvid || item.history?.bvid || '').trim();
      const bvid = /^BV[0-9A-Za-z]+$/.test(rawBvid) ? rawBvid : '';
      const rawAid = Number(item.aid);
      const aid = Number.isSafeInteger(rawAid) && rawAid > 0 ? rawAid : 0;
      if (!bvid && !aid) return null;
      const href = `https://www.bilibili.com/video/${bvid || `av${aid}`}`;
      const duration = Number(item.duration || 0);
      const durationSeconds = Number.isFinite(duration) ? Math.max(0, duration) : 0;
      const rawProgress = Number(item.progress || 0);
      const progress = durationSeconds && Number.isFinite(rawProgress)
        ? (rawProgress < 0 ? 1 : Math.min(1, rawProgress / durationSeconds)) : 0;
      const percent = Math.round(progress * 100);
      return {
        kind:'video', bvid, title:String(item.title),
        // Every item is a normal video link. The list page is kept separately for library actions.
        href, playHref:href,
        libraryHref:`https://www.bilibili.com/list/watchlater?${bvid ? `bvid=${bvid}` : `aid=${aid}`}`,
        thumbnail:mediaUrl(item.pic), duration:formatDuration(durationSeconds),
        author:String(owner.name || ''), avatar:mediaUrl(owner.face),
        authorHref:owner.mid ? `https://space.bilibili.com/${owner.mid}` : '',
        publishedAt:Number(item.pubdate || 0),
        meta:[durationSeconds ? T('watched_percent',`已观看 ${percent}%`,[percent]) : '', formatRelativeTime(item.pubdate, nowSeconds)].filter(Boolean).join(' · '),
        progress,
        aid,
      };
    }).filter(Boolean);
  }
  function normalizeFavoriteFolders(payload) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.list) ? payload.data.list : [];
    return list.flatMap(item => {
      const id = String(item?.id || item?.media_id || '').trim();
      if (!/^[1-9]\d*$/.test(id)) return [];
      return [{
        id, title:String(item.title || T('favorites_title','收藏夹')), count:Number(item.media_count || item.count || 0),
        cover:mediaUrl(item.cover), href:item.mid ? `https://space.bilibili.com/${item.mid}/favlist?fid=${id}&ftype=create` : '',
      }];
    });
  }
  function normalizeFavoriteResources(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.medias) ? payload.data.medias : [];
    return list.map((item) => {
      const upper = item && item.upper || {};
      const bvid = String(item && item.bvid || '').trim();
      if (!bvid || !item.title) return null;
      return {
        kind:'video', bvid, title:String(item.title), href:`https://www.bilibili.com/video/${bvid}`,
        thumbnail:mediaUrl(item.cover), duration:formatDuration(item.duration),
        author:String(upper.name || ''), avatar:mediaUrl(upper.face), authorHref:upper.mid ? `https://space.bilibili.com/${upper.mid}` : '',
        publishedAt:Number(item.pubtime || item.ctime || 0),
        meta:[item.cnt_info && item.cnt_info.play != null ? `${compactNumber(item.cnt_info.play)}${T('views','播放')}` : '', formatRelativeTime(item.pubtime || item.ctime, nowSeconds)].filter(Boolean).join(' · '),
      };
    }).filter(Boolean);
  }


  function normalizeSearch(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.result) ? payload.data.result : [];
    return list.map((item) => {
      const bvid = String(item && item.bvid || '').trim();
      const title = stripHtml(item && item.title);
      if (!bvid || !title) return null;
      const publishedAt = timestampSeconds(item.pubdate || item.pub_time || item.ctime);
      const publishedText = formatRelativeTime(publishedAt, nowSeconds) || stripHtml(item.publishedText || item.pubstr);
      const suppliedMeta = String(item.meta || '').trim();
      const viewText = item.viewText || (item.play != null ? compactNumber(item.play) : '');
      const meta = suppliedMeta || (viewText ? `${viewText}${T('views','播放')}` : '');
      return {
        kind:'video', bvid, aid:Number(item.aid || 0), cid:Number(item.cid) || 0, title,
        href:`https://www.bilibili.com/video/${bvid}`,
        thumbnail:mediaUrl(item.pic), duration:formatDuration(item.duration) || String(item.duration || ''),
        author:stripHtml(item.author || item.up_name || ''), avatar:mediaUrl(item.upic || item.face || ''),
        authorHref:item.mid ? `https://space.bilibili.com/${item.mid}` : '',
        publishedAt, publishedText, description:stripHtml(item.description || item.desc || ''),
        meta:[meta, publishedText && !meta.includes(publishedText) ? publishedText : ''].filter(Boolean).join(' · '),
      };
    }).filter(Boolean);
  }
  function normalizeSearchDetail(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const item=payload&&payload.code===0&&payload.data;
    if(!item)return null;
    const owner=item.owner||{}, publishedAt=timestampSeconds(item.pubdate||item.ctime);
    const publishedText=formatRelativeTime(publishedAt,nowSeconds);
    return {
      aid:Number(item.aid||0), cid:Number(item.cid || item.pages?.[0]?.cid) || 0, avatar:mediaUrl(owner.face),
      author:stripHtml(owner.name||''), authorHref:owner.mid?`https://space.bilibili.com/${owner.mid}`:'',
      description:stripHtml(item.desc||''), publishedAt, publishedText,
      meta:[item.stat&&item.stat.view!=null?`${compactNumber(item.stat.view)}${T('views','播放')}`:'',publishedText].filter(Boolean).join(' · '),
    };
  }
  function normalizeSearchAll(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const sections = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.result) ? payload.data.result : [];
    const byType = (type) => sections.find(section => section && section.result_type === type);
    const wrap = (section) => ({ code:0, data:{ result:section && Array.isArray(section.data) ? section.data : [] } });
    const videoSection = byType('video');
    const userSection = byType('bili_user');
    const bangumiSection = byType('media_bangumi');
    const mediaSection = byType('media_ft');
    return {
      videos: normalizeSearch(videoSection ? wrap(videoSection) : payload, nowSeconds),
      users: normalizeSearchUsers(wrap(userSection), {includeUploads:true, nowSeconds}),
      bangumi: normalizeSearchMedia(wrap(bangumiSection), 'bangumi', nowSeconds),
      media: normalizeSearchMedia(wrap(mediaSection), 'media', nowSeconds),
    };
  }
  function normalizeSearchUsers(payload, {includeUploads = false, nowSeconds} = {}) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.result) ? payload.data.result : [];
    return list.map((item) => {
      const mid = String(item && item.mid || '').replace(/\D/g, '');
      const name = stripHtml(item && (item.uname || item.name));
      if (!mid || !name) return null;
      const fans = Number(item.fans || item.follower || item.followers || 0);
      const videos = Number(item.videos || item.video_num || item.archives || 0);
      const creator = {
        kind:'user', mid, name,
        href:`https://space.bilibili.com/${mid}`,
        avatar:mediaUrl(item.upic || item.face || item.avatar || ''),
        sign:stripHtml(item.usign || item.sign || ''),
        following:Boolean(item.is_followed || item.following),
        fans, videos,
        meta:[fans ? `${compactNumber(fans)}${T('fans','粉丝')}` : '', videos ? T('video_count',`${compactNumber(videos)}个视频`,[compactNumber(videos)]) : ''].filter(Boolean).join(' · '),
      };
      if (includeUploads && Array.isArray(item.res)) {
        const result = item.res.map(video => ({...video, mid, author:name, upic:creator.avatar}));
        const uploads = normalizeSearch({code:0, data:{result}}, nowSeconds);
        const seen = new Set();
        creator.uploads = [];
        for (const video of uploads.sort((a,b) => b.publishedAt - a.publishedAt)) {
          if (seen.has(video.bvid)) continue;
          seen.add(video.bvid);
          creator.uploads.push(video);
          if (creator.uploads.length === 2) break;
        }
      }
      return creator;
    }).filter(Boolean);
  }
  function normalizeSearchMedia(payload, kind = 'bangumi', nowSeconds = Math.floor(Date.now() / 1000)) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.result) ? payload.data.result : [];
    return list.map((item) => {
      const mediaId = String(item && (item.media_id || item.season_id || item.id) || '').replace(/\D/g, '');
      const seasonId = String(item && item.season_id || '').replace(/\D/g, '');
      const title = stripHtml(item && (item.title || item.org_title));
      if (!title || (!mediaId && !seasonId)) return null;
      const publishedAt = timestampSeconds(item.pubtime || item.pubdate || item.ctime);
      const isBangumi = kind === 'bangumi';
      const href = seasonId ? `https://www.bilibili.com/bangumi/play/ss${seasonId}` : `https://www.bilibili.com/bangumi/media/md${mediaId}`;
      const score = item.media_score && (item.media_score.score || item.media_score.user_count) ? String(item.media_score.score || '') : '';
      return {
        kind:isBangumi ? 'bangumi' : 'media', mediaId, seasonId, title, href,
        thumbnail:mediaUrl(item.cover || item.pic || ''),
        description:stripHtml(item.desc || item.cv || item.staff || ''),
        meta:[String(item.areas || '').trim(), String(item.styles || '').trim(), score ? `${score}${T('score','分')}` : '', formatRelativeTime(publishedAt, nowSeconds)].filter(Boolean).join(' · '),
      };
    }).filter(Boolean);
  }
  function normalizeSearchSuggestions(payload) {
    const tags = payload && payload.code === 0 && payload.data && payload.data.result && Array.isArray(payload.data.result.tag)
      ? payload.data.result.tag
      : payload && payload.code === 0 && payload.result && Array.isArray(payload.result.tag) ? payload.result.tag : [];
    const seen = new Set();
    return tags.map(item => stripHtml(item && (item.value || item.term || item.name))).filter(value => {
      if (!value || seen.has(value)) return false;
      seen.add(value); return true;
    }).slice(0, 10);
  }
  function normalizeSearchDefaultWord(payload) {
    const data = payload && payload.code === 0 && payload.data ? payload.data : null;
    return data ? stripHtml(data.show_name || data.name || '') : '';
  }
  function normalizeSearchTrending(payload) {
    const trending = payload && payload.code === 0 && payload.data && payload.data.trending ? payload.data.trending : null;
    if (!trending) return { title:'', items:[] };
    const list = Array.isArray(trending.list) ? trending.list : [];
    const pinned = Array.isArray(trending.top_list) ? trending.top_list : [];
    const items = [], seen = new Set();
    for (const raw of pinned.concat(list)) {
      const keyword = stripHtml(raw && (raw.keyword || raw.name || raw.show_name));
      if (!keyword || seen.has(keyword)) continue;
      seen.add(keyword);
      items.push({
        keyword,
        label: stripHtml(raw.show_name || raw.name || keyword),
        icon: mediaUrl(raw.icon || ''),
        position: items.length + 1,
        pinned: pinned.includes(raw),
      });
      if (items.length >= 10) break;
    }
    return { title: stripHtml(trending.title || ''), items };
  }
  function normalizeLiveShelf(payload) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.recommend_room_list) ? payload.data.recommend_room_list : [];
    return list.map((item) => {
      if (!item || item.is_ad || item.show_ad_icon) return null;
      const roomId = String(item.roomid || item.room_id || '').replace(/\D/g, '');
      const title = String(item.title || '').trim();
      if (!roomId || !title) return null;
      const online = Number(item.online || item.watched_show && item.watched_show.num || 0);
      const uid = String(item.uid || '').replace(/\D/g, '');
      return {
        kind:'live', title, href:`https://live.bilibili.com/${roomId}`,
        thumbnail:mediaUrl(item.keyframe || item.cover), duration:'LIVE',
        author:String(item.uname || '').trim(), avatar:mediaUrl(item.face),
        authorHref:uid ? `https://space.bilibili.com/${uid}` : '',
        meta:[online ? `${compactNumber(online)}${T('watching','人正在观看')}` : T('live_now','正在直播'), String(item.area_v2_name || '').trim()].filter(Boolean).join(' · '),
        roomId,
      };
    }).filter(Boolean);
  }

  function normalizeBangumiShelf(payload) {
    const days = payload && payload.code === 0 && Array.isArray(payload.result) ? payload.result : [];
    const episodes = [];
    for (const day of days) {
      for (const ep of Array.isArray(day && day.episodes) ? day.episodes : []) {
        const episodeId = String(ep && (ep.episode_id || ep.ep_id || ep.id) || '').replace(/\D/g, '');
        if (!episodeId) continue;
        const episodeLabel = String(ep.pub_index || ep.pub_title || ep.title || '').trim();
        const seriesTitle = String(ep.season_title || ep.show_title || ep.long_title || ep.title || episodeLabel || T('bangumi','番剧')).trim();
        episodes.push({
          kind:'bangumi', title:seriesTitle, href:`https://www.bilibili.com/bangumi/play/ep${episodeId}`,
          thumbnail:mediaUrl(ep.ep_cover || ep.square_cover || ep.cover), duration:episodeLabel,
          author:T('bangumi','番剧'), avatar:'', authorHref:'https://www.bilibili.com/anime/',
          meta:[episodeLabel && episodeLabel !== seriesTitle ? episodeLabel : '', String(ep.pub_time || '').trim(), String(ep.plays || '').trim(), String(ep.follows || '').trim()].filter(Boolean).join(' · '),
          publishedAt:Number(day && day.date_ts || 0), episodeId,
        });
      }
    }
    return episodes;
  }

  function normalizePopularShelf(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    const list = payload && payload.code === 0 && payload.data && Array.isArray(payload.data.list) ? payload.data.list : [];
    return list.map((item) => {
      const owner = item && item.owner || {};
      const bvid = String(item && item.bvid || '').trim();
      const title = String(item && item.title || '').trim();
      if (!bvid || !title) return null;
      const publishedAt = timestampSeconds(item.pubdate || item.ctime);
      return {
        kind:'video', bvid, title, href:`https://www.bilibili.com/video/${bvid}`,
        thumbnail:mediaUrl(item.pic), duration:formatDuration(item.duration),
        author:String(owner.name || '').trim(), avatar:mediaUrl(owner.face),
        authorHref:owner.mid ? `https://space.bilibili.com/${owner.mid}` : '',
        publishedAt,
        meta:[item.stat && item.stat.view != null ? `${compactNumber(item.stat.view)}${T('views','播放')}` : '', formatRelativeTime(publishedAt, nowSeconds)].filter(Boolean).join(' · '),
      };
    }).filter(Boolean);
  }

  function normalizeFollowedVideoShelf(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
    return normalizeDynamic(payload, nowSeconds).map(item => item.video).filter(Boolean);
  }

  function normalizeSearchItem(item) {
    if (!item || !item.title || !item.href) return null;
    return {
      kind: 'video', bvid: String(item.bvid || ''), title: String(item.title).trim(),
      href: absoluteUrl(item.href), thumbnail: mediaUrl(item.thumbnail), duration: String(item.duration || ''),
      author: String(item.author || '').trim(), avatar: mediaUrl(item.avatar),
      authorHref: absoluteUrl(item.authorHref), meta: String(item.meta || '').trim(),
      publishedText:String(item.publishedText || '').trim(), description:stripHtml(item.description||''),
    };
  }
  return { absoluteUrl, mediaUrl, compactNumber, formatDuration, formatRelativeTime, stripHtml, homeCategoryKey, normalizeAccount, normalizeHome, normalizeHomeCategory, normalizeSpaceProfile, normalizeSpaceArchives, normalizeSpaceRelations, normalizeSubscriptions, normalizeDynamic, normalizeDynamicSubscriptions, normalizeSidebarVideos, normalizeWatchLater, normalizeFavoriteFolders, normalizeFavoriteResources, normalizeSearch, normalizeSearchDetail, normalizeSearchAll, normalizeSearchUsers, normalizeSearchMedia, normalizeSearchSuggestions, normalizeSearchDefaultWord, normalizeSearchTrending, normalizeLiveShelf, normalizeBangumiShelf, normalizePopularShelf, normalizeFollowedVideoShelf, normalizeSearchItem };
});
