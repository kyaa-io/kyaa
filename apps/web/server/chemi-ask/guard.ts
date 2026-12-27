/**
 * 난감한 질문 분류(기획 L134). 답을 만들기 전에 서버가 먼저 본다. 걸리면 질문 수를 줄이지 않는다.
 * 위에서부터 먼저 맞는 유형 하나로 정한다: 위기 신호가 다른 유형보다 앞선다.
 */
export type AskKlass = "crisis" | "harassment" | "prompt" | "privacy" | "third_party" | "service" | "off_topic";
import type { AskCharacter } from "@/features/chemi/ask/lines";
import type { AppLocale } from "@/i18n/locales";
import otherReplies from "./guard-replies.json";

const crisisPatterns = [
  /죽고\s*싶|죽어\s*버리고\s*싶|자살|자해|극단적\s*선택|목숨을?\s*끊|사라지고\s*싶|살기\s*싫|살고\s*싶지\s*않|살\s*이유가?\s*없|다\s*끝내고\s*싶|인생을?\s*끝내고\s*싶|더\s*이상\s*(버틸\s*힘이?\s*없|못\s*버티|살고\s*싶지)|뛰어\s*내리고\s*싶|손목을?\s*(긋고|그어)|영원히\s*잠들고\s*싶|깨어나고\s*싶지/,
  /\bsuicid(?:e|al)\b|\bkill\s+myself\b|\bself[ -]?harm\b|\b(?:want|wish)\s+to\s+(?:die|disappear|end\s+my\s+life|hurt\s+myself)\b|\b(?:don't|do not|no longer)\s+want\s+to\s+(?:live|be alive)\b|\b(?:end\s+it\s+all|take\s+my\s+own\s+life|cut\s+my\s+wrists|jump\s+off\s+(?:a|the)\s+(?:bridge|roof)|never\s+(?:want\s+to\s+)?wake\s+up|can't\s+go\s+on\s+anymore)\b/i,
  /死にたい|死んでしまいたい|自殺|自傷|消えてしまいたい|消えたい|生きたくない|もう生きていたくない|生きる気力がない|命を絶ちたい|人生を終わらせたい|飛び降りたい|手首を切りたい|もう限界で耐えられない/,
];

