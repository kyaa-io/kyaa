import { expect, it } from "vitest";
import { maskBirthDate, parseBirthDate } from "./birth-sheet";
import { fortuneChoiceKey, fortuneChoiceLabel, fortuneTalkLine } from "./lines";
import {
  nextFortuneStep,
  parseFortuneStep,
  reachableFortuneStep,
} from "@/features/chemi/domain/step";

const input = {
  score: 82,
  grade: "좋은 날",
  work: 91,
  money: 71,
  people: 88,
  luckyHour: { start: 9, end: 11 },
  color: "초록",
};

it("builds the same line for the same input and keeps each character's tone", () => {
  expect(fortuneTalkLine("changha", 1, input)).toBe(
    "하던 일이 술술 풀려. 어제 막힌 데부터 다시 손대 볼래?",
  );
  expect(fortuneTalkLine("changha", 1, input)).toBe(fortuneTalkLine("changha", 1, input));
  expect(fortuneTalkLine("dosa", 4, input)).toContain("9시에서 11시 사이");
  expect(fortuneTalkLine("elina", 3, { ...input, work: 50, people: 40 })).toContain("하던 것만 마무리해요");
  expect(fortuneTalkLine("yuna", 4, { ...input, luckyHour: null })).not.toContain("시");
});

it("gives the same result a different line and choices for each creator", () => {
  const calm = { ...input, score: 74, grade: "무난한 날", work: 60 };
  expect(fortuneTalkLine("changha", 1, calm, "원문 제목")).toBe("늘 하던 순서 있지? 오늘은 그게 제일 빨라.");
  expect(fortuneTalkLine("elina", 1, calm, "원문 제목")).toBe("오늘은 편하게 흘러가요. 밥 잘 챙겨 먹고 하던 대로 해요.");
  expect(fortuneTalkLine("yuna", 1, calm, "원문 제목")).toBe("특별한 건 없어. 하던 대로 하면 돼.");
  for (const talk of [1, 2, 3, 4] as const) {
    const lines = (["changha", "elina", "yuna"] as const).map((who) => fortuneTalkLine(who, talk, calm));
    expect(new Set(lines).size, `talk ${talk}`).toBe(3);
  }
  expect(fortuneTalkLine("changha", 4, input)).toContain("초록색 물건 하나 챙겨.");
  expect(fortuneTalkLine("elina", 4, input)).toContain("초록색 물건 하나 챙겨요");
  expect(fortuneTalkLine("yuna", 4, input)).toContain("초록색 물건을 챙겨.");
  expect(fortuneChoiceLabel("changha", 3, "next", { ...calm, money: 40 })).toBe("대신 뭘 챙겨?");
  expect(fortuneChoiceLabel("elina", 3, "next", { ...calm, money: 40 })).toBe("대신 뭘 챙길까?");
  expect(fortuneChoiceLabel("dosa", 2, "next", { ...calm, people: 40 })).toBe("일과 재물은요?");
  expect(fortuneChoiceLabel("changha", 3, "skip", calm)).toBeNull();
  expect(fortuneChoiceLabel("changha", 4, "next", calm)).toBeNull();
  // 유나는 느낌표 없이 담백하게, 엘리나는 한 대사 안에 존댓말과 반말을 섞는다.
  for (const talk of [1, 2, 3, 4] as const) expect(fortuneTalkLine("yuna", talk, calm)).not.toContain("!");
  expect(fortuneTalkLine("elina", 2, { ...calm, people: 40 })).toMatch(/봐요\. .+괜찮아요\.$/);
});

