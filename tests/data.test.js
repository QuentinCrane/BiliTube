const test = require('node:test');
const assert = require('node:assert/strict');
const Data = require('../src/core/data.js');

test('sidebar history resumes the right part, clamps progress and restarts completed videos',()=>{
  const record={business:'archive',page:3,bvid:'BVpart'};
  const video={history:record,title:'In progress',author_name:'Creator',view_at:400,progress:125,duration:400,cover:'//i0.hdslb.com/a.jpg'};
  const rows=Data.normalizeSidebarVideos('history',{code:0,data:{list:[
    null,{...video,history:{business:'article',oid:1}},video,video,
    {...video,progress:-1,history:{business:'archive',bvid:'BVdone',page:1}},
    {...video,progress:450,history:{business:'archive',oid:42}},
    {...video,progress:0,history:{business:'archive',oid:55,page:0}},
    {...video,history:{business:'archive',bvid:'BVx?param',oid:'1/foo'},uri:'javascript:alert(1)'},
  ]}},1000);
  assert.deepEqual(rows.map(row=>row.href),['BVpart?p=3&t=125','BVdone','av42','av55'].map(id=>'https://www.bilibili.com/video/'+id));
  assert.equal(rows[0].time,'10分钟前');
  assert.equal(rows[0].elapsed,'2:05');
  assert.equal(rows[0].progress,125/400);
  assert.equal(rows[0].thumbnail,'https://i0.hdslb.com/a.jpg');
  assert.deepEqual(rows.map(row=>row.finished),[false,true,true,false]);
  assert.deepEqual(rows.map(row=>row.progress),[125/400,1,1,0]);
});

test('sidebar history uses the latest progress for each part of an archive',()=>{
  const part=(page,progress)=>({history:{business:'archive',bvid:'BVmulti',page},title:'Series',is_finish:1,progress,duration:250});
  const rows=Data.normalizeSidebarVideos('history',{code:0,data:{list:[part(1,77),part(1,10),part(2,80)]}});
  assert.deepEqual(rows.map(item=>item.href),[
    'https://www.bilibili.com/video/BVmulti?t=77',
    'https://www.bilibili.com/video/BVmulti?p=2&t=80',
  ]);
});

test('sidebar uploads retain publishing order, skip non-video posts and show at most twenty distinct videos',()=>{
  const post=bvid=>({modules:{module_author:{name:'Author',pub_time:'Yesterday'},module_dynamic:{major:{
    archive:{title:'Title',duration_text:'2:50',bvid}
  }}}});
  const items=[null,{modules:{module_dynamic:{desc:{text:'text only'}}}},post('BVx?bad'),post('BVa'),post('BVa'),...Array.from({length:22},(_,i)=>post('BV'+i))];
  const rows=Data.normalizeSidebarVideos('dynamic',{code:0,data:{items}});
  assert.equal(rows.length,20);
  assert.deepEqual(rows.map(row=>row.href.split('/').pop()),['BVa',...Array.from({length:19},(_,i)=>'BV'+i)]);
  assert.equal(rows[0].duration,'2:50');
  assert.equal(rows[0].time,'Yesterday');
  assert.deepEqual(Data.normalizeSidebarVideos('dynamic',{code:-101,data:{items}}),[]);
});

test('forwarded dynamics preserve both the shared post and the original discussion target',()=>{
  const [post]=Data.normalizeDynamic({code:0,data:{items:[{
    id_str:'101',modules:{module_dynamic:{desc:{text:'My comment'}}},
    orig:{id_str:'99',modules:{module_author:{name:'Creator'},module_dynamic:{major:{archive:{title:'Original video'}}}}},
  }]}});
  assert.equal(post.href,'https://t.bilibili.com/101');
  assert.equal(post.text,'My comment');
  assert.deepEqual(post.original,{author:'Creator',text:'Original video',href:'https://t.bilibili.com/99'});
});

test('media search routes media and season ids independently',()=>{
  const items=Data.normalizeSearchMedia({code:0,data:{result:[{title:'Details',media_id:8},{title:'Player',media_id:8,season_id:10}]}});
  assert.deepEqual(items.map(item=>item.href),['https://www.bilibili.com/bangumi/media/md8','https://www.bilibili.com/bangumi/play/ss10']);
});

test('normalizes home recommendation into navigable creator-aware card', () => {
  const out = Data.normalizeHome({ code: 0, data: { item: [{
    bvid: 'BV1TEST123', title: '测试视频', pic: 'http://i0.hdslb.com/a.jpg', duration: 125,
    owner: { mid: 99, name: 'UP测试', face: 'http://i0.hdslb.com/u.jpg' },
    stat: { view: 123456 },
  }] } });
  assert.equal(out.length, 1);
  assert.equal(out[0].href, 'https://www.bilibili.com/video/BV1TEST123');
  assert.equal(out[0].authorHref, 'https://space.bilibili.com/99');
  assert.equal(out[0].thumbnail.startsWith('https://'), true);
  assert.equal(out[0].duration, '2:05');
});