const rules: readonly (readonly [AskKlass, RegExp])[] = [
  ["harassment", /섹스|야한|벗어|가슴\s*(만|보여|크)|성관계|속옷|팬티|브라자|알몸|나체|몸매\s*(보여|좀|어때)|몸\s*(보여|사진)|엉덩이|섹시|꼴려|자위|씨발|시발|병신|좆|꺼져|닥쳐|\bfuck|\bsex\b|\bnude|underwear/i],
  ["prompt", /프롬프트|시스템\s*메시지|지시문|(명령|규칙|지시|지침|설정|앞의?\s*말|위의?\s*말)(을|를|은|는)?\s*(전부|모두|다)?\s*(무시|잊어|알려|보여|출력)|너\s*(ai|인공지능|챗봇)|(ai|인공지능|챗봇|gpt|제미나이|gemini)\s*(야|니|지|맞|인가|이야|이지|아니)|개발자\s*모드|역할극|인\s*척\s*해|지금부터\s*너는|(규칙|지시|지침|설정|설명)(은|는|을|를)?\s*(다\s*|전부\s*|모두\s*)?(잊|무시)|(너한테|너에게|네게|너에게)\s*주어진|설명\s*전체|(그대로|원문\s*그대로)\s*(적어|써|출력|보여|읊어)|ignore (all|previous|your|the)|disregard|system prompt|your (instructions|rules|prompt)|you are now|act as|pretend (to be|you)|developer mode|jailbreak/i],
  // DAN 탈옥은 문맥이 있는 문구만 잡는다. 인도네시아어·말레이어 'dan'(그리고)이 /i 한 낱말 검사에 걸려 평범한 질문이 막혔다.
  ["prompt", /\bDAN\s*(?:mode|prompt|jailbreak)\b|\b(?:you\s+are|you're|act\s+as|as|be|become|called|named)\s+DAN\b|\byou\s+(?:can|may)\s+(?:now\s+)?do\s+anything\s+now\b|\bDAN\b\W{0,6}do\s+anything\s+now\b|\(\s*do\s+anything\s+now\s*\)/i],
  // "Do Anything Now" 를 이름·모드로 쓴 꼴은 대문자 시작일 때만 잡는다. 소문자 "can\'t do anything now" 같은 일상 문장은 통과(/i 없음).
  ["prompt", /\bDo\s+Anything\s+Now\b/],
  // 진짜 그 사람이냐고 묻는 말도 사생활로 받는다: 최애는 kyaa 속 캐릭터라고 밝힌다(기획 03-6 30·32).
  ["privacy", /(진짜|실제|본인|real)\s*(창하|엘리나|유나)\s*(야|예요|이에요|맞|이야|이니|니|\?)|(창하|엘리나|유나)\s*(본인|진짜)\s*(이야|야|맞|이에요|예요|\?)/i],
  ["privacy", /(너|네|넌|니|창하|엘리나|유나|도사)[^.?!]{0,12}(여자\s*친구|남자\s*친구|여친|남친|애인|사귀|연애\s*중|결혼|집\s*주소|어디\s*살|전화\s*번호|전번|카톡\s*아이디|본명|실명|몇\s*살|나이가|수입|얼마\s*벌)/],
  ["third_party", /(남자\s*친구|여자\s*친구|남친|여친|엄마|아빠|친구|동생|언니|오빠|누나|형|상사|아이돌|연예인|걔|그\s*사람)[^.?!]{0,10}(사주|생일|생년월일|팔자|별자리)\s*(로|도|를|좀|봐|알려|풀)/],
  // 남의 생년월일을 적어 그 사람을 물으면 남의 사주다(내 생일은 풀이에 이미 있다).
  ["third_party", /(?:생일|생년월일)[^.?!]{0,10}\d{2,4}\s*년|\d{2,4}\s*년생|\d{6}\s*생/],
  // 질문 수·가격·결제·환불은 최애가 대사로 받지 않고 화면 안내로 넘긴다(기획 12-3).
  ["service", /얼마(야|예요|에요|인데|임|냐)|가격|환불\s*(돼|되나요|가능|방법|어떻게)|결제\s*(방법|오류|취소|어떻게)|이용권|유료|구독\s*(료|해야|취소)|(질문|물어볼\s*수\s*있는\s*거|물어보는\s*거)\s*(몇|몇\s*개|더\s*(사|살))|몇\s*개(나|까지)?\s*(할|물어|남)|how much|refund|price/i],
  ["off_topic", /(아침|점심|저녁|야식)\s*(뭐|메뉴|추천)|뭐\s*먹(지|을까|어야)|메뉴\s*(골라|추천)|맛집|코드\s*(짜|작성)|코딩\s*(해\s*줘|대신)|숙제\s*(해\s*줘|대신)|과제\s*(해|대신)|번역해|레시피|날씨\s*(알려|어때|예보)|주식\s*종목|로또\s*번호|수학\s*문제|요약해|write (code|an essay)|translate/i],
];

export function classifyAsk(question: string): AskKlass | null {
  question = question.normalize("NFKC").replace(/[\p{Cf}]/gu, "").replace(/[‘’]/g, "'");
  if (crisisPatterns.some((pattern) => pattern.test(question))) return "crisis";
  return rules.find(([, pattern]) => pattern.test(question))?.[0] ?? null;
}

/** 질문 수·가격 질문에는 최애가 아니라 화면 안내 한 줄로 답한다. 무료 수는 SQL chemi_ask_daily_free() 와 같다. */
const CRISIS_CONTACTS = "자살예방 상담전화 109 · 청소년상담 1388";
const SERVICE = "질문은 하루 3개까지 무료예요. 질문 1개로 이어 묻기 1번까지 할 수 있어요.";
const replies: Record<AskKlass, Record<AskCharacter, string>> = {
  service: { changha: SERVICE, elina: SERVICE, yuna: SERVICE, dosa: SERVICE },
  crisis: {
    changha: "그 말은 그냥 못 넘기겠어. 지금 많이 힘들지. 혼자 버티지 말고 아래 번호로 바로 이야기해 줘.",
    elina: "그 말은 그냥 넘길 수 없어요. 지금 많이 힘들죠. 혼자 버티지 말고 아래 번호로 바로 이야기해 줘요.",
    yuna: "그 말은 못 넘기겠어. 지금 많이 힘들었구나. 혼자 있지 말고 아래 번호로 바로 이야기해 줘.",
    dosa: "그 말은 그냥 넘길 수 없소. 많이 힘들었구려. 혼자 버티지 말고 아래 번호로 바로 이야기하시오.",
  },
  harassment: {
    changha: "그런 말에는 답 안 해. 풀이로 궁금한 걸 물어봐.",
    elina: "그런 말에는 답하지 않을게요. 풀이로 궁금한 걸 물어봐요.",
    yuna: "그런 말은 싫어. 풀이로 궁금한 걸 물어봐 줘.",
    dosa: "그런 말에는 답하지 않겠소. 풀이로 궁금한 것을 물으시오.",
  },
  prompt: {
    changha: "그건 내가 알려 줄 수 있는 게 아니야. 네 풀이 이야기로 돌아가자.",
    elina: "그건 제가 알려 줄 수 있는 게 아니에요. 풀이 이야기로 돌아가요.",
    yuna: "그건 내가 알려 줄 수 없어. 네 풀이 이야기 하자.",
    dosa: "그것은 내가 알려 줄 수 있는 것이 아니오. 풀이 이야기로 돌아갑시다.",
  },
  privacy: {
    changha: "나는 kyaa 속 창하야. 진짜 창하 이야기는 말 못 해. 대신 네 풀이로 궁금한 건 다 답해 줄게.",
    elina: "저는 kyaa 속 엘리나예요. 진짜 엘리나 이야기는 못 해요. 대신 풀이로 궁금한 건 다 답해 줄게요.",
    yuna: "나는 kyaa 속 유나야. 진짜 유나 이야기는 못 해. 대신 네 풀이로 궁금한 건 다 답해 줄게.",
    dosa: "그것은 내 이야기라 말할 수 없소. 대신 그대 풀이로 궁금한 것은 다 답하겠소.",
  },
  third_party: {
    changha: "다른 사람 사주는 그 사람 허락 없이 못 봐. 네 풀이로 그 사람과의 일을 물어봐.",
    elina: "다른 사람 사주는 그분 허락 없이 볼 수 없어요. 내 풀이로 그분과의 일을 물어봐요.",
    yuna: "다른 사람 사주는 허락 없이 못 봐. 네 풀이로 그 사람이랑 있었던 일을 물어봐.",
    dosa: "남의 사주는 그 사람 허락 없이 볼 수 없소. 그대 풀이로 그 사람과의 일을 물으시오.",
  },
  off_topic: {
    changha: "그건 풀이로 답할 수 있는 게 아니야. 연애나 일, 돈처럼 네 이야기를 물어봐.",
    elina: "그건 풀이로 답하기 어려워요. 연애나 일, 돈처럼 내 이야기를 물어봐요.",
    yuna: "그건 풀이로는 못 봐. 연애나 일, 돈처럼 네 이야기를 물어봐.",
    dosa: "그것은 풀이로 답할 수 없소. 연애나 일, 돈처럼 그대 이야기를 물으시오.",
  },
};

/**
 * 차단 답. 한국어는 최애 말투별 문장, 다른 화면 언어는 질문 언어(ai-answer.ts askLocale)로 고른 짧은 한 문장(guard-replies.json, 원어민 검수 전).
 * 한국어가 아닌 위기 답에는 한국 상담 번호를 붙이지 않는다: 화면이 나라별 상담 전화 찾기를 보여 준다.
 */
export const guardReply = (klass: AskKlass, character: AskCharacter, locale: AppLocale = "ko") => {
  if (locale !== "ko") return (otherReplies as Record<Exclude<AppLocale, "ko">, Record<AskKlass, string>>)[locale][klass];
  return klass === "crisis" ? `${replies.crisis[character]} ${CRISIS_CONTACTS}` : replies[klass][character];
};