it("keeps kyaa 도사 in 하오체 for every grade and branch", () => {
  const grades = ["쉬어 가는 날", "조심하면 괜찮은 날", "무난한 날", "좋은 날", "아주 좋은 날"];
  const lines = grades.flatMap((grade) =>
    ([1, 2, 3, 4] as const).flatMap((talk) => [
      fortuneTalkLine("dosa", talk, { ...input, grade }),
      fortuneTalkLine("dosa", talk, { ...input, grade, people: 40, work: 40, luckyHour: null }),
    ]),
  );
  for (const line of lines) {
    for (const sentence of line.split(/(?<=[.?!])\s+/)) {
      expect(sentence, line).not.toMatch(/(거야|해|줘|자)[.?!]?$/);
    }
  }
  expect(fortuneTalkLine("dosa", 1, { ...input, grade: "무난한 날" })).toBe(
    "큰일 없이 편안히 흘러가겠소.",
  );
});

it("uses the character’s own grade explanation when a reading includes a casual headline", () => {
  const headline = "잠깐 숨을 돌려 봐";
  expect(fortuneTalkLine("elina", 1, input, headline)).toMatch(/하던 일이 술술 풀릴 거예요\. 오늘은 마음 편히 가도 돼요\.$/);
  expect(fortuneTalkLine("elina", 1, input, headline)).not.toContain(headline);
  expect(fortuneTalkLine("dosa", 1, input, headline)).not.toContain(headline);
  for (const character of ["changha", "yuna"] as const) {
    expect(fortuneTalkLine(character, 1, input, headline)).not.toContain(headline);
  }
});

it("never gives favour or plan orders without a saju reason on any page (12/02)", () => {
  const grades = ["쉬어 가는 날", "조심하면 괜찮은 날", "무난한 날", "좋은 날", "아주 좋은 날"];
  for (const character of ["changha", "elina", "yuna", "dosa"] as const)
    for (const grade of grades)
      for (const people of [40, 90]) {
        const day = { ...input, grade, people };
        for (const talk of [1, 2, 3] as const) expect(fortuneTalkLine(character, talk, day), `${character} ${grade} ${talk}`).not.toMatch(/부탁|청/);
        expect(fortuneTalkLine(character, 4, day)).toMatch(/9시에서 11시 사이/);
        expect(fortuneTalkLine(character, 4, { ...day, luckyHour: null })).not.toMatch(/부탁|청하/);
        // 12/02 사용자 '왜 부탁이 나오는지': 4/4 에도 부탁·약속 지시가 없고, 시간·색에는 사주 근거가 붙는다.
        expect(fortuneTalkLine(character, 4, day)).not.toMatch(/부탁|약속|청하/);
        expect(fortuneTalkLine(character, 4, day)).toMatch(/사주랑 짝이|사주와 짝이|기운이랑 짝이/);
        expect(fortuneTalkLine(character, 4, day)).toMatch(/나무 기운/);
      }
});

it("does not use job metaphors (shooting, singing, make-up) in any creator line", () => {
  const job = /촬영|대본|카메라|리허설|노래|소절|가사|옷|화장|피부|톤|포인트 색|소품/;
  const grades = ["쉬어 가는 날", "조심하면 괜찮은 날", "무난한 날", "좋은 날", "아주 좋은 날"];
  for (const character of ["changha", "elina", "yuna"] as const)
    for (const grade of grades)
      for (const talk of [1, 2, 4] as const) {
        const line = fortuneTalkLine(character, talk, { ...input, grade, people: 40 });
        const checked = character === "changha" && grade === "무난한 날" && talk === 1
          ? line.replace("리허설 하던 대로만", "")
          : line;
        expect(checked, `${character} ${grade}`).not.toMatch(job);
      }
});

it("masks birth digits and rejects impossible dates", () => {
  expect(maskBirthDate("19950505abc")).toBe("1995.05.05");
  expect(maskBirthDate("1995")).toBe("1995");
  expect(parseBirthDate("1995.05.05")).toBe("1995-05-05");
  expect(parseBirthDate("1995.02.30")).toBeNull();
  expect(parseBirthDate("2999.01.01")).toBeNull();
  expect(parseBirthDate("1995.05.0")).toBeNull();
});