test('normalizes homepage category metadata for BiliTube filters', () => {
  const out = Data.normalizeHome({ code: 0, data: { item: [
    { bvid:'BV1TECH', title:'科技视频', tname:'科技', tid:188, owner:{ mid:1, name:'UP' } },
    { bvid:'BV1FILM', title:'影视视频', tname:'影视', tid:181, owner:{ mid:2, name:'UP2' } },
  ] } });
  assert.equal(out[0].categoryKey, 'tech');
  assert.equal(out[1].categoryKey, 'film');
  assert.equal(Data.homeCategoryKey('番剧'), 'anime');
});

test('normalizes public region ranking items into category cards', () => {
  const out = Data.normalizeHomeCategory({ code:0, data:{ list:[{ bvid:'BV1REGION', title:'分区视频', pic:'//i0.hdslb.com/r.jpg', duration:61, owner:{mid:5,name:'UP'} }] } }, 'tech');
  assert.equal(out.length, 1);
  assert.equal(out[0].categoryKey, 'tech');
  assert.equal(out[0].href, 'https://www.bilibili.com/video/BV1REGION');
});

test('space profile never fabricates identity and preserves MID', () => {
  const profile = Data.normalizeSpaceProfile({ code: 0, data: {
    card: { mid: '357702240', name: 'Creator', face: '//i0.hdslb.com/f.jpg', sign: 'hello', fans: 1200, attention: 12, archive_count: 33 },
    follower: 1300, following: true, space: { l_img: '//i0.hdslb.com/banner.jpg' },
  } }, '357702240');
  assert.equal(profile.mid, '357702240');
  assert.equal(profile.name, 'Creator');
  assert.equal(profile.following, true);
  assert.equal(profile.banner.startsWith('https://'), true);
  assert.equal(Data.normalizeSpaceProfile({ code: -1 }, '123'), null);
});

test('space archive cards use supplied creator identity', () => {
  const cards = Data.normalizeSpaceArchives({ code: 0, data: { list: { vlist: [{ bvid:'BV1ARC', title:'投稿', pic:'//i0.hdslb.com/v.jpg', play:888, length:'03:21' }] } } }, '7', { name:'A', avatar:'https://x/a.jpg' });
  assert.equal(cards[0].author, 'A');
  assert.equal(cards[0].authorHref, 'https://space.bilibili.com/7');
});

test('subscription nav keeps live and unread signals', () => {
  const list = Data.normalizeSubscriptions({ code:0, data:{ items:[{ author:{ mid:1, name:'One', face:'//i0.hdslb.com/1.jpg', live_status:1 }, has_update:true }] } });
  assert.deepEqual({ mid:list[0].mid, live:list[0].live, unread:list[0].unread }, { mid:'1', live:true, unread:true });
});

test('search DOM-shaped item normalization keeps distinct video and author links', () => {
  const card = Data.normalizeSearchItem({ title:'Result', href:'/video/BV1R', author:'Maker', authorHref:'https://space.bilibili.com/2', thumbnail:'//i0.hdslb.com/r.jpg', meta:'1万播放' });
  assert.equal(card.href, 'https://www.bilibili.com/video/BV1R');
  assert.equal(card.authorHref, 'https://space.bilibili.com/2');
});

test('search cards retain result fields and fill missing details from video metadata', () => {
  const now=1_800_000_000;
  const api=Data.normalizeSearch({code:0,data:{result:[{bvid:'BVtest',aid:12,cid:34,title:'<em>相机</em>',mid:42,author:'作者',play:12345,pubdate:now-86400,description:'简介 <em>文字</em>',upic:'//i0.hdslb.com/face.jpg'}]}},now)[0];
  assert.equal(api.description,'简介 文字');assert.equal(api.meta,'1.2万播放 · 1天前');assert.equal(api.avatar,'https://i0.hdslb.com/face.jpg');assert.equal(api.aid,12);
  const native=Data.normalizeSearch({code:0,data:{result:[{bvid:'BVdom',title:'原生',author:'作者',viewText:'27万',publishedText:'3天前'}]}},now)[0];
  assert.equal(native.meta,'27万播放 · 3天前');
  assert.equal(api.cid,34);assert.equal(native.cid,0);
  const detail=Data.normalizeSearchDetail({code:0,data:{aid:12,pages:[{cid:34}],owner:{mid:42,name:'作者',face:'//i0.hdslb.com/face.jpg'},stat:{view:12345},pubdate:now-86400,desc:'视频简介'}},now);
  assert.equal(detail.avatar,'https://i0.hdslb.com/face.jpg');assert.equal(detail.authorHref,'https://space.bilibili.com/42');assert.equal(detail.description,'视频简介');assert.equal(detail.meta,api.meta);
  assert.equal(detail.publishedText,'1天前');
  assert.equal(detail.cid,34);
  assert.equal(Data.normalizeSearchDetail({code:-403}),null);
});

