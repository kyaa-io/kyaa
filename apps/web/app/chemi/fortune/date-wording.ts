/**
 * 선택한 다른 날짜의 결과를 읽는 한국어 풀이는 오늘 풀이 표를 그대로 쓴다.
 * 그 표의 '오늘'·'내일'은 보고 있는 날 기준이 아니라서, 다른 날짜 결과에서만 그날 기준 말로 바꾼다.
 */
export const selectedDayWording = (text: string) => text.replaceAll("오늘", "이날").replaceAll("내일", "다음 날");
