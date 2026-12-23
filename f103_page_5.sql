prompt --application/set_environment
set define off verify off feedback off
whenever sqlerror exit sql.sqlcode rollback
--------------------------------------------------------------------------------
--
-- Oracle APEX export file
--
-- You should run this script using a SQL client connected to the database as
-- the owner (parsing schema) of the application or as a database user with the
-- APEX_ADMINISTRATOR_ROLE role.
--
-- This export file has been automatically generated. Modifying this file is not
-- supported by Oracle and can lead to unexpected application and/or instance
-- behavior now or in the future.
--
-- NOTE: Calls to apex_application_install override the defaults below.
--
--------------------------------------------------------------------------------
begin
wwv_flow_imp.import_begin (
 p_version_yyyy_mm_dd=>'2026.03.30'
,p_release=>'26.1.6'
,p_default_workspace_id=>9534661253621792
,p_default_application_id=>103
,p_default_id_offset=>0
,p_default_owner=>'WKSP_MUSHAF'
);
end;
/
 
prompt APPLICATION 103 - Qouran
--
-- Application Export:
--   Application:     103
--   Name:            Qouran
--   Exported By:     MANS
--   Flashback:       0
--   Export Type:     Page Export
--   Manifest
--     PAGE: 5
--   Manifest End
--   Version:         26.1.6
--   Instance ID:     9517018339715064
--

