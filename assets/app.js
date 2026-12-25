/* 짝꿍영어 학습 블로그 — 프런트엔드 (검색·필터·학습 기록·퀴즈·대시보드)
   외부 라이브러리 없음. 학습 기록은 localStorage 에만 저장됩니다. */
(function () {
  'use strict';

  var STORAGE_KEY = 'jjakkung_blog_learning_v1';
  var DATA = window.JJAKKUNG || { meta: {}, expressions: [], videos: [] };
  var EXPS = DATA.expressions || [];
  var VIDEOS = DATA.videos || [];
  var expById = {};
  EXPS.forEach(function (e) { expById[e.id] = e; });

  // ------------------------------------------------------------------
  // 저장소
  // ------------------------------------------------------------------
  function emptyStore() { return { app: 'jjakkung-blog', version: 1, updated_at: null, items: {} }; }
  function loadStore() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyStore();
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return emptyStore();
      if (!d.items || typeof d.items !== 'object') d.items = {};
      d.app = 'jjakkung-blog'; d.version = 1;
      return d;
    } catch (err) { return emptyStore(); }
  }
  function saveStore(store) {
    store.updated_at = new Date().toISOString();
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (err) { /* 저장 불가(시크릿 모드 등) */ }
  }
  function getItem(store, id) { return store.items[id] || null; }
  function getStatus(store, id) {
    var it = store.items[id];
    return it && (it.status === 'done' || it.status === 'bookmark') ? it.status : null;
  }
  function toggleStatus(id, status) {
    var store = loadStore();
    var it = store.items[id] || {};
    it.status = (getStatus(store, id) === status) ? null : status;
    it.updated_at = new Date().toISOString();
    store.items[id] = it;
    saveStore(store);
    return getStatus(store, id);
  }
  function recordQuiz(id, correct) {
    var store = loadStore();
    var it = store.items[id] || {};
    it.quiz = it.quiz || { solved: false, attempts: 0, last_at: null };
    it.quiz.attempts += 1;
    it.quiz.last_at = new Date().toISOString();
    var autoDone = false;
    if (correct) {
      it.quiz.solved = true;
      if (it.status !== 'done') { it.status = 'done'; autoDone = true; }
    }
    it.updated_at = new Date().toISOString();
    store.items[id] = it;
    saveStore(store);
    return autoDone;
  }

  function normText(s) {
    return String(s == null ? '' : s)
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
      .toLowerCase().replace(/\s+/g, ' ').trim()
      .replace(/[.!?,;:"]+$/g, '');
  }
  function normQuery(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function fmtNum(n) { try { return Number(n || 0).toLocaleString('ko-KR'); } catch (e) { return String(n || 0); } }
  function fmtDuration(sec) {
    sec = Number(sec || 0);
    var m = Math.floor(sec / 60), s = sec % 60;
    return m > 0 ? m + '분 ' + s + '초' : s + '초';
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // ------------------------------------------------------------------
  // 홈: 3축 필터 + 실시간 검색 + 영상 인덱스
  // ------------------------------------------------------------------
  function initHome() {
    var coreGrid = document.getElementById('coreGrid');
    var coreEmpty = document.getElementById('coreEmpty');
    var videoGrid = document.getElementById('videoGrid');
    var videoEmpty = document.getElementById('videoEmpty');
    var loadMore = document.getElementById('loadMore');
    var resultCount = document.getElementById('resultCount');
    var searchInput = document.getElementById('searchInput');
    var searchClear = document.getElementById('searchClear');
    var resetBtn = document.getElementById('resetFilters');
    if (!coreGrid || !videoGrid) return;

    var coreCards = Array.prototype.slice.call(coreGrid.querySelectorAll('.exp-card'));
    var state = { q: '', format: '', basic_verb: '', situation: '', shown: 24 };
    var PAGE = 24;

    // 영상 검색용 문자열 캐시
    VIDEOS.forEach(function (v) { v._hay = normQuery(v.title + ' ' + (v.phrase || '')); });

    var VIDEO_LIMIT = 2000;

    function coreMatches(card) {
      if (state.format && card.dataset.format !== state.format) return false;
      if (state.basic_verb && card.dataset.basicVerb !== state.basic_verb) return false;
      if (state.situation && card.dataset.situation !== state.situation) return false;
      if (state.q) {
        var hay = card.dataset.search || '';
        var toks = state.q.split(' ');
        for (var i = 0; i < toks.length; i++) { if (toks[i] && hay.indexOf(toks[i]) === -1) return false; }
      }
      return true;
    }
    function videoMatches(v) {
      if (state.format && v.format !== state.format) return false;
      if (state.basic_verb && v.basic_verb !== state.basic_verb) return false;
      if (state.situation && v.situation !== state.situation) return false;
      if (state.q) {
        var toks = state.q.split(' ');
        for (var i = 0; i < toks.length; i++) { if (toks[i] && v._hay.indexOf(toks[i]) === -1) return false; }
      }
      return true;
    }

    function videoCard(v) {
      var card = el('article', 'video-card');
      var a = el('a', 'video-link');
      a.href = 'https://youtu.be/' + v.id;
      a.target = '_blank'; a.rel = 'noopener';
      a.setAttribute('aria-label', v.title + ' (YouTube에서 보기)');

      var thumb = el('div', 'video-thumb' + (v.is_short ? '' : ' long'));
      var img = document.createElement('img');
      img.loading = 'lazy'; img.alt = ''; img.width = v.is_short ? 78 : 124; img.height = v.is_short ? 139 : 70;
      img.src = 'https://i.ytimg.com/vi/' + v.id + (v.is_short ? '/oar2.jpg' : '/hqdefault.jpg');
      img.addEventListener('error', function () {
        if (img.dataset.fallback) return;
        img.dataset.fallback = '1';
        img.src = 'https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg';
      });
      thumb.appendChild(img);
      thumb.appendChild(el('span', 'thumb-tag', v.is_short ? 'Shorts' : '롱폼'));

      var body = el('div', 'video-body');
      var top = el('div', 'card-top');
      top.appendChild(el('span', 'badge badge-fmt', v.format));
      if (v.basic_verb && v.basic_verb !== '기타') top.appendChild(el('span', 'badge badge-verb', '동사 ' + v.basic_verb));
      top.appendChild(el('span', 'badge badge-sit', v.situation));
      body.appendChild(top);
      body.appendChild(el('h3', 'video-title', v.title));
      if (v.phrase) body.appendChild(el('p', 'video-phrase', v.phrase));
      body.appendChild(el('p', 'video-meta', (v.published_date || '') + ' · 조회 ' + fmtNum(v.views) + ' · ' + fmtDuration(v.duration_s)));

      a.appendChild(thumb); a.appendChild(body);
      card.appendChild(a);
      return card;
    }

    function apply() {
      // 1) 심화 학습 카드
      var coreShown = 0;
      coreCards.forEach(function (card) {
        var ok = coreMatches(card);
        card.hidden = !ok;
        if (ok) coreShown++;
      });
      coreEmpty.hidden = coreShown !== 0;

      // 2) 영상 인덱스
      var matched = [];
      for (var i = 0; i < VIDEOS.length && matched.length < VIDEO_LIMIT; i++) {
        if (videoMatches(VIDEOS[i])) matched.push(VIDEOS[i]);
      }
      var slice = matched.slice(0, state.shown);
      videoGrid.textContent = '';
      var frag = document.createDocumentFragment();
      slice.forEach(function (v) { frag.appendChild(videoCard(v)); });
      videoGrid.appendChild(frag);
      videoEmpty.hidden = matched.length !== 0;
      if (loadMore) {
        loadMore.hidden = matched.length <= state.shown;
        loadMore.textContent = '더 보기 (' + slice.length + ' / ' + matched.length + ')';
      }

      // 3) 결과 요약
      var filtered = !!(state.q || state.format || state.basic_verb || state.situation);
      if (resultCount) {
        resultCount.textContent = filtered
          ? '학습 ' + coreShown + '편 · 영상 ' + matched.length + '편'
          : '전체 학습 ' + EXPS.length + '편 + 영상 ' + VIDEOS.length + '편';
      }
    }

    // 필터 칩
    var filters = document.getElementById('filters');
    if (filters) {
      filters.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('.chip') : null;
        if (!btn) return;
        var row = btn.closest('.filter-row');
        if (!row) return;
        var axis = row.dataset.axis;
        state[axis] = btn.dataset.value || '';
        state.shown = PAGE;
        Array.prototype.forEach.call(row.querySelectorAll('.chip'), function (c) {
          var on = c === btn;
          c.classList.toggle('active', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        apply();
      });
    }

    // 검색
    function onSearch() {
      state.q = normQuery(searchInput.value);
      state.shown = PAGE;
      if (searchClear) searchClear.hidden = !searchInput.value;
      apply();
    }
    if (searchInput) {
      searchInput.addEventListener('input', onSearch);
      searchInput.addEventListener('search', onSearch);
    }
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        searchInput.value = ''; onSearch(); searchInput.focus();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.q = ''; state.format = ''; state.basic_verb = ''; state.situation = ''; state.shown = PAGE;
        if (searchInput) searchInput.value = '';
        if (searchClear) searchClear.hidden = true;
        if (filters) {
          Array.prototype.forEach.call(filters.querySelectorAll('.filter-row'), function (row) {
            Array.prototype.forEach.call(row.querySelectorAll('.chip'), function (c) {
              var on = (c.dataset.value || '') === '';
              c.classList.toggle('active', on);
              c.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
          });
        }
        apply();
      });
    }
    if (loadMore) {
      loadMore.addEventListener('click', function () { state.shown += PAGE; apply(); });
    }

    renderStateChips();
    apply();
  }

  function renderStateChips() {
    var store = loadStore();
    Array.prototype.forEach.call(document.querySelectorAll('[data-state-for]'), function (chip) {
      var id = chip.getAttribute('data-state-for');
      var st = getStatus(store, id);
      chip.textContent = st === 'done' ? '✓ 완료' : (st === 'bookmark' ? '★ 복습' : '');
      if (st) chip.dataset.state = st; else delete chip.dataset.state;
    });
  }

  // ------------------------------------------------------------------
  // 표현 상세: 상태 토글 + 10초 퀴즈
  // ------------------------------------------------------------------
  function initExpression() {
    var detail = document.getElementById('expDetail');
    if (!detail) return;
    var id = detail.dataset.id;
    var btnDone = document.getElementById('btnDone');
    var btnBookmark = document.getElementById('btnBookmark');
    var hint = document.getElementById('actionHint');

    function refreshButtons() {
      var st = getStatus(loadStore(), id);
      if (btnDone) {
        btnDone.setAttribute('aria-pressed', st === 'done' ? 'true' : 'false');
        btnDone.textContent = st === 'done' ? '✓ 학습 완료됨' : '✓ 학습 완료 체크';
      }
      if (btnBookmark) {
        btnBookmark.setAttribute('aria-pressed', st === 'bookmark' ? 'true' : 'false');
        btnBookmark.textContent = st === 'bookmark' ? '★ 복습 북마크됨' : '★ 복습 북마크';
      }
    }
    if (btnDone) {
      btnDone.addEventListener('click', function () {
        var st = toggleStatus(id, 'done');
        refreshButtons();
        if (hint) hint.textContent = st === 'done' ? '학습 완료로 체크했어요. 👍' : '학습 완료 체크를 해제했어요.';
      });
    }
    if (btnBookmark) {
      btnBookmark.addEventListener('click', function () {
        var st = toggleStatus(id, 'bookmark');
        refreshButtons();
        if (hint) hint.textContent = st === 'bookmark' ? '복습 북마크에 담았어요. 나중에 대시보드에서 모아 보세요.' : '복습 북마크를 해제했어요.';
      });
    }
    refreshButtons();

    // 퀴즈
    var forms = Array.prototype.slice.call(document.querySelectorAll('form.quiz'));
    var item = getItem(loadStore(), id);
    var alreadySolved = !!(item && item.quiz && item.quiz.solved);

    function lockForm(form) {
      form.classList.add('correct');
      Array.prototype.forEach.call(form.querySelectorAll('input, button'), function (n) { n.disabled = true; });
      var exp = form.querySelector('.quiz-exp'); if (exp) exp.hidden = false;
      var sub = form.querySelector('button[type="submit"]');
      if (sub) sub.textContent = '정답 ✓';
    }
    forms.forEach(function (form) {
      if (alreadySolved) {
        lockForm(form);
        var fb = form.querySelector('.quiz-feedback');
        if (fb) { fb.hidden = false; fb.className = 'quiz-feedback ok'; fb.textContent = '이미 정답을 맞힌 문제예요. ✓'; }
      }
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var fb = form.querySelector('.quiz-feedback');
        var exp = form.querySelector('.quiz-exp');
        var type = form.dataset.type;
        var correct = false;
        if (type === 'choice') {
          var sel = form.querySelector('input[type="radio"]:checked');
          if (!sel) { if (fb) { fb.hidden = false; fb.className = 'quiz-feedback no'; fb.textContent = '보기를 먼저 선택해 주세요.'; } return; }
          correct = Number(sel.value) === Number(form.dataset.answer);
        } else {
          var input = form.querySelector('.blank-input');
          var val = normText(input ? input.value : '');
          if (!val) { if (fb) { fb.hidden = false; fb.className = 'quiz-feedback no'; fb.textContent = '빈칸에 답을 적어 주세요.'; } return; }
          var answers = [];
          try { answers = JSON.parse(form.dataset.answer || '[]'); } catch (e) { answers = []; }
          for (var i = 0; i < answers.length; i++) {
            if (normText(answers[i]) === val) { correct = true; break; }
          }
        }
        if (correct) {
          if (fb) { fb.hidden = false; fb.className = 'quiz-feedback ok'; fb.textContent = '정답! 🎉 해설을 확인하세요.'; }
          if (exp) exp.hidden = false;
          lockForm(form);
          var autoDone = recordQuiz(id, true);
          refreshButtons();
          if (hint) hint.textContent = autoDone ? '정답! 학습 완료로 자동 체크했어요. ✓' : '정답! 퀴즈를 통과했어요. ✓';
        } else {
          recordQuiz(id, false);
          if (fb) { fb.hidden = false; fb.className = 'quiz-feedback no'; fb.textContent = '아쉬워요! 다시 한 번 생각해 보세요.'; }
        }
      });
    });
  }

  // ------------------------------------------------------------------
  // 대시보드
  // ------------------------------------------------------------------
  function initDashboard() {
    var summary = document.getElementById('dashSummary');
    var verbBox = document.getElementById('verbProgress');
    var listBox = document.getElementById('dashList');
    var dashEmpty = document.getElementById('dashEmpty');
    var filters = document.getElementById('dashFilters');
    var backupMsg = document.getElementById('backupMsg');
    if (!summary || !listBox) return;

    var dashFilter = 'all';
    var VERB_ORDER = ['go', 'get', 'take', 'hold', 'come', 'run', 'turn', 'put', 'give', '기타'];

    function statusOf(store, id) { return getStatus(store, id) || 'none'; }

    function render() {
      var store = loadStore();
      var total = EXPS.length;
      var done = 0, bookmark = 0, solved = 0;
      EXPS.forEach(function (e) {
        var st = statusOf(store, e.id);
        if (st === 'done') done++;
        if (st === 'bookmark') bookmark++;
        var it = store.items[e.id];
        if (it && it.quiz && it.quiz.solved) solved++;
      });
      var todo = total - done - bookmark;
      var pct = total ? Math.round(done / total * 100) : 0;

      // 요약
      summary.textContent = '';
      var top = el('div', 'summary-top');
      var big = el('strong');
      big.appendChild(document.createTextNode(String(pct)));
      big.appendChild(el('small', null, '%'));
      top.appendChild(big);
      top.appendChild(el('span', null, '학습 완료 ' + done + ' / ' + total + '편'));
      summary.appendChild(top);
      var track = el('div', 'progress-track');
      var fill = el('div', 'progress-fill'); fill.style.width = pct + '%';
      track.appendChild(fill);
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100'); track.setAttribute('aria-valuenow', String(pct));
      summary.appendChild(track);
      var grid = el('div', 'summary-grid');
      [['완료', done, 'done'], ['복습 북마크', bookmark, 'bookmark'], ['미학습', todo, ''], ['퀴즈 정답', solved, '']].forEach(function (t) {
        var tile = el('div', 'summary-tile ' + t[2]);
        tile.appendChild(el('strong', null, String(t[1])));
        tile.appendChild(el('span', null, t[0]));
        grid.appendChild(tile);
      });
      summary.appendChild(grid);

      // 기본동사별 진도
      verbBox.textContent = '';
      var verbs = VERB_ORDER.filter(function (v) { return EXPS.some(function (e) { return e.basic_verb === v; }); });
      EXPS.forEach(function (e) { if (verbs.indexOf(e.basic_verb) === -1) verbs.push(e.basic_verb); });
      verbs.forEach(function (v) {
        var list = EXPS.filter(function (e) { return e.basic_verb === v; });
        var vDone = list.filter(function (e) { return statusOf(store, e.id) === 'done'; }).length;
        var vBook = list.filter(function (e) { return statusOf(store, e.id) === 'bookmark'; }).length;
        var row = el('div', 'verb-row');
        var name = el('div', 'verb-name', v === '기타' ? '기타' : v);
        name.appendChild(el('small', null, list.length + '편'));
        row.appendChild(name);
        var tr = el('div', 'progress-track');
        var fl = el('div', 'progress-fill');
        fl.style.width = (list.length ? Math.round(vDone / list.length * 100) : 0) + '%';
        tr.appendChild(fl);
        row.appendChild(tr);
        row.appendChild(el('div', 'verb-count', vDone + '/' + list.length + (vBook ? ' · ★' + vBook : '')));
        verbBox.appendChild(row);
      });

      // 목록
      listBox.textContent = '';
      var shown = EXPS.filter(function (e) {
        var st = statusOf(store, e.id);
        if (dashFilter === 'done') return st === 'done';
        if (dashFilter === 'bookmark') return st === 'bookmark';
        if (dashFilter === 'todo') return st === 'none';
        return true;
      });
      if (!shown.length && dashEmpty) dashEmpty.hidden = false; else if (dashEmpty) dashEmpty.hidden = true;

      shown.forEach(function (e) {
        var st = statusOf(store, e.id);
        var it = store.items[e.id];
        var row = el('div', 'dash-item');
        row.dataset.id = e.id;

        var main = el('div', 'dash-item-main');
        var ph = el('p', 'dash-item-phrase');
        var link = el('a', null, e.phrase); link.href = './expressions/' + e.id + '.html'; link.textContent = e.phrase;
        ph.appendChild(link);
        main.appendChild(ph);
        main.appendChild(el('p', 'dash-item-korean', e.korean + ' · ' + e.format + ' · ' + e.series));
        row.appendChild(main);

        var side = el('div', 'dash-item-side');
        var tag = el('span', 'state-tag', st === 'done' ? '✓ 완료' : (st === 'bookmark' ? '★ 복습 북마크' : '미학습'));
        tag.dataset.state = st;
        side.appendChild(tag);

        var quizBadge = null;
        if (it && it.quiz && it.quiz.solved) { quizBadge = el('span', 'state-tag', '퀴즈 ✓'); quizBadge.dataset.state = 'done'; side.appendChild(quizBadge); }

        var b1 = el('button', 'mini-btn', '✓ 완료');
        b1.type = 'button'; b1.dataset.act = 'done'; b1.dataset.id = e.id;
        b1.setAttribute('aria-pressed', st === 'done' ? 'true' : 'false');
        side.appendChild(b1);

        var b2 = el('button', 'mini-btn', '★ 북마크');
        b2.type = 'button'; b2.dataset.act = 'bookmark'; b2.dataset.id = e.id;
        b2.setAttribute('aria-pressed', st === 'bookmark' ? 'true' : 'false');
        side.appendChild(b2);

        var open = el('a', 'mini-btn open', '열기 →');
        open.href = './expressions/' + e.id + '.html';
        side.appendChild(open);

        row.appendChild(side);
        listBox.appendChild(row);
      });
    }

    if (filters) {
      filters.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('button[data-filter]') : null;
        if (!btn) return;
        dashFilter = btn.dataset.filter;
        Array.prototype.forEach.call(filters.querySelectorAll('button[data-filter]'), function (b) {
          var on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        render();
      });
    }
    listBox.addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-act]') : null;
      if (!btn) return;
      toggleStatus(btn.dataset.id, btn.dataset.act);
      render();
    });

    function msg(text, isErr) {
      if (!backupMsg) return;
      backupMsg.textContent = text;
      backupMsg.className = 'backup-msg' + (isErr ? ' err' : '');
    }

    var exportBtn = document.getElementById('exportBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var store = loadStore();
        var payload = {
          app: 'jjakkung-blog', version: 1,
          exported_at: new Date().toISOString(),
          items: store.items
        };
        var d = new Date();
        var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
        var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = 'jjakkung_learning_backup_' + stamp + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        msg('내보내기 완료 — ' + Object.keys(store.items).length + '개 기록을 JSON 파일로 저장했어요.');
      });
    }

    var importFile = document.getElementById('importFile');
    if (importFile) {
      importFile.addEventListener('change', function () {
        var file = importFile.files && importFile.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var d = JSON.parse(String(reader.result));
            if (!d || typeof d !== 'object' || !d.items || typeof d.items !== 'object') throw new Error('형식 오류');
            var cleaned = {};
            Object.keys(d.items).forEach(function (id) {
              if (!expById[id]) return;
              var it = d.items[id];
              if (!it || typeof it !== 'object') return;
              var status = (it.status === 'done' || it.status === 'bookmark') ? it.status : null;
              var quiz = null;
              if (it.quiz && typeof it.quiz === 'object') {
                quiz = { solved: !!it.quiz.solved, attempts: Number(it.quiz.attempts) || 0, last_at: it.quiz.last_at || null };
              }
              cleaned[id] = { status: status, quiz: quiz, updated_at: it.updated_at || null };
            });
            var cur = loadStore();
            if (Object.keys(cur.items).length && !window.confirm('지금 기기의 학습 기록(' + Object.keys(cur.items).length + '개)을 가져온 기록(' + Object.keys(cleaned).length + '개)으로 바꿀까요?')) {
              importFile.value = '';
              return;
            }
            var store = emptyStore();
            store.items = cleaned;
            saveStore(store);
            render();
            msg('가져오기 완료 — ' + Object.keys(cleaned).length + '개 기록을 복원했어요.');
          } catch (err) {
            msg('가져오기 실패 — 이 사이트에서 내보낸 JSON 파일인지 확인해 주세요.', true);
          }
          importFile.value = '';
        };
        reader.readAsText(file);
      });
    }

    var resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        var cur = loadStore();
        if (Object.keys(cur.items).length && !window.confirm('이 기기의 학습 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
        try { window.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        render();
        msg('학습 기록을 초기화했어요.');
      });
    }

    render();
  }

  // ------------------------------------------------------------------
  // 부트
  // ------------------------------------------------------------------
  function boot() {
    initHome();
    initExpression();
    initDashboard();
    // 뒤로 가기 캐시 복원 시 상태 칩 갱신
    window.addEventListener('pageshow', function () { renderStateChips(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