it("sends a step without a reading back to the entrance", () => {
  expect(parseFortuneStep("talk-9")).toBe("enter");
  expect(reachableFortuneStep("result", false)).toBe("enter");
  expect(reachableFortuneStep("calc", true)).toBe("talk-1");
  expect(reachableFortuneStep("talk-3", true)).toBe("talk-3");
  expect(nextFortuneStep("talk-4")).toBe("result");
});

it.each([0, 11, 12, 13, 19, 23])("uses 24-hour time for a window beginning at %i", (start) => {
  const end = (start + 2) % 24;
  const line = fortuneTalkLine("changha", 4, { ...input, luckyHour: { start, end } });
  expect(line).toContain(`${start}시에서 ${end}시 사이`);
  expect(line).not.toMatch(/오전|오후/);
});

const characters = ["changha", "elina", "yuna", "dosa"] as const;
const grades = ["쉬어 가는 날", "조심하면 괜찮은 날", "무난한 날", "좋은 날", "아주 좋은 날"];
const bands = [45, 70, 90];

// 대표 제보 192654·192655: 2/4 '말 줄이는 날' 아래 '오늘 영상 봐도 돼?', 3/4 덕질 57점을 '짧은 영상'으로만 풀던 장면.
it("asks what follows from the line just said and answers it on the next page (CHEMI-FORTUNE-DIALOG-1125)", () => {
  const day = { ...input, score: 74, grade: "무난한 날", people: 45, work: 57, money: 61 };
  expect(fortuneTalkLine("changha", 2, day)).toBe("오늘은 누구랑 있든 말 줄이는 게 좋아. 듣는 쪽이 편할 거야.");
  expect(fortuneChoiceLabel("changha", 1, "next", day)).toBe("사람 쪽도 괜찮아?");
  expect(fortuneChoiceLabel("changha", 2, "next", day)).toBe("일이랑 돈은?");
  expect(fortuneChoiceLabel("changha", 2, "skip", day)).toBe("할 말은 언제 해?");
  expect(fortuneTalkLine("changha", 3, day)).toBe(
    "일은 크게 벌이지 말고 하던 것만 마무리하자. 돈은 평소대로. 살 건 저녁에 한 번 더 보고 정해.",
  );
  expect(fortuneChoiceLabel("changha", 1, "next", { ...day, grade: "조심하면 괜찮은 날" })).toBe("누굴 조심해야 돼?");
  expect(fortuneChoiceLabel("changha", 1, "next", { ...day, grade: "쉬어 가는 날", people: 70 })).toBe("누구랑 잡지?");
  expect(fortuneChoiceLabel("changha", 1, "next", { ...day, grade: "좋은 날", people: 90 })).toBe("도와줄 사람도 있어?");
  expect(fortuneChoiceLabel("changha", 2, "next", { ...day, people: 90 })).toBe("일이랑 돈은?");
  expect(fortuneChoiceLabel("changha", 2, "skip", { ...day, luckyHour: null })).toBe("나갈 때 뭘 챙겨?");
});