begin
null;
end;
/
prompt --application/pages/delete_00005
begin
wwv_flow_imp_page.remove_page (p_flow_id=>wwv_flow.g_flow_id, p_page_id=>5);
end;
/
prompt --application/pages/page_00005
begin
wwv_flow_imp_page.create_page(
 p_id=>5
,p_name=>'MUSHAF_17_LINES'
,p_alias=>'MUSHAF-17-LINES'
,p_step_title=>'MUSHAF_17_LINES'
,p_autocomplete_on_off=>'OFF'
,p_javascript_code_onload=>wwv_flow_string.join(wwv_flow_t_varchar2(
'// ===== Mushaf 17 lines per screen (page 4) =====',
'if (!window.m17Started) {',
'  window.m17Started = true;',
'',
'  var LINES = 17;',
'  var body    = document.getElementById(''m17Body'');',
'  var measure = document.getElementById(''m17Measure'');',
'  var frame   = document.getElementById(''m17'');',
'  var lh = 40;              // line height in px (set by sizeFrame)',
'  var current = null;       // first token of the screen: {k: sura*1000+aya, w: word index}',
'  var nextCursor = null;    // first token of the next screen',
'  var screenStack = [];         // previous screens'' starts, for exact "back"',
'  var busy = false;',
'  var shownPage = null;     // Mushaf page of the first ayah on screen',
'',
unistr('  var AR = ''\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669'';'),
'  function ar(n) { return String(n).replace(/[0-9]/g, function (d) { return AR[d]; }); }',
'  function cmp(a, b) { return a.k !== b.k ? a.k - b.k : a.w - b.w; }',
'',
'  // ---- talk to the database ----',
'  function fetchAyahs(mode, val) {',
'    return new Promise(function (resolve, reject) {',
'      apex.server.process(''GET_AYAHS'', { x01: mode, x02: val }, {',
'        dataType: ''json'', success: resolve, error: reject',
'      });',
'    });',
'  }',
'',
'  // ---- turn ayahs into tokens: surah title, basmala, words ----',
'  function tokenize(ayahs) {',
'    var out = [];',
'    ayahs.forEach(function (a) {',
'      if (a.a === 1) {',
unistr('        out.push({ k: a.k, w: -2, type: ''sura'', html: ''\0633\064F\0648\0631\064E\0629\064F '' + a.n, a: a });'),
'        if (a.s !== 1 && a.s !== 9) {',
'          out.push({ k: a.k, w: -1, type: ''basmala'',',
unistr('                     html: ''\0628\0650\0633\06E1\0645\0650 \0671\0644\0644\064E\0651\0647\0650 \0671\0644\0631\064E\0651\062D\06E1\0645\064E\0670\0646\0650 \0671\0644\0631\064E\0651\062D\0650\064A\0645\0650'', a: a });'),
'        }',
'      }',
'      var words = a.t.trim().split(/\s+/);',
'      words.forEach(function (word, i) {',
'        var html = word;',
'        if (i === words.length - 1) {',
'          html += ''\u00A0<span class="aya-no">'' + ar(a.a) + ''</span>'';',
'        }',
'        out.push({ k: a.k, w: i, type: ''word'', html: html, a: a });',
'      });',
'    });',
'    return out;',
'  }',
'',
'  // ---- build the HTML for a list of tokens ----',
'  function render(tokens, centerLast) {',
'    var html = '''', para = [];',
'    function flush(isLast) {',
'      if (para.length) {',
'        html += ''<p class="m17-p'' + (isLast && centerLast ? '' last'' : '''') + ''">'' +',
'                para.join('' '') + ''</p>'';',
'        para = [];',
'      }',
'    }',
'    tokens.forEach(function (t, i) {',
'      if (t.type === ''word'') {',
'        para.push(t.html);',
'      } else {',
'        // a paragraph that ends before a surah title gets a centered last line',
'        if (para.length) {',
'          html += ''<p class="m17-p last">'' + para.join('' '') + ''</p>'';',
'          para = [];',
'        }',
'        html += ''<div class="m17-block m17-'' + t.type + ''">'' + t.html + ''</div>'';',
'      }',
'    });',
'    flush(true);',
'    return html;',
'  }',
'',
'  // does this list of tokens fit in the 17 lines?',
'  function fits(tokens) {',
'    measure.innerHTML = render(tokens, false);',
'    return measure.scrollHeight <= body.clientHeight + 1;',
'  }',
'',
'  // largest n so that tokens[0..n) fit in 17 lines (fromEnd: last n tokens)',
'  function fitCount(tokens, fromEnd) {',
'    var lo = 0, hi = tokens.length;',
'    while (lo < hi) {',
'      var mid = Math.ceil((lo + hi) / 2);',
'      var slice = fromEnd ? tokens.slice(tokens.length - mid) : tokens.slice(0, mid);',
'      if (fits(slice)) lo = mid; else hi = mid - 1;',
'    }',
'    return Math.max(lo, 1);',
'  }',
'',
'  // ---- show a screen ----',
'  function show(tokens, more) {',
'    var nextTok = more;',
'    var centerLast = !nextTok || nextTok.type !== ''word'';',
'    body.innerHTML = render(tokens, centerLast);',
'    current = { k: tokens[0].k, w: tokens[0].w };',
'    nextCursor = nextTok ? { k: nextTok.k, w: nextTok.w } : null;',
'',
'    var first = tokens[0].a;',
'    window.m17CurrentSura = first.s;',
unistr('    document.getElementById(''m17Sura'').textContent = ''\0633\0648\0631\0629 '' + first.n;'),
unistr('    document.getElementById(''m17Juz'').textContent = ''\0627\0644\062C\0632\0621 '' + ar(first.j);'),
'    document.getElementById(''m17Foot'').textContent = ar(first.p);',
'    shownPage = first.p;',
'    var box = document.getElementById(''m17PageNo'');',
'    box.value = first.p;',
'    if (document.activeElement === box) box.blur();',
'    try { localStorage.setItem(''m17Last'', JSON.stringify(current)); } catch (e) {}',
'    $(document).trigger(''m17shown'');',
'  }',
'',
'  // ---- forward from a cursor ----',
'  function loadForward(mode, val, startCursor) {',
'    if (busy) return Promise.resolve();',
'    busy = true;',
'    return fetchAyahs(mode, val).then(function (ayahs) {',
'      var tokens = tokenize(ayahs);',
'      if (startCursor) {',
'        tokens = tokens.filter(function (t) { return cmp(t, startCursor) >= 0; });',
'      }',
'      if (!tokens.length) return;',
'      var n = fitCount(tokens, false);',
'      show(tokens.slice(0, n), tokens[n]);',
'    }).catch(function (e) { console.error(e); })',
'      .then(function () { busy = false; });',
'  }',
'',
'  // ---- backward when we have no screenStack (after a jump) ----',
'  function loadBackward(cursor) {',
'    if (busy) return;',
'    busy = true;',
'    fetchAyahs(''before'', cursor.k + 1).then(function (ayahs) {',
'      ayahs.reverse();',
'      var tokens = tokenize(ayahs).filter(function (t) { return cmp(t, cursor) < 0; });',
'      if (!tokens.length) return;',
'      var n = fitCount(tokens, true);',
'      var screen = tokens.slice(tokens.length - n);',
'      show(screen, { k: cursor.k, w: cursor.w, type: ''word'' });',
'    }).catch(function (e) { console.error(e); })',
'      .then(function () { busy = false; });',
'  }',
'',
'  function next() {',
'    if (busy || !nextCursor) return;',
'    screenStack.push(current);',
'    loadForward(''key'', nextCursor.k, nextCursor);',
'  }',
'',
'  function prev() {',
'    if (busy || !current) return;',
'    if (screenStack.length) {',
'      var c = screenStack.pop();',
'      loadForward(''key'', c.k, c);',
'    } else if (current.k > 1001 || current.w > -2) {',
'      loadBackward(current);',
'    }',
'  }',
'',
'  function jumpToPage(p) {',
'    p = parseInt(p, 10);',
'    if (!p || p < 1 || p > 604) return;',
'    screenStack = [];',
'    loadForward(''page'', p, null);',
'  }',
'  window.mushafJump = jumpToPage;',
'',
'  // ---- size: 17 equal lines inside the frame ----',
'  function sizeFrame() {',
'    lh = body.clientHeight / LINES;',
'    frame.style.setProperty(''--lh'', lh + ''px'');',
'  }',
'',
'  // ---- controls ----',
'  $(''#m17Next'').on(''click'', next);',
'  $(''#m17Prev'').on(''click'', prev);',
'  $(''#m17PageNo'').on(''change'', function () {',
'    if (parseInt(this.value, 10) !== shownPage) jumpToPage(this.value);',
'  });',
'  $(''#P5_JUZ'').on(''change'', function () { if (this.value) jumpToPage(this.value); });',
'',
'  document.addEventListener(''keydown'', function (e) {',
'    if ([''INPUT'', ''TEXTAREA'', ''SELECT''].indexOf(e.target.tagName) > -1) return;',
'    if (e.key === ''ArrowLeft'')  { e.preventDefault(); next(); }',
'    if (e.key === ''ArrowRight'') { e.preventDefault(); prev(); }',
'  });',
'',
'  var wheelLock = false;',
'  document.addEventListener(''wheel'', function (e) {',
'    if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;',
'    e.preventDefault();',
'    if (wheelLock) return;',
'    wheelLock = true;',
'    setTimeout(function () { wheelLock = false; }, 800);',
'    if (e.deltaX < 0) next(); else prev();',
'  }, { passive: false });',
'',
'  var x0 = null;',
'  document.addEventListener(''touchstart'', function (e) { x0 = e.touches[0].clientX; }, { passive: true });',
'  document.addEventListener(''touchend'', function (e) {',
'    if (x0 === null) return;',
'    var dx = e.changedTouches[0].clientX - x0;',
'    x0 = null;',
'    if (Math.abs(dx) < 60) return;',
'    if (dx > 0) next(); else prev();',
'  });',
'',
'  // re-layout the same screen when the window size changes',
'  var resizeTimer;',
'  window.addEventListener(''resize'', function () {',
'    clearTimeout(resizeTimer);',
'    resizeTimer = setTimeout(function () {',
'      sizeFrame();',
'      if (current) { screenStack = []; loadForward(''key'', current.k, current); }',
'    }, 300);',
'  });',
'',
'  // dark mode (same setting as the other Mushaf page)',
'  function applyTheme(dark) {',
'    $(''body'').toggleClass(''mushaf-dark'', dark);',
unistr('    $(''#m17Theme'').text(dark ? ''\2600\FE0F'' : ''\D83C\DF19'');'),
'  }',
'  var savedDark = false;',
'  try { savedDark = localStorage.getItem(''mushafDark'') === ''1''; } catch (e) {}',
'  applyTheme(savedDark);',
'  $(''#m17Theme'').on(''click'', function () {',
'    var dark = !$(''body'').hasClass(''mushaf-dark'');',
'    applyTheme(dark);',
'    try { localStorage.setItem(''mushafDark'', dark ? ''1'' : ''0''); } catch (e) {}',
'  });',
'',
'  // ---- start: wait for the Mushaf font, then open where you stopped ----',
'  (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {',
'    sizeFrame();',
'    var last = null;',
'    try { last = JSON.parse(localStorage.getItem(''m17Last'')); } catch (e) {}',
'    if (last && last.k) loadForward(''key'', last.k, last);',
'    else loadForward(''page'', 1, null);',
'  });',
'}',
'',
'// ===== Surah cards (fihris) + page picker =====',
'if (!window.fihrisReady) {',
'  window.fihrisReady = true;',
'',
unistr('  // search ignores harakat and letter forms (\0628\0642\0631\0647 finds \0627\0644\0628\064E\0642\064E\0631\064E\0629)'),
'  function normAr(s) {',
'    return (s || '''')',
'      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '''')',
unistr('      .replace(/[\0623\0625\0622\0671]/g, ''\0627'')'),
unistr('      .replace(/\0629/g, ''\0647'')'),
unistr('      .replace(/\0649/g, ''\064A'')'),
'      .toLowerCase();',
'  }',
'',
'  function markActiveSura() {',
'    $(''.fihris-card'').removeClass(''active'');',
'    $(''.fihris-card[data-sura="'' + window.m17CurrentSura + ''"]'').addClass(''active'');',
'  }',
'',
'  function openFihris() {',
'    markActiveSura();',
'    $(''#fihris, #fihrisShade'').addClass(''open'');',
'    var active = document.querySelector(''.fihris-card.active'');',
'    if (active) active.scrollIntoView({ block: ''center'' });',
'  }',
'  function closeFihris() {',
'    $(''#fihris, #fihrisShade'').removeClass(''open'');',
'  }',
'',
'  $(''#fihrisBtn'').on(''click'', openFihris);',
'  $(''#fihrisClose, #fihrisShade'').on(''click'', closeFihris);',
'  $(document).on(''m17shown'', markActiveSura);',
'',
'  $(''#fihrisSearch'').on(''input'', function () {',
'    var q = normAr(this.value.trim());',
'    $(''.fihris-card'').each(function () {',
'      $(this).toggle(!q || normAr(this.dataset.search).indexOf(q) > -1);',
'    });',
'  });',
'',
'  $(''#fihris'').on(''click'', ''.fihris-card'', function () {',
'    if (window.mushafJump) window.mushafJump(parseInt(this.dataset.first, 10));',
'    closeFihris();',
'  });',
'',
'  // page picker: only the pages of the current surah',
'  var box = document.getElementById(''m17PageNo'');',
'  box.readOnly = true;',
'  $(box).closest(''.mushaf-nav'').css(''position'', ''relative'');',
'  $(box).after(''<div id="pagePick" class="page-pick" dir="rtl"></div>'');',
'  var pick = document.getElementById(''pagePick'');',
'',
unistr('  function ar2(n) { return String(n).replace(/[0-9]/g, function (d) { return ''\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669''[d]; }); }'),
'',
'  function openPicker() {',
'    var card = document.querySelector(''.fihris-card[data-sura="'' + window.m17CurrentSura + ''"]'');',
'    if (!card) return;',
'    var first = parseInt(card.dataset.first, 10);',
'    var last  = parseInt(card.dataset.last, 10);',
'    var now   = parseInt(box.value, 10);',
'',
unistr('    var html = ''<div class="pp-title">\0635\0641\062D\0627\062A \0633\0648\0631\0629 '' + card.dataset.name + ''</div><div class="pp-grid">'';'),
'    for (var p = first; p <= last; p++) {',
'      html += ''<button type="button" class="pp-page'' + (p === now ? '' current'' : '''') +',
'              ''" data-page="'' + p + ''">'' + ar2(p) + ''</button>'';',
'    }',
'    html += ''</div><div class="pp-any"><input type="number" min="1" max="604" '' +',
unistr('            ''placeholder="\0623\0648 \0627\0643\062A\0628 \0623\064A \0635\0641\062D\0629 (\0661-\0666\0660\0664)"></div>'';'),
'    pick.innerHTML = html;',
'    pick.classList.add(''open'');',
'  }',
'  function closePicker() { pick.classList.remove(''open''); }',
'',
'  $(box).on(''click'', function (e) {',
'    e.stopPropagation();',
'    pick.classList.contains(''open'') ? closePicker() : openPicker();',
'  });',
'  $(pick).on(''click'', function (e) { e.stopPropagation(); });',
'  $(pick).on(''click'', ''.pp-page'', function () {',
'    window.mushafJump(parseInt(this.dataset.page, 10));',
'    closePicker();',
'  });',
'  $(pick).on(''keydown'', ''.pp-any input'', function (e) {',
'    if (e.key === ''Enter'' && this.value) { window.mushafJump(parseInt(this.value, 10)); closePicker(); }',
'  });',
'  $(document).on(''click'', closePicker);',
'  $(document).on(''keydown'', function (e) {',
'    if (e.key === ''Escape'') { closePicker(); closeFihris(); }',
'  });',
'}'))
,p_inline_css=>wwv_flow_string.join(wwv_flow_t_varchar2(
'/* ===== Font ===== */',
'@font-face {',
'  font-family: ''UthmanicHafs'';',
'  src: url(''#APP_FILES#arabic.otf'') format(''opentype'');',
'  font-display: swap;',
'}',
'',
'/* ===== Frame: same proportions as the printed Mushaf ===== */',
'.mushaf17 {',
'  --lh: 40px;',
'  position: relative;',
'  max-width: 800px;',
'  aspect-ratio: 800 / 1120;',
'  margin: 30px auto;',
'  background: url(''#APP_FILES#frame.svg'') no-repeat center / 100% 100%;',
'  font-family: ''UthmanicHafs'', serif;',
'  direction: rtl;',
'  color: #1b1b1b;',
'}',
'',
'/* text area = the inner box of the frame, split into 17 equal lines */',
'.m17-body {',
'  position: absolute;',
'  top: 12.2%;',
'  bottom: 10.4%;',
'  left: 11.5%;',
'  right: 11.5%;',
'  overflow: hidden;',
'}',
'',
'/* invisible copy used to measure how many words fit */',
'.m17-measure {',
'  visibility: hidden;',
'  bottom: auto;',
'  height: auto;',
'  overflow: visible;',
'  pointer-events: none;',
'}',
'',
'.m17-p {',
'  margin: 0;',
'  font-size: calc(var(--lh) * 0.5);',
'  line-height: var(--lh);',
'  text-align: justify;',
'  text-align-last: justify;',
'}',
'.m17-p.last { text-align-last: center; }',
'',
'.m17-block {',
'  height: var(--lh);',
'  line-height: var(--lh);',
'  text-align: center;',
'  white-space: nowrap;',
'  overflow: hidden;',
'}',
'.m17-sura {',
'  font-family: ''Geeza Pro'', ''Noto Naskh Arabic'', ''Arial'', sans-serif;',
'  font-size: calc(var(--lh) * 0.42);',
'  color: #1a7f5a;',
'  border: 1px solid #c9a227;',
'  border-radius: calc(var(--lh) * 0.5);',
'  margin: 0 18%;',
'  height: calc(var(--lh) - 4px);',
'  line-height: calc(var(--lh) - 4px);',
'  margin-block: 2px;',
'  background: rgba(201, 162, 39, 0.08);',
'}',
'.m17-basmala { font-size: calc(var(--lh) * 0.5); }',
'',
'.aya-no {',
'  color: #1a7f5a;',
'  font-size: 1.1em;',
'  line-height: 0;          /* never makes a line taller */',
'  white-space: nowrap;',
'}',
'.m17-p, .m17-p * { line-height: var(--lh); }',
'.m17-p .aya-no { line-height: 0; }',
'',
'/* ===== Header (surah + juz) and Mushaf page number ===== */',
'.m17-head span,',
'.m17-foot {',
'  position: absolute;',
'  display: flex;',
'  align-items: center;',
'  justify-content: center;',
'  font-family: ''Geeza Pro'', ''Noto Naskh Arabic'', ''Arial'', sans-serif;',
'  color: #1a7f5a;',
'  line-height: 1;',
'}',
'.m17-head span:first-child {',
'  top: 7.3%; height: 3.2%; left: 32.5%; width: 35%;',
'  font-size: clamp(13px, 1.8vw, 19px);',
'}',
'.m17-head span:last-child {',
'  top: 7.3%; height: 3.2%; right: 12%; padding: 0 8px;',
'  background: #fbf7ec;',
'  font-size: clamp(11px, 1.4vw, 15px);',
'}',
'.m17-foot {',
'  bottom: 7%; left: 0; right: 0; height: 3%;',
'  font-size: clamp(13px, 1.6vw, 18px);',
'}',
'',
'/* ===== Navigation bar ===== */',
'.mushaf-nav {',
'  display: flex;',
'  justify-content: center;',
'  align-items: center;',
'  gap: 16px;',
'  margin: 20px auto;',
'  direction: ltr;',
'}',
'.mushaf-nav button {',
'  font-size: 18px;',
'  padding: 8px 22px;',
'  border: 1px solid #1a7f5a;',
'  border-radius: 8px;',
'  background: #fff;',
'  color: #1a7f5a;',
'  cursor: pointer;',
'}',
'.mushaf-nav button:hover { background: #1a7f5a; color: #fff; }',
'.mushaf-nav input {',
'  width: 80px;',
'  text-align: center;',
'  font-size: 18px;',
'  padding: 6px;',
'  border: 1px solid #ccc;',
'  border-radius: 8px;',
'}',
'html, body { overscroll-behavior-x: none; }',
'',
'/* ===== Dark mode ===== */',
'body.mushaf-dark,',
'body.mushaf-dark .t-Body,',
'body.mushaf-dark .t-Body-main,',
'body.mushaf-dark .t-Body-content,',
'body.mushaf-dark .t-Body-title,',
'body.mushaf-dark .t-Region {',
'  background: #121212 !important;',
'  color: #ffffff;',
'}',
'body.mushaf-dark .mushaf17 {',
'  background-image: url(''#APP_FILES#frame-dark.svg'');',
'  color: #ffffff;',
'}',
'body.mushaf-dark .aya-no,',
'body.mushaf-dark .m17-sura,',
'body.mushaf-dark .m17-head span,',
'body.mushaf-dark .m17-foot { color: #7fd1a8; }',
'body.mushaf-dark .m17-head span:last-child { background: #1c1c1c; }',
'body.mushaf-dark .mushaf-nav button {',
'  background: #1c1c1c; color: #7fd1a8; border-color: #7fd1a8;',
'}',
'body.mushaf-dark .mushaf-nav button:hover { background: #7fd1a8; color: #121212; }',
'body.mushaf-dark .mushaf-nav input,',
'body.mushaf-dark select { background: #1c1c1c; color: #ffffff; border-color: #444; }',
'body.mushaf-dark .t-Form-label { color: #dddddd; }',
'',
'',
'',
'/* ===== Surah cards panel (right side) ===== */',
'.fihris-btn {',
'  position: fixed; top: 120px; right: 16px; z-index: 900;',
'  padding: 10px 18px; font-size: 16px; cursor: pointer;',
'  font-family: ''Geeza Pro'', ''Noto Naskh Arabic'', sans-serif;',
'  border: 1px solid #c9a227; border-radius: 24px;',
'  background: #fbf7ec; color: #1a7f5a;',
'  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.2);',
'}',
'.fihris-shade {',
'  position: fixed; inset: 0; z-index: 950;',
'  background: rgba(0, 0, 0, 0.4);',
'  opacity: 0; pointer-events: none; transition: opacity 0.25s;',
'}',
'.fihris-shade.open { opacity: 1; pointer-events: auto; }',
'.fihris {',
'  position: fixed; top: 0; right: 0; z-index: 1000;',
'  width: min(360px, 90vw); height: 100vh;',
'  display: flex; flex-direction: column;',
'  background: #fbf7ec; border-left: 2px solid #c9a227;',
'  box-shadow: -6px 0 24px rgba(0, 0, 0, 0.25);',
'  transform: translateX(100%); transition: transform 0.25s ease;',
'  font-family: ''Geeza Pro'', ''Noto Naskh Arabic'', sans-serif;',
'}',
'.fihris.open { transform: translateX(0); }',
'.fihris-top { display: flex; gap: 8px; padding: 14px; border-bottom: 1px solid #e2d6b5; }',
'.fihris-top input {',
'  flex: 1; padding: 9px 14px; font-size: 15px;',
'  border: 1px solid #d8cba5; border-radius: 20px; background: #fff;',
'}',
'.fihris-top button { border: none; background: none; font-size: 20px; color: #1a7f5a; cursor: pointer; }',
'.fihris-list { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }',
'.fihris-card {',
'  display: flex; align-items: center; gap: 12px; width: 100%;',
'  padding: 10px 12px; text-align: right; cursor: pointer;',
'  border: 1px solid #e2d6b5; border-radius: 14px; background: #fff;',
'  transition: background 0.15s, border-color 0.15s, transform 0.1s;',
'}',
'.fihris-card:hover { background: #f3ecd9; border-color: #c9a227; }',
'.fihris-card.active { border: 2px solid #1a7f5a; background: #eef7f2; }',
'.fc-no {',
'  flex: 0 0 40px; height: 40px; display: flex; align-items: center; justify-content: center;',
'  border-radius: 50%; border: 2px solid #c9a227; color: #1a7f5a; font-weight: bold;',
'}',
'.fc-name { flex: 1; font-size: 18px; color: #1b1b1b; }',
'.fc-name small { display: block; font-size: 12px; color: #8a7f63; }',
'.fc-meta { font-size: 12px; color: #1a7f5a; text-align: left; line-height: 1.5; }',
'',
'/* ===== Juz dropdown, nicer style ===== */',
'#P5_JUZ_CONTAINER { max-width: 320px; margin: 0 auto 10px; }',
'#P5_JUZ_CONTAINER .t-Form-label { display: none; }',
'#P5_JUZ {',
'  appearance: none; -webkit-appearance: none;',
'  width: 100%; height: auto; padding: 10px 44px 10px 18px;',
'  font-family: ''Geeza Pro'', ''Noto Naskh Arabic'', sans-serif;',
'  font-size: 16px; text-align: center; color: #1a7f5a; cursor: pointer;',
'  border: 1px solid #c9a227; border-radius: 24px;',
'  background: #fbf7ec url("data:image/svg+xml,%3Csvg xmlns=''http://www.w3.org/2000/svg'' width=''14'' height=''9''%3E%3Cpath d=''M1 1l6 6 6-6'' stroke=''%23c9a227'' stroke-width=''2'' fill=''none''/%3E%3C/svg%3E") no-repeat left 16px center;',
'  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);',
'}',
'#P5_JUZ:focus { outline: none; border-color: #1a7f5a; box-shadow: 0 0 0 3px rgba(26, 127, 90, 0.2); }',
'',
'/* ===== Page picker ===== */',
'#m17PageNo { cursor: pointer; caret-color: transparent; }',
'.page-pick {',
'  display: none; position: absolute; bottom: calc(100% + 10px); left: 50%;',
'  transform: translateX(-50%); z-index: 800;',
'  width: min(360px, 92vw); padding: 14px;',
'  background: #fbf7ec; border: 1px solid #c9a227; border-radius: 16px;',
'  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);',
'  font-family: ''Geeza Pro'', ''Noto Naskh Arabic'', sans-serif;',
'}',
'.page-pick.open { display: block; }',
'.pp-title { text-align: center; color: #1a7f5a; font-size: 15px; margin-bottom: 10px; }',
'.pp-grid {',
'  display: grid; grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));',
'  gap: 6px; max-height: 240px; overflow-y: auto;',
'}',
'.pp-page {',
'  padding: 8px 0; font-size: 15px; cursor: pointer;',
'  border: 1px solid #e2d6b5; border-radius: 10px; background: #fff; color: #1b1b1b;',
'}',
'.pp-page:hover { border-color: #c9a227; background: #f3ecd9; }',
'.pp-page.current { background: #1a7f5a; color: #fff; border-color: #1a7f5a; }',
'.pp-any { margin-top: 10px; }',
'.pp-any input {',
'  width: 100%; padding: 8px 12px; font-size: 14px; text-align: center;',
'  border: 1px solid #d8cba5; border-radius: 10px; background: #fff;',
'}',
'',
'/* ===== Dark mode ===== */',
'body.mushaf-dark .fihris-btn,',
'body.mushaf-dark #P5_JUZ { background-color: #1c1c1c; color: #7fd1a8; border-color: #8a6f1d; }',
'body.mushaf-dark .fihris,',
'body.mushaf-dark .page-pick { background: #161616; border-color: #8a6f1d; }',
'body.mushaf-dark .fihris-top { border-bottom-color: #333; }',
'body.mushaf-dark .fihris-top input,',
'body.mushaf-dark .pp-any input { background: #1f1f1f; color: #fff; border-color: #444; }',
'body.mushaf-dark .fihris-card,',
'body.mushaf-dark .pp-page { background: #1f1f1f; border-color: #333; color: #fff; }',
'body.mushaf-dark .fihris-card:hover,',
'body.mushaf-dark .pp-page:hover { background: #2a2a2a; border-color: #8a6f1d; }',
'body.mushaf-dark .fihris-card.active { background: #13251d; border-color: #7fd1a8; }',
'body.mushaf-dark .pp-page.current { background: #1a7f5a; color: #fff; }',
'body.mushaf-dark .fc-name { color: #fff; }',
'body.mushaf-dark .fc-name small { color: #9a9a9a; }',
'body.mushaf-dark .fc-meta,',
'body.mushaf-dark .fc-no,',
'body.mushaf-dark .pp-title,',
'body.mushaf-dark .fihris-top button { color: #7fd1a8; }'))
,p_step_template=>4073832297226169690
,p_page_template_options=>'#DEFAULT#'
,p_protection_level=>'C'
,p_page_component_map=>'25'
,p_created_on=>wwv_flow_imp.dz('20261223080845Z')
,p_last_updated_on=>wwv_flow_imp.dz('20261223095110Z')
,p_created_by=>'MANS'
,p_last_updated_by=>'MANS'
);
wwv_flow_imp_page.create_page_plug(
 p_id=>wwv_flow_imp.id(9582303387390415)
,p_plug_name=>'17_lines'
,p_static_id=>'17-lines'
,p_parent_plug_id=>wwv_flow_imp.id(14518039443685987)
,p_region_template_options=>'#DEFAULT#:t-Region--scrollBody'
,p_plug_template=>4073835273271169698
,p_plug_display_sequence=>10
,p_plug_item_display_point=>'ABOVE'
,p_location=>null
,p_plug_source=>wwv_flow_string.join(wwv_flow_t_varchar2(
'<div id="m17" class="mushaf17">',
'  <div class="m17-head"><span id="m17Sura"></span><span id="m17Juz"></span></div>',
'  <div id="m17Body" class="m17-body"></div>',
'  <div id="m17Measure" class="m17-body m17-measure" aria-hidden="true"></div>',
'  <div id="m17Foot" class="m17-foot"></div>',
'</div>',
'<div class="mushaf-nav">',
unistr('  <button type="button" id="m17Next">\2039 \0627\0644\062A\0627\0644\064A\0629</button>'),
unistr('  <input type="number" id="m17PageNo" min="1" max="604" title="\0635\0641\062D\0629 \0627\0644\0645\0635\062D\0641">'),
unistr('  <button type="button" id="m17Prev">\0627\0644\0633\0627\0628\0642\0629 \203A</button>'),
unistr('  <button type="button" id="m17Theme">\D83C\DF19</button>'),
'</div>'))
,p_attributes=>wwv_flow_t_plugin_attributes(wwv_flow_t_varchar2(
  'expand_shortcuts', 'N',
  'output_as', 'HTML')).to_clob
,p_created_on=>wwv_flow_imp.dz('20261223081028Z')
,p_updated_on=>wwv_flow_imp.dz('20261223094548Z')
,p_created_by=>'MANS'
,p_updated_by=>'MANS'
);
wwv_flow_imp_page.create_page_plug(
 p_id=>wwv_flow_imp.id(14518039443685987)
,p_plug_name=>'Breadcrumb'
,p_static_id=>'breadcrumb'
,p_region_template_options=>'#DEFAULT#:t-BreadcrumbRegion--useBreadcrumbTitle'
,p_component_template_options=>'#DEFAULT#'
,p_plug_template=>2532939663579242476
,p_plug_display_sequence=>20
,p_plug_display_point=>'REGION_POSITION_01'
,p_plug_item_display_point=>'ABOVE'
,p_location=>null
,p_menu_id=>wwv_flow_imp.id(9562719913428571)
,p_plug_source_type=>'NATIVE_BREADCRUMB'
,p_menu_template_id=>4073839682315169711
,p_created_on=>wwv_flow_imp.dz('20261223080846Z')
,p_updated_on=>wwv_flow_imp.dz('20261223094548Z')
,p_created_by=>'MANS'
,p_updated_by=>'MANS'
);
wwv_flow_imp_page.create_page_plug(
 p_id=>wwv_flow_imp.id(9582988926390421)
,p_plug_name=>'Fahras'
,p_static_id=>'fahras'
,p_region_template_options=>'#DEFAULT#'
,p_plug_template=>4502917002193490937
,p_plug_display_sequence=>10
,p_plug_item_display_point=>'ABOVE'
,p_location=>null
,p_function_body_language=>'PLSQL'
,p_plug_source=>wwv_flow_string.join(wwv_flow_t_varchar2(
'declare',
'  l_html  clob;',
'  l_card  varchar2(4000);',
'',
'  function ar (n in number) return varchar2 is',
'    l_txt varchar2(20) := to_char(n);',
'  begin',
unistr('    return translate(l_txt, ''0123456789'', ''\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669'');'),
'  end;',
'',
'  procedure add (p in varchar2) is',
'  begin',
'    dbms_lob.writeappend(l_html, length(p), p);',
'  end;',
'begin',
'  dbms_lob.createtemporary(l_html, true);',
'',
unistr('  add(''<button type="button" id="fihrisBtn" class="fihris-btn">\2630 \0627\0644\0633\0648\0631</button>'');'),
'  add(''<div id="fihrisShade" class="fihris-shade"></div>'');',
'  add(''<aside id="fihris" class="fihris" dir="rtl">'');',
'  add(''<div class="fihris-top">'');',
unistr('  add(''<input id="fihrisSearch" type="search" placeholder="\0627\0628\062D\062B \0628\0627\0633\0645 \0627\0644\0633\0648\0631\0629 \0623\0648 \0631\0642\0645\0647\0627">'');'),
unistr('  add(''<button type="button" id="fihrisClose" aria-label="\0625\063A\0644\0627\0642">\2715</button>'');'),
'  add(''</div><div class="fihris-list">'');',
'',
'  for r in (select sura_no,',
'                   max(sura_name_ar) as name_ar,',
'                   max(sura_name_en) as name_en,',
'                   count(*)          as ayat,',
'                   min(page)         as first_page,',
'                   max(page)         as last_page,',
'                   min(jozz)         as juz',
'              from readings',
'             group by sura_no',
'             order by sura_no) loop',
'',
'    l_card := ''<button type="button" class="fihris-card"''',
'           || '' data-sura="''   || to_char(r.sura_no)    || ''"''',
'           || '' data-first="''  || to_char(r.first_page) || ''"''',
'           || '' data-last="''   || to_char(r.last_page)  || ''"''',
'           || '' data-name="''   || apex_escape.html(r.name_ar) || ''"''',
'           || '' data-search="'' || to_char(r.sura_no) || '' ''',
'           || apex_escape.html(r.name_ar) || '' '' || apex_escape.html(r.name_en) || ''">''',
'           || ''<span class="fc-no">'' || ar(r.sura_no) || ''</span>''',
'           || ''<span class="fc-name">'' || apex_escape.html(r.name_ar)',
'           || ''<small>'' || apex_escape.html(r.name_en) || ''</small></span>''',
unistr('           || ''<span class="fc-meta">'' || ar(r.ayat) || '' \0622\064A\0629<br>\0635 '' || ar(r.first_page)'),
unistr('           || '' \00B7 \062C '' || ar(r.juz) || ''</span>'''),
'           || ''</button>'';',
'',
'    add(l_card);',
'  end loop;',
'',
'  add(''</div></aside>'');',
'  return l_html;',
'end;'))
,p_lazy_loading=>false
,p_plug_source_type=>'NATIVE_DYNAMIC_CONTENT'
,p_created_on=>wwv_flow_imp.dz('20261223083517Z')
,p_updated_on=>wwv_flow_imp.dz('20261223095110Z')
,p_created_by=>'MANS'
,p_updated_by=>'MANS'
);
wwv_flow_imp_page.create_page_item(
 p_id=>wwv_flow_imp.id(9582894133390420)
,p_name=>'P5_JUZZ'
,p_item_sequence=>30
,p_item_plug_id=>wwv_flow_imp.id(14518039443685987)
,p_prompt=>'Sura'
,p_source_type=>'ALWAYS_NULL'
,p_display_as=>'NATIVE_SELECT_LIST'
,p_lov=>wwv_flow_string.join(wwv_flow_t_varchar2(
unistr('select ''\0627\0644\062C\0632\0621 '' || jozz as d,'),
'       min(page)        as r',
'  from readings',
' group by jozz',
' order by jozz'))
,p_lov_display_null=>'YES'
,p_cHeight=>1
,p_field_template=>1610598304472262251
,p_item_template_options=>'#DEFAULT#'
,p_lov_display_extra=>'YES'
,p_attributes=>wwv_flow_t_plugin_attributes(wwv_flow_t_varchar2(
  'page_action_on_selection', 'NONE')).to_clob
,p_created_on=>wwv_flow_imp.dz('20261223082619Z')
,p_updated_on=>wwv_flow_imp.dz('20261223094906Z')
,p_created_by=>'MANS'
,p_updated_by=>'MANS'
);
wwv_flow_imp_page.create_page_item(
 p_id=>wwv_flow_imp.id(9582704741390419)
,p_name=>'P5_SURA'
,p_item_sequence=>40
,p_item_plug_id=>wwv_flow_imp.id(14518039443685987)
,p_prompt=>'Sura'
,p_source_type=>'ALWAYS_NULL'
,p_display_as=>'NATIVE_SELECT_LIST'
,p_lov=>wwv_flow_string.join(wwv_flow_t_varchar2(
'select sura_no || ''. '' || sura_name_ar as d,',
'       min(page)                       as r',
'  from readings',
' group by sura_no, sura_name_ar',
' order by sura_no'))
,p_lov_display_null=>'YES'
,p_cHeight=>1
,p_display_when_type=>'NEVER'
,p_field_template=>1610598304472262251
,p_item_template_options=>'#DEFAULT#'
,p_lov_display_extra=>'YES'
,p_attributes=>wwv_flow_t_plugin_attributes(wwv_flow_t_varchar2(
  'page_action_on_selection', 'NONE')).to_clob
,p_created_on=>wwv_flow_imp.dz('20261223082131Z')
,p_updated_on=>wwv_flow_imp.dz('20261223094906Z')
,p_created_by=>'MANS'
,p_updated_by=>'MANS'
);
wwv_flow_imp_page.create_page_process(
 p_id=>wwv_flow_imp.id(9582697745390418)
,p_process_sequence=>10
,p_process_point=>'ON_DEMAND'
,p_process_type=>'NATIVE_PLSQL'
,p_process_name=>'GET_AYAHS'
,p_static_id=>'get-ayiah'
,p_process_sql_clob=>wwv_flow_string.join(wwv_flow_t_varchar2(
'-- Ajax Callback name: GET_AYAHS',
'-- x01 = ''page''   x02 = Mushaf page number   -> ayahs starting at that page',
'-- x01 = ''key''    x02 = sura*1000+aya        -> ayahs starting at that ayah',
'-- x01 = ''before'' x02 = sura*1000+aya        -> ayahs before that ayah (newest first)',
'declare',
'  l_mode varchar2(10) := apex_application.g_x01;',
'  l_val  number       := to_number(apex_application.g_x02);',
'  l_key  number;',
'  l_txt  varchar2(32767);',
'  l_cnt  pls_integer := 0;',
'begin',
'  if l_mode = ''page'' then',
'    select min(sura_no * 1000 + aya_no) into l_key from readings where page = l_val;',
'    l_mode := ''key'';',
'  else',
'    l_key := l_val;',
'  end if;',
'',
'  apex_json.open_array;',
'  for r in (select sura_no, aya_no, sura_name_ar, jozz, page, aya_text_symbol',
'              from readings',
'             where (l_mode = ''key''    and sura_no * 1000 + aya_no >= l_key)',
'                or (l_mode = ''before'' and sura_no * 1000 + aya_no <  l_key)',
'             order by case when l_mode = ''before'' then -(sura_no * 1000 + aya_no)',
'                           else sura_no * 1000 + aya_no end)',
'  loop',
'    exit when l_cnt >= 60;',
'    l_cnt := l_cnt + 1;',
'    l_txt := r.aya_text_symbol;',
'    -- special spaces -> normal space, then drop the ayah-number symbol at the end',
'    l_txt := regexp_replace(l_txt, ''['' || unistr(''\00A0\2002\2003\2009\200A\202F'') || '']'', '' '');',
'    l_txt := regexp_replace(l_txt, ''\s+\S+\s*$'', '''');',
'    apex_json.open_object;',
'    apex_json.write(''k'', r.sura_no * 1000 + r.aya_no);',
'    apex_json.write(''s'', r.sura_no);',
'    apex_json.write(''a'', r.aya_no);',
'    apex_json.write(''n'', r.sura_name_ar);',
'    apex_json.write(''j'', r.jozz);',
'    apex_json.write(''p'', r.page);',
'    apex_json.write(''t'', l_txt);',
'    apex_json.close_object;',
'  end loop;',
'  apex_json.close_array;',
'end;',
''))
,p_process_clob_language=>'PLSQL'
,p_internal_uid=>9582697745390418
,p_created_on=>wwv_flow_imp.dz('20261223081650Z')
,p_updated_on=>wwv_flow_imp.dz('20261223082227Z')
,p_created_by=>'MANS'
,p_updated_by=>'MANS'
);
end;
/
prompt --application/end_environment
begin
wwv_flow_imp.import_end(p_auto_install_sup_obj => nvl(wwv_flow_application_install.get_auto_install_sup_obj, false)
);
commit;
end;
/
set verify on feedback on define on
prompt  ...done
