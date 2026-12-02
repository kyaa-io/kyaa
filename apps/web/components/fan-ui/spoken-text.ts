/** 시험용: 화면 읽기에 들리는 글자(`aria-hidden` 안은 뺀다). 코인 그림 옆 숫자는 보이는 글자와 화면 읽기 단위가 따로 있어 `textContent`가 겹친다. */
export function spokenText(node: Element): string {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** `getByText`에 넘기는 함수: 들리는 글자가 같고, 같은 글자를 가진 자식이 없는 가장 안쪽 칸. */
export function spoken(text: string) {
  return (_content: string, node: Element | null) => node !== null && spokenText(node) === text
    && ![...node.children].some((child) => spokenText(child) === text);
}