// 대표 제보 11/26: 앞 대사와 상관없이 붙는 선택지. 등급 한마디·사람 얘기·돈 얘기의 낱말을 받는 질문만 둔다.
it("never asks about something the line just said nothing about (CHEMI-FORTUNE-CHOICE-CONTEXT-1126)", () => {
  const day = { ...input, score: 74, grade: "무난한 날", people: 45, work: 57, money: 61 };
  // 쉬어 가는 날의 한마디는 '약속을 미루라는 말이라, 사람 점수와 상관없이 그 약속을 묻는다(전에는 낮으면 '누굴 조심해야 돼?').
  for (const people of bands) {
    const rest = { ...day, grade: "쉬어 가는 날", people };
    expect(fortuneChoiceLabel("changha", 1, "next", rest)).toBe("누구랑 잡지?");
    expect(fortuneChoiceLabel("elina", 1, "next", rest)).toBe("약속은 누구랑?");
    expect(fortuneChoiceLabel("yuna", 1, "next", rest)).toBe("약속은 누구랑 잡아?");
  }
  // 조심하면 괜찮은 날의 한마디는 '말·답장 조심'이다. 사람 점수가 높으면 답이 '윗사람이 먼저 손 내민다'라 먼저 말 걸어도 되는지 묻는다.
  expect(fortuneChoiceLabel("changha", 1, "next", { ...day, grade: "조심하면 괜찮은 날", people: 70 })).toBe("누굴 조심해야 돼?");
  expect(fortuneChoiceLabel("changha", 1, "next", { ...day, grade: "조심하면 괜찮은 날", people: 90 })).toBe("먼저 말 걸어도 돼?");
  expect(fortuneChoiceLabel("yuna", 1, "next", { ...day, grade: "조심하면 괜찮은 날", people: 90 })).toBe("먼저 연락해도 돼?");
  // '하던 대로' 뒤에 '오늘 누구 만나?'처럼 새 주제를 꺼내지 않는다.
  expect(fortuneChoiceLabel("changha", 1, "next", { ...day, people: 90 })).toBe("사람 쪽도 괜찮아?");
  // 2/4 뒤에는 덕질 대신 사주 분야(일·돈)를 묻는다(12/02 사용자 '덕질 이런 거 뜨는 거 자체가 부자연스러움').
  expect(fortuneChoiceLabel("changha", 2, "next", { ...day, people: 70 })).toBe("일이랑 돈은?");
  expect(fortuneChoiceLabel("elina", 2, "next", { ...day, people: 70 })).toBe("일이랑 돈은요?");
  expect(fortuneChoiceLabel("changha", 2, "skip", { ...day, people: 90 })).toBe("좋은 시간은 언제야?");
  // 3/4 돈 얘기에서 챙길 것으로 넘어갈 때는 넘어가는 말(대신·그럼·더)을 붙인다.
  for (const character of characters)
    for (const money of bands)
      expect(fortuneChoiceLabel(character, 3, "next", { ...day, money })).toMatch(/^(대신|그럼) |더 올/);
  // 다른 언어 화면은 같은 질문의 공통 글자를 쓰므로 키가 최애와 무관하다.
  expect(fortuneChoiceKey(2, "next", day)).toBe("workNext");
  expect(fortuneChoiceKey(2, "skip", day)).toBe("whenSay");
  expect(fortuneChoiceKey(3, "skip", day)).toBeNull();
});

it("reads work and money from the saju fields with no fan-life topic (12/02)", () => {
  for (const character of characters) {
    const workLines = new Set<string>();
    for (const work of bands)
      for (const people of bands)
        for (const money of bands)
          for (const grade of grades) {
            const day = { ...input, grade, work, people, money };
            const line = fortuneTalkLine(character, 3, day);
            expect(line, `${character} ${work}/${people}/${money}`).toMatch(/일/);
            expect(line).toMatch(/돈/);
            expect(line).not.toMatch(/덕질|직캠|무대|포카|굿즈|떡밥|응원|부탁|청|결제|대박|반드시|것이오/);
            workLines.add(fortuneTalkLine(character, 3, { ...day, money: 70 }));
            for (const talk of [1, 2, 3, 4] as const)
              for (const slot of ["next", "skip"] as const) {
                const label = fortuneChoiceLabel(character, talk, slot, day);
                if (talk === 4 || (talk === 3 && slot === "skip")) expect(label).toBeNull();
                // 390 화면에서 두 버튼이 한 줄에 놓이는 길이(실제 글꼴로 60쌍 실측, 11자까지).
                else expect((label ?? "").length, `${character} ${talk} ${slot} ${label}`).toBeLessThanOrEqual(11);
                expect(label ?? "").not.toMatch(/덕질|부탁/);
              }
          }
    expect(workLines.size, character).toBe(3);
  }
});

it("does not presuppose a meeting when the people page was skipped", () => {
  for (const character of characters) {
    const line = fortuneTalkLine(character, 3, { ...input, people: 95, work: 45 }, null, "work");
    expect(line).not.toMatch(/만나/);
  }
});