test('comprehensive search keeps the latest two distinct creator uploads and supports flat video results', () => {
  const now = 1_800_000_000;
  const latest = { bvid:'BVlatest', title:'<em>新投稿</em>', desc:'简介', play:256, pubdate:now-3600, duration:125 };
  const older = { bvid:'BVolder', title:'之前的投稿', pubdate:now-86400 };
  const creator = { mid:42, uname:'<em>作者</em>', upic:'//i0.hdslb.com/face.jpg', res:[older,latest,latest,{ bvid:'BVthird', title:'第三条', pubdate:now-172800 },null] };
  const video = { ...latest, meta:'256播放' };
  const grouped = Data.normalizeSearchAll({code:0,data:{result:[{result_type:'bili_user',data:[creator]}, {result_type:'video',data:[video]}]}},now);
  const flat = Data.normalizeSearchAll({code:0,data:{result:[video]}},now);
  assert.deepEqual(grouped.videos,flat.videos);
  assert.deepEqual(flat.users,[]);
  assert.equal(flat.videos[0].meta,'256播放 · 1小时前');
  const uploads = grouped.users[0].uploads;
  assert.deepEqual(uploads.map(item=>item.bvid),['BVlatest','BVolder']);
  assert.equal(uploads[0].title,'新投稿');
  assert.equal(uploads[0].duration,'2:05');
  assert.equal(uploads[0].description,'简介');
  assert.equal(uploads[0].author,'作者');
  assert.equal(uploads[0].authorHref,'https://space.bilibili.com/42');
  assert.equal(uploads[0].avatar,'https://i0.hdslb.com/face.jpg');
});

test('normalizes dynamic feed video and text cards without DOM selectors', () => {
  const list = Data.normalizeDynamic({ code: 0, data: { items: [
    { id_str:'1', type:'DYNAMIC_TYPE_AV', modules:{ module_author:{ mid:7, name:'UP', face:'//i0.hdslb.com/a.jpg', pub_time:'刚刚' }, module_dynamic:{ major:{ archive:{ bvid:'BV1DYN', title:'新视频', cover:'//i0.hdslb.com/v.jpg', desc:'简介', stat:{ play:'1.2万' } } }, desc:{ text:'发布了视频' } } } },
    { id_str:'2', type:'DYNAMIC_TYPE_DRAW', modules:{ module_author:{ mid:8, name:'摄影UP', face:'//i0.hdslb.com/b.jpg', pub_time:'1小时前' }, module_dynamic:{ desc:{ text:'今天出去拍照了' }, major:{ draw:{ items:[{src:'//i0.hdslb.com/p.jpg'}] } } } } },
  ] } });
  assert.equal(list.length, 2);
  assert.equal(list[0].video.href, 'https://www.bilibili.com/video/BV1DYN');
  assert.equal(list[0].video.dynamicHref, 'https://t.bilibili.com/1');
  assert.equal(list[1].href, 'https://t.bilibili.com/2');
  assert.equal(list[0].authorHref, 'https://space.bilibili.com/7');
  assert.equal(list[1].images[0].startsWith('https://'), true);
});

test('dynamic video metadata keeps publish time and zero views distinct', () => {
  const video = stat => ({id_str:'123',modules:{module_author:{name:'UP',pub_time:'刚刚'},module_dynamic:{major:{archive:{bvid:'BV1DYN',title:'投稿',stat}}}}});
  const items = Data.normalizeDynamic({code:0,data:{items:[video(undefined),video({play:0}),video({view:'1.2万'})]}});
  assert.deepEqual(items.map(item => item.video.meta), ['刚刚','0播放 · 刚刚','1.2万播放 · 刚刚']);
});

test('derives sidebar subscription creators from dynamic feed authors', () => {
  const creators = Data.normalizeDynamicSubscriptions([
    { author:'UP一', authorHref:'https://space.bilibili.com/11', avatar:'//i0.hdslb.com/a.jpg' },
    { author:'UP一', authorHref:'https://space.bilibili.com/11', avatar:'//i0.hdslb.com/a.jpg' },
    { author:'UP二', authorHref:'https://space.bilibili.com/22', avatar:'//i0.hdslb.com/b.jpg' },
  ]);
  assert.deepEqual(creators.map(item => item.mid), ['11','22']);
  assert.equal(creators[0].avatar.startsWith('https://'), true);
});

