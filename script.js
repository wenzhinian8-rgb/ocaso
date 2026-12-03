// ocaso · 链接解析 Worker（Cloudflare Workers）
// 用法：部署后，在 ocaso 聊天「我」→「链接解析」里填 https://你的名字.workers.dev/?url={url}
// 说明：服务器端用手机浏览器的身份去读链接页面，抽取标题、正文、作者、数据，以及页面里自带的评论（如果有）。
// 各平台经常改版或要求登录，读不到时会返回 ok:false 或只返回一部分，属于正常现象。
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const H = { 'content-type': 'application/json;charset=utf-8', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: H });
    const target = new URL(req.url).searchParams.get('url');
    if (!target) return new Response(JSON.stringify({ ok: false, error: '缺少 url 参数' }), { headers: H });
    try { return new Response(JSON.stringify(await parse(target)), { headers: H }); }
    catch (e) { return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e) }), { headers: H }); }
  }
};
async function get(url, extra) {
  const r = await fetch(url, { redirect: 'follow', headers: Object.assign({ 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9', accept: 'text/html,application/json,*/*' }, extra || {}) });
  return { url: r.url, text: await r.text(), status: r.status };
}
function dec(s) { return (s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").trim(); }
function meta(html, name) {
  const a = new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*content=["\']([^"\']*)["\']', 'i').exec(html);
  if (a) return dec(a[1]);
  const b = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + name + '["\']', 'i').exec(html);
  return b ? dec(b[1]) : '';
}
function tag(html, t) { const m = new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>', 'i').exec(html); return m ? dec(m[1].replace(/<[^>]+>/g, '')) : ''; }
function jsonAfter(html, key) {
  const i = html.indexOf(key); if (i < 0) return null;
  const s = html.indexOf('{', i); if (s < 0) return null;
  let d = 0, inStr = false, esc = false, j = s;
  for (; j < html.length; j++) {
    const c = html[j];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  try { return JSON.parse(html.slice(s, j + 1).replace(/:\s*undefined/g, ':null')); } catch (e) { return null; }
}
function pick(o, path) { return path.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
async function parse(target) {
  const first = await get(target), html = first.text, final = first.url;
  const out = { ok: true, url: final, platform: 'web', title: meta(html, 'og:title') || tag(html, 'title'), desc: meta(html, 'og:description') || meta(html, 'description'), cover: meta(html, 'og:image'), author: '', stats: {}, comments: [], note: '' };
  if (/douyin\.com|iesdouyin\.com/.test(final)) {
    out.platform = 'douyin';
    const id = (final.match(/(?:video|note)\/(\d+)/) || [])[1];
    if (id) {
      try {
        const api = await get('https://www.iesdouyin.com/web/api/v2/aweme/iteminfo/?item_ids=' + id);
        const it = (JSON.parse(api.text).item_list || [])[0];
        if (it) {
          out.title = it.desc || out.title; out.desc = it.desc || out.desc; out.author = pick(it, 'author.nickname') || '';
          out.cover = pick(it, 'video.cover.url_list.0') || out.cover;
          const st = it.statistics || {}; out.stats = { 点赞: st.digg_count, 评论: st.comment_count, 收藏: st.collect_count, 转发: st.share_count };
        }
      } catch (e) {}
    }
    const rd = jsonAfter(html, '_ROUTER_DATA');
    if (rd && !out.author) {
      const ld = rd.loaderData || {};
      for (const k of Object.keys(ld)) {
        const it = pick(ld[k], 'videoInfoRes.item_list.0');
        if (it) { out.title = it.desc || out.title; out.desc = it.desc || out.desc; out.author = pick(it, 'author.nickname') || out.author; const st = it.statistics || {}; out.stats = { 点赞: st.digg_count, 评论: st.comment_count, 收藏: st.collect_count, 转发: st.share_count }; break; }
      }
    }
    out.note = '抖音的评论区需要登录签名，暂时读不到，可以在 App 里复制评论粘贴给 ta。';
  } else if (/xiaohongshu\.com|xhslink\.com/.test(final)) {
    out.platform = 'xhs';
    const st = jsonAfter(html, '__INITIAL_STATE__');
    const map = st && pick(st, 'note.noteDetailMap');
    const first2 = map && map[Object.keys(map)[0]];
    const n = first2 && first2.note;
    if (n) {
      out.title = n.title || out.title; out.desc = n.desc || out.desc; out.author = pick(n, 'user.nickname') || '';
      out.cover = pick(n, 'imageList.0.urlDefault') || out.cover;
      const it = n.interactInfo || {}; out.stats = { 点赞: it.likedCount, 收藏: it.collectedCount, 评论: it.commentCount };
      if (n.tagList && n.tagList.length) out.desc += '\n' + n.tagList.map(t => '#' + t.name).join(' ');
      const cs = (first2.comments && first2.comments.list) || (st.note && st.note.comments) || [];
      out.comments = (Array.isArray(cs) ? cs : []).slice(0, 30).map(c => ({ user: pick(c, 'userInfo.nickname') || c.nickname || '', text: c.content || '', likes: c.likeCount || 0 }));
    }
    out.note = out.comments.length ? '' : '小红书的评论区需要登录签名，暂时读不到，可以在 App 里复制评论粘贴给 ta。';
  } else if (/pinduoduo\.com|yangkeduo\.com|pdd\.cn/.test(final)) {
    out.platform = 'pdd';
    const rd = jsonAfter(html, 'window.rawData');
    const g = rd && (pick(rd, 'store.initDataObj.goods') || pick(rd, 'initDataObj.goods'));
    if (g) {
      out.title = g.goodsName || out.title; out.desc = [g.goodsDesc, g.minOnSaleGroupPrice ? '拼团价 ¥' + (g.minOnSaleGroupPrice / 100) : '', g.sideSalesTip || ''].filter(Boolean).join('　');
      out.cover = g.hdThumbUrl || g.thumbUrl || out.cover; out.author = pick(rd, 'store.initDataObj.mall.mallName') || '';
    }
    out.note = '拼多多的评价需要登录，暂时读不到，可以复制评价粘贴给 ta。';
  }
  if (!out.title && !out.desc) { out.ok = false; out.error = '页面里没有读到内容（可能要登录或被拦截）'; }
  return out;
}
