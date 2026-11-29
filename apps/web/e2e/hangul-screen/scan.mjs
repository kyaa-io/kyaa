/**
 * 화면의 한글 찾기(FB-1129-I18N-LEAK-LINT). 브라우저에서 `page.evaluate(findHangulLeaks)` 로 돌리므로 바깥 변수를 쓰지 않는다.
 * 넘어가는 자리는 둘뿐이다.
 *  1) `data-original-content`: 외부·번역 없는 원문. 표식이 같이 있어야 한다 — 바로 다음 형제이거나, 가장 가까운
 *     `data-original-scope` 안에 보이는 `data-original-mark`(원문·번역) 또는 `data-translation-control`(번역·원문 버튼).
 *  2) `data-hangul-ok="이유"`: 일부러 한글로 적는 자리(법정 사업자 정보, 언어 이름).
 * 글자뿐 아니라 화면 낭독기가 읽는 aria-label·alt·title·placeholder 도 본다. 이 속성은 표식이 있는 원문을 그대로 담은 경우만 넘어간다.
 */
export function findHangulLeaks(rootSelector) {
  const hangul = /[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힣ힰ-퟿]/;
  const indicator = '[data-original-mark],[data-translation-control]';
  const root = (typeof rootSelector === 'string' && document.querySelector(rootSelector)) || document.body;
  const shown = (element) => !element.closest('[hidden],script,style,noscript,template,nextjs-portal')
    && (typeof element.checkVisibility !== 'function' || element.checkVisibility());
  const indicated = (original) => {
    const next = original.nextElementSibling;
    if (next && next.matches(indicator) && next.textContent.trim()) return true;
    const scope = original.closest('[data-original-scope]');
    return Boolean(scope) && [...scope.querySelectorAll(indicator)].some((node) => node.textContent.trim() && shown(node));
  };
  const markedOriginals = [...root.querySelectorAll('[data-original-content]')].filter(indicated).map((node) => node.textContent.trim()).filter(Boolean);
  const leaks = [];
  const walker = document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    const element = node.parentElement;
    if (!text || !hangul.test(text) || !element || !shown(element) || element.closest('[data-hangul-ok]:not([data-hangul-ok=""])')) continue;
    const original = element.closest('[data-original-content]');
    if (original && indicated(original)) continue;
    leaks.push({ kind: original ? 'original-without-mark' : 'text', text: text.slice(0, 80), at: element.tagName.toLowerCase() + (element.className && typeof element.className === 'string' ? `.${element.className.split(' ')[0]}` : '') });
  }
  for (const element of root.querySelectorAll('[aria-label],[alt],[title],[placeholder]')) {
    if (!shown(element) || element.closest('[data-hangul-ok]:not([data-hangul-ok=""]),[data-original-content]')) continue;
    for (const name of ['aria-label', 'alt', 'title', 'placeholder']) {
      const value = element.getAttribute(name)?.trim();
      if (!value || !hangul.test(value) || markedOriginals.some((original) => value.includes(original) || original.includes(value))) continue;
      leaks.push({ kind: name, text: value.slice(0, 80), at: element.tagName.toLowerCase() });
    }
  }
  return leaks;
}