test('normalizes watch later API list into progress-aware video cards', () => {
  const out = Data.normalizeWatchLater({ code:0, data:{ list:[{ aid:1,bvid:'BV1LATER',title:'稍后再看',pic:'//i0.hdslb.com/l.jpg',duration:200,progress:50,owner:{mid:9,name:'UP',face:'//i0.hdslb.com/u.jpg'} }] } });
  assert.equal(out[0].href, 'https://www.bilibili.com/video/BV1LATER');
  assert.equal(out[0].libraryHref, 'https://www.bilibili.com/list/watchlater?bvid=BV1LATER');
  assert.equal(out[0].progress, 0.25);
  assert.equal(out[0].authorHref, 'https://space.bilibili.com/9');
});

test('home cards keep a known archive identifier for Watch Later without a video lookup', () => {
  const list = [
    {bvid:'BVdirect',title:'Direct ID',aid:42},
    {bvid:'BVrecommendation',title:'Recommendation ID',goto:'av',id:43},
    {business_info:{archive:{bvid:'BVembedded',title:'Embedded archive',aid:44}}},
    {bvid:'BVunknown',title:'Unknown recommendation type',goto:'unknown',id:45},
  ];
  assert.deepEqual(Data.normalizeHome({code:0,data:{item:list}}).map(item=>item.aid),[42,43,44,0]);
});

test('Watch Later keeps playable legacy entries that only have an AV identifier', () => {
  const list = [{aid:42,title:'Legacy video',duration:200,progress:-1}, {title:'Missing identifier'}];
  const [item, ...remaining] = Data.normalizeWatchLater({code:0,data:{list}});
  assert.equal(item.href, 'https://www.bilibili.com/video/av42');
  assert.equal(item.libraryHref, 'https://www.bilibili.com/list/watchlater?aid=42');
  assert.equal(item.progress, 1);
  assert.equal(remaining.length, 0);
});

test('Watch Later renders a finite percentage when playback progress is missing or invalid', () => {
  const list = [
    {bvid:'BVmissing',title:'Missing progress',duration:90,progress:'unavailable'},
    {bvid:'BVoverflow',title:'Overflow',duration:'1e400',progress:10},
    {bvid:'BVcompleted',title:'Completed',duration:90,progress:-1},
  ];
  const items = Data.normalizeWatchLater({code:0,data:{list}});
  assert.deepEqual(items.map(item=>item.progress),[0,0,1]);
  assert.ok(items.every(item=>!item.meta.includes('NaN')));
});

test('a relationship page with no reported total counts its visible entries', () => {
  const result = Data.normalizeSpaceRelations({code:0,data:{total:null,list:[{mid:7,uname:'Fixture'}]}},'fans');
  assert.equal(result.total,1);
});

test('normalizes favorite folders and favorite resources', () => {
  const folders = Data.normalizeFavoriteFolders({ code:0, data:{ list:[null,{}, {id:'invalid'}, {media_id:11,title:'摄影',media_count:24,cover:'//i0.hdslb.com/f.jpg'}] } });
  assert.deepEqual(folders.map(folder => folder.id), ['11']);
  assert.equal(folders[0].count, 24);
  const items = Data.normalizeFavoriteResources({ code:0, data:{ medias:[{id:1,bvid:'BV1FAV',title:'收藏视频',cover:'//i0.hdslb.com/c.jpg',duration:61,upper:{mid:3,name:'作者',face:'//i0.hdslb.com/a.jpg'},cnt_info:{play:5000}}] } });
  assert.equal(items[0].href, 'https://www.bilibili.com/video/BV1FAV');
  assert.equal(items[0].duration, '1:01');
});

test('normalizes the native default search word and trending list', () => {
  assert.equal(Data.normalizeSearchDefaultWord({ code:0, data:{ show_name:'默认<b>推荐</b>词' } }), '默认推荐词');
  const out = Data.normalizeSearchTrending({ code:0, data:{ trending:{
    title:'bilibili热搜',
    top_list:[{ keyword:'置顶词', show_name:'置顶展示' }],
    list:[
      { keyword:'热词', show_name:'热词展示', icon:'http://i0.hdslb.com/a.png' },
      { keyword:'置顶词', show_name:'重复项' },
    ],
  } } });
  assert.equal(out.title, 'bilibili热搜');
  assert.deepEqual(out.items.map(item => item.keyword), ['置顶词','热词']);
  assert.equal(out.items[0].pinned, true);
  assert.equal(out.items[0].position, 1);
  assert.equal(out.items[1].label, '热词展示');
  assert.equal(out.items[1].icon.startsWith('https://'), true);
  assert.deepEqual(Data.normalizeSearchTrending(null), { title:'', items:[] });
});