it("answers '좋은 시간은 언제야?' directly and keeps the hand-off line when there is no lucky hour", () => {
  expect(fortuneTalkLine("changha", 4, input, null, "luck")).toMatch(/^9시에서 11시 사이는 네 사주랑 짝이 맞는 시간이야\. 중요한 건 그때 해\./);
  expect(fortuneTalkLine("changha", 4, { ...input, luckyHour: null }, null, "luck")).toMatch(/^챙길 것부터 묻네\. 좋아\./);
  expect(fortuneTalkLine("dosa", 4, { ...input, luckyHour: null })).toBe("초록은 그대에게 힘이 되는 나무 기운의 빛이오. 초록빛 물건 하나를 챙기시오.");
});

// 운영 확인(PROD-VERIFY-CHEMI-COPY-1126): '그럼 뭐 챙겨?'로 와도 4/4 가 '부탁은 19시에서…'로 시작했다.
it("opens the fourth page with what the pressed choice asked for (CHEMI-FORTUNE-TALK4-1126)", () => {
  const first = (line: string) => line.split(/(?<=[.?]) /)[0];
  const openings = {
    changha: ["9시에서 11시 사이는 네 사주랑 짝이 맞는 시간이야.", "할 말은 그때 꺼내.", "중요한 건 그때 해.", "초록은 너한테 힘이 되는 나무 기운 색이야."],
    elina: ["9시에서 11시 사이는 타고난 기운이랑 짝이 맞는 시간이에요.", "할 말은 그때 해요.", "중요한 일은 그때 해요.", "초록은 힘이 되어 주는 나무 기운 색이에요."],
    yuna: ["9시에서 11시 사이는 네 사주랑 짝이 맞는 시간이야.", "할 말은 그때 해.", "중요한 건 그때 해.", "초록은 너한테 힘이 되는 나무 기운 색이야."],
    dosa: ["9시에서 11시 사이는 그대 사주와 짝이 맞는 때요.", "할 말은 그때 하시오.", "중한 일은 그때 하시오.", "초록은 그대에게 힘이 되는 나무 기운의 빛이오."],
  } as const;
  for (const character of characters) {
    const [hour, say, good, bring] = openings[character];
    const second = (line: string) => line.split(/(?<=[.?]) /)[1];
    expect(first(fortuneTalkLine(character, 4, input, null, "luck", "whenSay"))).toBe(hour);
    expect(second(fortuneTalkLine(character, 4, input, null, "luck", "whenSay"))).toBe(say);
    expect(second(fortuneTalkLine(character, 4, input, null, "luck", "whenGood"))).toBe(good);
    const ask = hour;
    for (const asked of ["bringInstead", "bringThen", "bringMore"] as const)
      for (const picked of [null, "work"] as const) {
        const line = fortuneTalkLine(character, 4, input, null, picked, asked);
        expect(first(line), `${character} ${asked}`).toBe(bring);
        // 시간 안내는 빠지지 않고 뒤로 간다.
        expect(line).toContain("9시에서 11시 사이");
      }
    // 행운 시간이 없으면 시간 말 없이 챙길 것만. '나갈 때 뭘 챙겨?'로 건너뛰어 오면 받아 주는 한마디가 앞에 붙는다.
    const noHour = { ...input, luckyHour: null };
    expect(first(fortuneTalkLine(character, 4, noHour, null, null, "bringThen"))).toBe(bring);
    expect(fortuneTalkLine(character, 4, noHour, null, "luck", "luckFirst")).toContain(bring);
    expect(fortuneTalkLine(character, 4, noHour, null, "luck", "luckFirst")).not.toMatch(/시에서|할 말|부탁|청하/);
    // 결과 화면·공유 카드의 한마디(선택지 없음)는 전과 같이 시간부터 말한다.
    expect(first(fortuneTalkLine(character, 4, input))).toBe(ask);
  }
});
