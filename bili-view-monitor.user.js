// ==UserScript==
// @name         B站视频流量异常检测
// @namespace    https://github.com/bili-view-monitor
// @version      3.1.0
// @description  检测B站视频播放量与互动指标是否匹配，识别刷量/限流等流量异常情况
// @author       VideoViewMonitor
// @include      https://www.bilibili.com/video*
// @include      http://www.bilibili.com/video*
// @include      https://bilibili.com/video*
// @include      https://m.bilibili.com/video*
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      api.bilibili.com
// ==/UserScript==

(function () {
  'use strict';

  var LOG = '[B站流量检测]';

  // ==================== 样式 ====================
  GM_addStyle(
    '#bvm-panel{position:fixed;bottom:20px;right:20px;width:380px;max-height:80vh;overflow-y:auto;background:#fff;border-radius:12px;box-shadow:0 4px 24px rgba(0,0,0,.15);z-index:99999;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;font-size:14px;color:#333;transition:opacity .3s,transform .3s}' +
    '#bvm-panel.bvm-hidden{opacity:0;transform:translateY(20px);pointer-events:none}' +
    '#bvm-panel *{box-sizing:border-box;margin:0;padding:0}' +
    '.bvm-header{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:linear-gradient(135deg,#00a1d6,#0288d1);color:#fff;border-radius:12px 12px 0 0;cursor:move;user-select:none}' +
    '.bvm-header-title{font-size:15px;font-weight:600}' +
    '.bvm-header-btns{display:flex;gap:8px}' +
    '.bvm-header-btns button{background:rgba(255,255,255,.2);border:none;color:#fff;width:24px;height:24px;border-radius:4px;cursor:pointer;font-size:14px;line-height:24px;text-align:center}' +
    '.bvm-header-btns button:hover{background:rgba(255,255,255,.35)}' +
    '.bvm-body{padding:16px}' +
    '.bvm-video-info{margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #eee}' +
    '.bvm-video-title{font-size:14px;font-weight:600;color:#222;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.bvm-video-owner{font-size:12px;color:#999;margin-top:4px}' +
    '.bvm-score-section{text-align:center;padding:16px 0}' +
    '.bvm-score-circle{display:inline-flex;align-items:center;justify-content:center;width:90px;height:90px;border-radius:50%;font-size:32px;font-weight:700;color:#fff;margin-bottom:8px}' +
    '.bvm-score-label{font-size:14px;font-weight:600;margin-bottom:4px}' +
    '.bvm-score-desc{font-size:12px;color:#666}' +
    '.bvm-metrics{margin-top:12px}' +
    '.bvm-metric-row{display:flex;align-items:center;padding:8px 0;border-bottom:1px solid #f5f5f5}' +
    '.bvm-metric-row:last-child{border-bottom:none}' +
    '.bvm-metric-name{width:60px;font-size:13px;color:#666;flex-shrink:0}' +
    '.bvm-metric-bar-wrap{flex:1;height:8px;background:#eee;border-radius:4px;margin:0 10px;overflow:hidden}' +
    '.bvm-metric-bar{height:100%;border-radius:4px;transition:width .5s ease}' +
    '.bvm-metric-value{width:70px;text-align:right;font-size:13px;font-weight:600;flex-shrink:0}' +
    '.bvm-metric-detail{display:flex;justify-content:space-between;font-size:11px;color:#999;margin-top:2px;padding-left:60px}' +
    '.bvm-metric-detail span:last-child{text-align:right}' +
    '.bvm-raw-data{margin-top:12px;padding:10px;background:#f8f8f8;border-radius:8px;font-size:12px;color:#666;line-height:1.8}' +
    '.bvm-raw-data span{font-weight:600;color:#333}' +
    '.bvm-footer{text-align:center;padding:8px 16px 12px;font-size:11px;color:#bbb}' +
    '.bvm-loading{text-align:center;padding:40px 0;color:#999}' +
    '.bvm-loading::after{content:"";display:block;width:30px;height:30px;margin:12px auto 0;border:3px solid #eee;border-top-color:#00a1d6;border-radius:50%;animation:bvm-spin .8s linear infinite}' +
    '@keyframes bvm-spin{to{transform:rotate(360deg)}}' +
    '.bvm-error{text-align:center;padding:20px;color:#f56c6c}' +
    '#bvm-toggle{position:fixed;bottom:20px;right:20px;width:44px;height:44px;border-radius:50%;background:linear-gradient(135deg,#00a1d6,#0288d1);color:#fff;border:none;cursor:pointer;z-index:99998;font-size:20px;box-shadow:0 2px 12px rgba(0,161,214,.4);display:flex;align-items:center;justify-content:center;transition:transform .2s}' +
    '#bvm-toggle:hover{transform:scale(1.1)}' +
    '#bvm-toggle.bvm-hidden{transform:scale(0);pointer-events:none}'
  );

  // ==================== 指标配置 ====================
  // 权重: 弹幕=点赞 > 评论 > 投币=收藏
  // highSuspicious: true 表示该指标偏高可疑（弹幕/评论），false 表示偏高是好事（点赞/投币/收藏）
  var METRICS = [
    { key: 'danmaku',  name: '弹幕率', weight: 0.30, normalLow: 0.003, normalHigh: 0.02, goodHigh: 0.04, highSuspicious: true },
    { key: 'like',     name: '点赞率', weight: 0.30, normalLow: 0.01,  normalHigh: 0.03, goodHigh: 0.05, highSuspicious: false },
    { key: 'reply',    name: '评论率', weight: 0.20, normalLow: 0.001, normalHigh: 0.008, goodHigh: 0.02, highSuspicious: true },
    { key: 'coin',     name: '投币率', weight: 0.10, normalLow: 0.005, normalHigh: 0.02, goodHigh: 0.05, highSuspicious: false },
    { key: 'favorite', name: '收藏率', weight: 0.10, normalLow: 0.005,  normalHigh: 0.03, goodHigh: 0.05, highSuspicious: false },
  ];

  var LEVELS = [
    { min: 80, label: '流量可信', desc: '各项指标在正常范围内', color: '#67c23a' },
    { min: 60, label: '轻微异常', desc: '部分指标偏离正常范围，需关注', color: '#e6a23c' },
    { min: 40, label: '明显异常', desc: '多项指标异常，流量存疑', color: '#f56c6c' },
    { min: 0,  label: '严重异常', desc: '指标严重不匹配，大概率刷量或限流', color: '#c0392b' },
  ];

  var panelEl = null, toggleEl = null, currentBvid = null;
  var isDragging = false, dragOX = 0, dragOY = 0, initialized = false;

  // ==================== 工具 ====================
  function extractBvid(url) {
    var m = url.match(/BV[a-zA-Z0-9]{10}/);
    return m ? m[0] : null;
  }

  function fmtNum(n) {
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return String(n);
  }

  function parseNum(text) {
    if (!text) return 0;
    text = text.trim();
    if (text.indexOf('万') !== -1) return Math.round(parseFloat(text) * 10000);
    if (text.indexOf('亿') !== -1) return Math.round(parseFloat(text) * 100000000);
    return parseInt(text.replace(/[^0-9]/g, ''), 10) || 0;
  }

  function getLevel(score) {
    for (var i = 0; i < LEVELS.length; i++) { if (score >= LEVELS[i].min) return LEVELS[i]; }
    return LEVELS[LEVELS.length - 1];
  }

  function barColor(score) {
    if (score >= 70) return '#67c23a';
    if (score >= 50) return '#e6a23c';
    if (score >= 30) return '#f56c6c';
    return '#c0392b';
  }

  // ==================== 评分 ====================
  function calcScore(rate, m) {
    if (rate === 0) return 5;
    if (rate < m.normalLow) return Math.max(5, Math.round((rate / m.normalLow) * 40));
    if (rate <= m.normalHigh) return Math.round(70 + ((rate - m.normalLow) / (m.normalHigh - m.normalLow)) * 30);
    if (rate <= m.goodHigh) return Math.round(80 + ((rate - m.normalHigh) / (m.goodHigh - m.normalHigh)) * 15);
    // 超过 goodHigh
    if (!m.highSuspicious) {
      // 点赞/投币/收藏: 高是好事，给高分
      return 95;
    }
    // 弹幕/评论: 偏高可疑，适度扣分
    var ov = rate / m.goodHigh;
    return ov <= 2 ? 75 : ov <= 4 ? 60 : 45;
  }

  function analyze(data) {
    var v = data.view;
    if (!v) return { score: 0, level: getLevel(0), metrics: [], data: data, views: 0, hint: null };
    var results = METRICS.map(function (m) {
      var raw = data[m.key] || 0;
      var rate = raw / v;
      return { key: m.key, name: m.name, weight: m.weight, normalLow: m.normalLow, normalHigh: m.normalHigh, raw: raw, rate: rate, ratePercent: (rate * 100).toFixed(3), score: calcScore(rate, m) };
    });
    var total = Math.round(results.reduce(function (s, m) { return s + m.score * m.weight; }, 0));

    // 检测疑似平台管控: 互动指标正常但弹幕/评论明显偏低
    var hint = null;
    var scoreMap = {};
    results.forEach(function (m) { scoreMap[m.key] = m.score; });
    var interactiveAvg = (scoreMap.like + scoreMap.coin + scoreMap.favorite) / 3;
    var danmakuScore = scoreMap.danmaku;
    var replyScore = scoreMap.reply;
    if (interactiveAvg >= 60 && (danmakuScore < 40 || replyScore < 40)) {
      hint = { type: 'censorship', text: '疑似平台管控：互动指标正常，但弹幕/评论偏低，可能存在删评或限流弹幕的情况' };
    }

    // 检测疑似平台限流: 半数以上指标大幅超过正常值（normalHigh 的 1.5 倍）
    if (!hint) {
      var exceedCount = 0;
      results.forEach(function (m) {
        if (m.rate > m.normalHigh * 1.5) exceedCount++;
      });
      if (exceedCount >= Math.ceil(results.length / 2)) {
        hint = { type: 'throttle', text: '疑似平台限流：多数互动指标大幅超过正常值，播放量可能被平台压制' };
      }
    }

    return { score: total, level: getLevel(total), metrics: results, data: data, views: v, hint: hint };
  }

  // ==================== 数据获取 ====================

  // 尝试从 __INITIAL_STATE__ 获取
  function tryPageState() {
    try {
      var s = window.__INITIAL_STATE__;
      if (!s) return null;
      // 搜索包含 stat.view 的对象
      if (s.videoData && s.videoData.stat && s.videoData.stat.view > 0) {
        console.log(LOG, '从 __INITIAL_STATE__.videoData 获取成功, stat:', JSON.stringify(s.videoData.stat));
        return { info: s.videoData, stat: s.videoData.stat };
      }
      // 深度搜索
      var keys = Object.keys(s);
      for (var i = 0; i < keys.length; i++) {
        var obj = s[keys[i]];
        if (obj && obj.stat && obj.stat.view > 0) {
          console.log(LOG, '从 __INITIAL_STATE__.' + keys[i] + ' 获取成功, stat:', JSON.stringify(obj.stat));
          return { info: obj, stat: obj.stat };
        }
      }
    } catch (e) { console.log(LOG, '__INITIAL_STATE__ 异常:', e); }
    return null;
  }

  // 从页面 DOM 读取数据（带重试）
  function readFromDOM() {
    var stat = { view: 0, danmaku: 0, like: 0, coin: 0, favorite: 0, reply: 0 };

    // 1. 播放量: 优先用 class 选择器，回退到关键词匹配
    var viewEl = document.querySelector('.view-text');
    if (viewEl) {
      var vn = parseNum(viewEl.textContent);
      console.log(LOG, 'DOM .view-text 找到, text="' + viewEl.textContent.trim() + '", parsed=' + vn);
      if (vn > 0) stat.view = vn;
    } else {
      console.log(LOG, 'DOM .view-text 未找到');
    }
    if (!stat.view) {
      var viewEl2 = document.querySelector('.total-view');
      if (viewEl2) {
        var vn2 = parseNum(viewEl2.textContent);
        console.log(LOG, 'DOM .total-view 找到, text="' + viewEl2.textContent.trim() + '", parsed=' + vn2);
        if (vn2 > 0) stat.view = vn2;
      }
    }
    if (!stat.view) {
      var all = document.querySelectorAll('span, div, em, a, strong');
      for (var i = 0; i < all.length; i++) {
        var t = all[i].textContent.trim();
        if (t.length > 20) continue;
        if (t.indexOf('播放') !== -1) {
          var n = parseNum(t);
          if (n > 0) { stat.view = n; console.log(LOG, 'DOM播放(关键词):', n); break; }
        }
      }
    }

    // 2. 弹幕数: 优先用 class 选择器，回退到关键词匹配
    var dmEl = document.querySelector('.dm-text');
    if (dmEl) {
      var dn = parseNum(dmEl.textContent);
      console.log(LOG, 'DOM .dm-text 找到, text="' + dmEl.textContent.trim() + '", parsed=' + dn);
      if (dn > 0) stat.danmaku = dn;
    } else {
      console.log(LOG, 'DOM .dm-text 未找到');
    }
    if (!stat.danmaku) {
      var all2 = document.querySelectorAll('span, div, em, a, strong');
      for (var i2 = 0; i2 < all2.length; i2++) {
        var t2 = all2[i2].textContent.trim();
        if (t2.length > 20) continue;
        if (t2.indexOf('弹幕') !== -1) {
          var dn2 = parseNum(t2);
          if (dn2 > 0) { stat.danmaku = dn2; console.log(LOG, 'DOM弹幕(关键词):', dn2); break; }
        }
      }
    }

    // 3. 点赞/投币/收藏: 优先用精确 class 选择器，回退到模糊匹配
    var likeEl = document.querySelector('[class*="video-like-info"]');
    if (likeEl) {
      var ln = parseNum(likeEl.textContent);
      console.log(LOG, 'DOM .video-like-info 找到, text="' + likeEl.textContent.trim() + '", parsed=' + ln);
      if (ln > 0) stat.like = ln;
    }
    var coinEl = document.querySelector('[class*="video-coin-info"]');
    if (coinEl) {
      var cn = parseNum(coinEl.textContent);
      console.log(LOG, 'DOM .video-coin-info 找到, text="' + coinEl.textContent.trim() + '", parsed=' + cn);
      if (cn > 0) stat.coin = cn;
    }
    var favEl = document.querySelector('[class*="video-fav-info"]');
    if (favEl) {
      var fn = parseNum(favEl.textContent);
      console.log(LOG, 'DOM .video-fav-info 找到, text="' + favEl.textContent.trim() + '", parsed=' + fn);
      if (fn > 0) stat.favorite = fn;
    }

    // 回退: 遍历工具栏按钮
    if (!stat.like || !stat.coin || !stat.favorite) {
      var btns = document.querySelectorAll('[class*="like"], [class*="coin"], [class*="collect"], [class*="fav"]');
      for (var j = 0; j < btns.length; j++) {
        var btn = btns[j];
        var cls = btn.className || '';
        var numEl = btn.querySelector('.text, .info-text, .num, [class*="text"]');
        var num = numEl ? parseNum(numEl.textContent) : parseNum(btn.textContent);
        if (num <= 0 || num > 10000000) continue;

        if (!stat.like && cls.indexOf('like') !== -1) { stat.like = num; console.log(LOG, 'DOM点赞(回退):', num); }
        if (!stat.coin && cls.indexOf('coin') !== -1) { stat.coin = num; console.log(LOG, 'DOM投币(回退):', num); }
        if (!stat.favorite && (cls.indexOf('collect') !== -1 || cls.indexOf('fav') !== -1)) { stat.favorite = num; console.log(LOG, 'DOM收藏(回退):', num); }
      }
    }

    // 4. 评论数: 穿透 Shadow DOM
    function getReplyCount() {
      // 路径: #commentapp > bili-comments (shadow) > #header > bili-comments-header-renderer (shadow) > #navbar > #title > #count
      var commentApp = document.querySelector('#commentapp');
      if (!commentApp) return null;
      var biliComments = commentApp.querySelector('bili-comments');
      if (!biliComments || !biliComments.shadowRoot) return null;
      var header = biliComments.shadowRoot.querySelector('#header');
      if (!header) return null;
      var headerRenderer = header.querySelector('bili-comments-header-renderer');
      if (!headerRenderer || !headerRenderer.shadowRoot) return null;
      var countEl = headerRenderer.shadowRoot.querySelector('#count');
      if (countEl && countEl.textContent.match(/\d/)) return countEl;
      return null;
    }

    var replyEl = getReplyCount();
    var replyFound = false;
    if (replyEl) {
      var n3 = parseInt(replyEl.textContent.replace(/[^0-9]/g, ''), 10) || 0;
      if (n3 > 0) {
        stat.reply = n3;
        console.log(LOG, 'DOM评论(Shadow DOM):', n3);
        replyFound = true;
      }
    }

    if (!replyFound) console.log(LOG, 'DOM评论: 未找到');

    return stat;
  }

  // 带重试的DOM读取
  function readDOMWithRetry() {
    return new Promise(function (resolve) {
      var tries = 0;
      function tryOnce() {
        tries++;
        var stat = readFromDOM();
        console.log(LOG, 'DOM尝试#' + tries + ':', JSON.stringify(stat));
        // 播放量读到就停止，或者达到最大重试次数
        if (stat.view > 0 || tries >= 10) {
          // 评论区加载较晚，延迟后再补一次
          if (!stat.reply && tries < 10) {
            setTimeout(function () {
              var extra = readFromDOM();
              if (extra.reply > 0) stat.reply = extra.reply;
              resolve(stat);
            }, 2000);
          } else {
            resolve(stat);
          }
          return;
        }
        setTimeout(tryOnce, 1000);
      }
      setTimeout(tryOnce, 1500);
    });
  }

  // 页面内 fetch (注入到页面上下文)
  function fetchViaPage(bvid) {
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.textContent = '(' + function (bv) {
        fetch('https://api.bilibili.com/x/web-interface/archive/stat?bvid=' + bv, { credentials: 'include' })
          .then(function (r) { return r.json(); })
          .then(function (d) { window.__bvm_r = d; window.dispatchEvent(new Event('bvm-ok')); })
          .catch(function (e) { window.__bvm_e = e.message; window.dispatchEvent(new Event('bvm-err')); });
      }.toString() + ')(' + JSON.stringify(bvid) + ');';
      document.head.appendChild(sc);
      document.head.removeChild(sc);
      var timer = setTimeout(function () { reject(new Error('超时')); }, 8000);
      window.addEventListener('bvm-ok', function () { clearTimeout(timer); var r = window.__bvm_r; r && r.code === 0 ? resolve(r.data) : reject(new Error(r ? r.message : '未知')); }, { once: true });
      window.addEventListener('bvm-err', function () { clearTimeout(timer); reject(new Error(window.__bvm_e || '失败')); }, { once: true });
    });
  }

  // GM_xmlhttpRequest
  function fetchViaGM(bvid) {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: 'GET',
        url: 'https://api.bilibili.com/x/web-interface/archive/stat?bvid=' + bvid,
        headers: { 'Referer': 'https://www.bilibili.com/video/' + bvid, 'Accept': 'application/json' },
        onload: function (r) { try { var j = JSON.parse(r.responseText); j.code === 0 ? resolve(j.data) : reject(new Error(j.message)); } catch (e) { reject(new Error('解析失败')); } },
        onerror: function () { reject(new Error('请求失败')); },
      });
    });
  }

  // 用 DOM 补充所有缺失字段
  function supplementFromDOM(stat, source) {
    var dom = readFromDOM();
    var fields = ['view', 'danmaku', 'like', 'coin', 'favorite', 'reply'];
    var filled = [];
    for (var i = 0; i < fields.length; i++) {
      var k = fields[i];
      if ((!stat[k] || stat[k] === 0) && dom[k] > 0) {
        stat[k] = dom[k];
        filled.push(k + '=' + dom[k]);
      }
    }
    if (filled.length) console.log(LOG, source + ' DOM补充:', filled.join(', '));
    else console.log(LOG, source + ' DOM无需补充, stat:', JSON.stringify(stat));
  }

  // ==================== 主获取逻辑 ====================
  function fetchAll(bvid) {
    // 1) __INITIAL_STATE__
    var ps = tryPageState();
    if (ps) {
      console.log(LOG, '使用 __INITIAL_STATE__ 数据');
      supplementFromDOM(ps.stat, '__INITIAL_STATE__');
      return Promise.resolve(ps);
    }

    // 2) API (页面fetch → GM)
    console.log(LOG, '__INITIAL_STATE__ 不可用，尝试API');
    return fetchViaPage(bvid).catch(function () {
      console.log(LOG, '页面fetch失败，尝试GM');
      return fetchViaGM(bvid);
    }).then(function (stat) {
      console.log(LOG, 'API获取成功:', JSON.stringify(stat));
      supplementFromDOM(stat, 'API');
      return { info: null, stat: stat };
    }).catch(function () {
      // 3) 纯DOM读取（带重试）
      console.log(LOG, 'API全部失败，使用DOM读取');
      return readDOMWithRetry().then(function (domStat) {
        return { info: null, stat: domStat };
      });
    });
  }

  // ==================== UI ====================
  function createPanel() {
    toggleEl = document.createElement('button');
    toggleEl.id = 'bvm-toggle';
    toggleEl.innerHTML = '&#9888;';
    toggleEl.title = 'B站流量检测';
    toggleEl.onclick = function () { panelEl.classList.remove('bvm-hidden'); toggleEl.classList.add('bvm-hidden'); };
    document.body.appendChild(toggleEl);

    panelEl = document.createElement('div');
    panelEl.id = 'bvm-panel';
    panelEl.innerHTML =
      '<div class="bvm-header" id="bvm-drag"><span class="bvm-header-title">B站流量异常检测</span>' +
      '<div class="bvm-header-btns"><button id="bvm-collapse" title="折叠">&#8722;</button><button id="bvm-close" title="关闭">&times;</button></div></div>' +
      '<div class="bvm-body" id="bvm-body"><div class="bvm-loading">正在加载...</div></div>';
    document.body.appendChild(panelEl);

    document.getElementById('bvm-close').onclick = function () { panelEl.classList.add('bvm-hidden'); toggleEl.classList.remove('bvm-hidden'); };
    var collapsed = false;
    document.getElementById('bvm-collapse').onclick = function () { collapsed = !collapsed; document.getElementById('bvm-body').style.display = collapsed ? 'none' : 'block'; };

    var handle = document.getElementById('bvm-drag');
    handle.onmousedown = function (e) { if (e.target.tagName === 'BUTTON') return; isDragging = true; var r = panelEl.getBoundingClientRect(); dragOX = e.clientX - r.left; dragOY = e.clientY - r.top; panelEl.style.transition = 'none'; e.preventDefault(); };
    document.addEventListener('mousemove', function (e) { if (!isDragging) return; panelEl.style.left = (e.clientX - dragOX) + 'px'; panelEl.style.top = (e.clientY - dragOY) + 'px'; panelEl.style.right = 'auto'; panelEl.style.bottom = 'auto'; });
    document.addEventListener('mouseup', function () { if (isDragging) { isDragging = false; panelEl.style.transition = ''; } });
  }

  function renderError(msg) { var b = document.getElementById('bvm-body'); if (b) b.innerHTML = '<div class="bvm-error">' + msg + '</div>'; }

  function render(info, stat) {
    var r = analyze(stat);
    var body = document.getElementById('bvm-body');
    if (!body) return;
    var title = info ? info.title : '视频数据';
    var owner = info ? info.owner.name : '';

    var mh = '';
    for (var i = 0; i < r.metrics.length; i++) {
      var m = r.metrics[i], c = barColor(m.score), w = Math.min(100, Math.max(3, m.score));
      var nr = (m.normalLow * 100).toFixed(1) + '%~' + (m.normalHigh * 100).toFixed(1) + '%';
      mh += '<div class="bvm-metric-row"><span class="bvm-metric-name">' + m.name + '</span>' +
        '<div class="bvm-metric-bar-wrap"><div class="bvm-metric-bar" style="width:' + w + '%;background:' + c + '"></div></div>' +
        '<span class="bvm-metric-value" style="color:' + c + '">' + m.score + '分</span></div>' +
        '<div class="bvm-metric-detail"><span>' + fmtNum(m.raw) + ' / ' + fmtNum(r.views) + ' = ' + m.ratePercent + '%</span><span>正常: ' + nr + '</span></div>';
    }

    var lv = r.level;
    var hintHtml = '';
    if (r.hint) {
      hintHtml = '<div style="margin-top:12px;padding:10px 12px;border-radius:8px;font-size:13px;line-height:1.5;background:#fdf6ec;color:#e6a23c;border:1px solid #f5dab1">' + r.hint.text + '</div>';
    }
    body.innerHTML =
      (title !== '视频数据' ? '<div class="bvm-video-info"><div class="bvm-video-title">' + title + '</div>' + (owner ? '<div class="bvm-video-owner">UP主: ' + owner + '</div>' : '') + '</div>' : '') +
      '<div class="bvm-score-section"><div class="bvm-score-circle" style="background:' + lv.color + '">' + r.score + '</div>' +
      '<div class="bvm-score-label" style="color:' + lv.color + '">' + lv.label + '</div><div class="bvm-score-desc">' + lv.desc + '</div></div>' +
      hintHtml +
      '<div class="bvm-metrics">' + mh + '</div>' +
      '<div class="bvm-raw-data">播放: <span>' + fmtNum(stat.view) + '</span> | 点赞: <span>' + fmtNum(stat.like) + '</span> | 投币: <span>' + fmtNum(stat.coin) + '</span> | 收藏: <span>' + fmtNum(stat.favorite) + '</span><br>评论: <span>' + fmtNum(stat.reply) + '</span> | 弹幕: <span>' + fmtNum(stat.danmaku) + '</span></div>' +
      '<div class="bvm-footer">数据来源: B站页面 &middot; 评分仅供参考</div>';
  }

  // ==================== 主逻辑 ====================
  function run() {
    var bvid = extractBvid(location.href);
    if (!bvid || bvid === currentBvid) return;
    currentBvid = bvid;
    if (!panelEl) createPanel();
    panelEl.classList.remove('bvm-hidden');
    if (toggleEl) toggleEl.classList.add('bvm-hidden');

    document.getElementById('bvm-body').innerHTML = '<div class="bvm-loading">正在加载...</div>';

    fetchAll(bvid).then(function (res) {
      render(res.info, res.stat);
      // 延迟补充: 播放量/弹幕/评论可能晚加载
      var missing = ['view', 'danmaku', 'reply'].filter(function (k) { return !res.stat[k]; });
      if (missing.length) {
        console.log(LOG, '缺失字段:', missing.join(', '), '→ 延迟重试');
        var delayTries = 0;
        function delayedCheck() {
          delayTries++;
          var dom = readFromDOM();
          var updated = false;
          ['view', 'danmaku', 'like', 'coin', 'favorite', 'reply'].forEach(function (k) {
            if (!res.stat[k] && dom[k] > 0) { res.stat[k] = dom[k]; updated = true; }
          });
          console.log(LOG, '延迟补充#' + delayTries + ':', updated ? '有更新' : '无变化', JSON.stringify(res.stat));
          if (updated) render(res.info, res.stat);
          // 还有缺失且未超过重试次数，继续
          var stillMissing = ['view', 'danmaku', 'reply'].filter(function (k) { return !res.stat[k]; });
          if (stillMissing.length && delayTries < 8) setTimeout(delayedCheck, 1500);
        }
        setTimeout(delayedCheck, 2000);
      }
    }).catch(function (err) {
      renderError('获取数据失败: ' + err.message);
    });
  }

  function watch() {
    window.addEventListener('yt-navigate-finish', function () { currentBvid = null; setTimeout(run, 800); });
    window.addEventListener('popstate', function () { currentBvid = null; setTimeout(run, 800); });
    var last = location.href;
    setInterval(function () { if (location.href !== last) { last = location.href; currentBvid = null; run(); } }, 1000);
  }

  function init() { if (initialized) return; initialized = true; run(); watch(); }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
