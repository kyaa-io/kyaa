import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/dukjil/creator-id", () => ({ resolveCreatorId: async () => null }));

const { birthWindow, starDailyResult, rewardRoute } = await import("./routes");
const { birthPlaceByName } = await import("@/features/chemi/domain/birth-places");

const solar = (birthDate: string, birthTime: string | null, timePrecision?: "exact" | "band" | "unknown") => ({
  birthDate,
  birthTime,
  calendar: "solar",
  gender: null,
  timePrecision,
});

describe("태어난 날 경계", () => {
  it("하루 끝은 다음 날 한국 자정이다(과거 시차 전환일은 24시간이 아니다)", () => {
    const hours = (date: string) => {
      const { start, endExclusive } = birthWindow(solar(date, null));
      return (endExclusive.getTime() - start.getTime()) / 3600000;
    };
    expect(hours("1995-05-05")).toBe(24);
    expect(hours("1988-05-08")).toBe(23);
    expect(hours("1988-10-09")).toBe(25);
  });

  it("시각을 적으면 그 순간 하나로, 시진이면 앞뒤 1시간으로 좁힌다", () => {
    const exact = birthWindow(solar("1995-05-05", "14:30", "exact"));
    expect(exact.endExclusive.getTime() - exact.start.getTime()).toBe(1);
    const band = birthWindow(solar("1995-05-05", "14:00", "band"));
    expect(band.endExclusive.getTime() - band.start.getTime()).toBe(2 * 3600000);
  });

  it("음력 생일도 한국 달력의 날로 바꿔 경계를 잡는다", () => {
    const { start, endExclusive } = birthWindow({ ...solar("1995-04-06", null), calendar: "lunar" });
    expect(start.toISOString()).toBe("1995-05-04T15:00:00.000Z");
    expect(endExclusive.toISOString()).toBe("1995-05-05T15:00:00.000Z");
  });
});

describe("별자리 오늘 풀이 모양", () => {
  it("시각이 정확하면 timeKnown 이 참이고 해·달은 한 별자리씩이다", () => {
    const result = starDailyResult(solar("1995-05-05", "14:30", "exact"), "2026-11-19");
    expect(result.timeKnown).toBe(true);
    expect(result.signs.sun).toEqual(["taurus"]);
    expect(result.signs.moon).toHaveLength(1);
    expect(result.natal).toHaveLength(10);
  });

  it("시각을 모르면 timeKnown 이 거짓이고 하루 안의 해 경계를 모두 돌려준다", () => {
    const result = starDailyResult(solar("1995-05-21", null), "2026-11-19");
    expect(result.timeKnown).toBe(false);
    expect(result.signs.sun.length).toBeGreaterThanOrEqual(1);
    for (const key of ["overall", "love", "people", "money", "work"] as const)
      expect(result.stars[key]).toBeGreaterThanOrEqual(1);
  });

  it("해가 별자리를 넘는 날은 시각 모름이면 둘, 시각을 적으면 하나다", () => {
    const unknown = starDailyResult(solar("1995-05-21", null), "2026-11-19");
    const before = starDailyResult(solar("1995-05-21", "00:05", "exact"), "2026-11-19");
    const after = starDailyResult(solar("1995-05-21", "23:55", "exact"), "2026-11-19");
    expect(unknown.signs.sun).toEqual(["taurus", "gemini"]);
    expect(before.signs.sun).toEqual(["taurus"]);
    expect(after.signs.sun).toEqual(["gemini"]);
  });
});

describe("태어난 곳 반영(K-991aa3)", () => {
  // chemi_read_profile 이 돌려주는 꼴(birthLat·birthLon·birthTz)로 장소를 붙인다.
  const born = (place: string, birthTime: string | null, timePrecision: "exact" | "band" | "unknown" = "exact") => {
    const p = birthPlaceByName(place)!;
    return { ...solar("1998-04-20", birthTime, timePrecision), birthLat: p.lat, birthLon: p.lon, birthTz: p.tz };
  };

  it("같은 생일·시각이라도 서울·부산·뉴욕은 상승궁이 다르다", () => {
    // 07:25 는 부산(동쪽 2도)만 쌍둥이자리로 넘어간 때, 07:30 은 뉴욕(현지 시각, 서머타임)만 아직 황소자리인 때다.
    expect(starDailyResult(born("서울특별시", "07:25"), "2026-12-27").ascendant).toBe("taurus");
    expect(starDailyResult(born("부산광역시", "07:25"), "2026-12-27").ascendant).toBe("gemini");
    expect(starDailyResult(born("서울특별시", "07:30"), "2026-12-27").ascendant).toBe("gemini");
    expect(starDailyResult(born("뉴욕", "07:30"), "2026-12-27").ascendant).toBe("taurus");
  });

  it("뉴욕에서 태어나면 그 순간을 뉴욕 시각으로 잡는다", () => {
    const { start } = birthWindow(born("뉴욕", "07:30"));
    expect(start.toISOString()).toBe("1998-04-20T11:30:00.000Z");
    expect(birthWindow(born("서울특별시", "07:30")).start.toISOString()).toBe("1998-04-19T22:30:00.000Z");
  });

  it("태어난 곳을 모르면 시각이 정확해도 상승궁은 모름(null)이다", () => {
    const unknownPlace = starDailyResult(solar("1998-04-20", "07:25", "exact"), "2026-12-27");
    expect(unknownPlace.ascendant).toBeNull();
    expect(unknownPlace.timeKnown).toBe(true);
    expect(starDailyResult({ ...solar("1998-04-20", "07:25", "exact"), birthLat: null, birthLon: null, birthTz: null }, "2026-12-27").ascendant).toBeNull();
  });

  it("시간을 모르거나 시진만 알면 태어난 곳이 있어도 상승궁은 모름이다", () => {
    expect(starDailyResult(born("서울특별시", null, "unknown"), "2026-12-27").ascendant).toBeNull();
    expect(starDailyResult(born("서울특별시", "07:00", "band"), "2026-12-27").ascendant).toBeNull();
  });

  it("목록 밖 이름은 좌표가 없다", () => {
    expect(birthPlaceByName("우리 동네")).toBeNull();
    expect(birthPlaceByName(null)).toBeNull();
    expect(birthPlaceByName(" 부산광역시 ")?.code).toBe("kr:26");
  });
});

describe("구형 저장분({natal, sky}) 호환", () => {
  const legacy = {
    readingId: "5f1b0c1e-0000-4000-8000-000000000001",
    content: "star",
    kind: "daily",
    kstDate: "2026-11-19",
    result: { natal: [], sky: [] },
    styled: null,
  };
  const call = async (saved: unknown, op: "detail" | "createReading", saju = false) => {
    vi.stubEnv("CHEMI_TAB", "true");
    const rpc = vi.fn(async (name: string) => {
      if (name === "chemi_reading_detail") return saved;
      if (name === "chemi_reading_context") return { day: "2026-11-19", saved };
      if (name === "chemi_read_profile")
        return { birth: solar("1995-05-05", "14:30", "exact"), partners: [] };
      throw Error(`unexpected ${name}`);
    });
    vi.doMock("@/server/fanpage/dependencies", () => ({
      createFanpageDependencies: () => ({ authorize: async () => ({ appUserId: "u" }), rpc }),
    }));
    vi.resetModules();
    const routes = await import("./routes");
    const request =
      op === "detail"
        ? new Request("http://x/api/chemi/readings/r?c=dosa", { headers: { authorization: "Bearer t" } })
        : new Request("http://x/api/chemi/readings", {
            method: "POST",
            headers: { authorization: "Bearer t" },
            body: JSON.stringify({ content: saju ? "saju" : "star", kind: saju ? "first" : "daily", character: "dosa" }),
          });
    return (await routes.rewardRoute(op, request, "5f1b0c1e-0000-4000-8000-000000000001")).json();
  };

  it.each(["detail", "createReading"] as const)("%s 는 별점이 있는 새 모양으로 올려 준다", async (op) => {
    const body = await call(legacy, op);
    expect(body.kstDate).toBe("2026-11-19");
    expect(body.result.stars.overall).toBeGreaterThanOrEqual(1);
    expect(body.result.natal).toHaveLength(10);
  });

  it.each(["detail", "createReading"] as const)("%s 는 저장 후 기존 사주의 시주를 연다", async (op) => {
    const saved = { ...legacy, content: "saju", kind: "first", result: { pillars: { hour: null }, timeKnown: false } };
    const body = await call(saved, op, true);
    expect(body.readingId).toBe(saved.readingId);
    expect(body.result.timeKnown).toBe(true);
    expect(body.result.pillars.hour).toBeTruthy();
  });

  it("이미 새 모양인 저장분은 그대로 둔다", async () => {
    const fresh = { ...legacy, result: { natal: [], stars: { overall: 3 } } };
    expect((await call(fresh, "detail")).result).toEqual(fresh.result);
  });

  it("rewardRoute 는 내보낸 그대로 있다", () => expect(typeof rewardRoute).toBe("function"));
});

describe("오늘 결과 뒤에 고친 생일 정보(POSTSHIP P2)", () => {
  const seoul = birthPlaceByName("서울특별시")!;
  const busan = birthPlaceByName("부산광역시")!;
  const newYork = birthPlaceByName("뉴욕")!;
  const at = (place: typeof seoul | null, birthTime: string | null, birthDate = "1995-05-05") => ({
    ...solar(birthDate, birthTime, birthTime ? "exact" : "unknown"),
    birthLat: place?.lat ?? null, birthLon: place?.lon ?? null, birthTz: place?.tz ?? null,
  });
  const day = "2026-12-28";
  // jsonb 는 객체 키를 길이·글자 순으로 바꿔 돌려준다. 저장소에서 읽은 꼴을 흉내 내 키 순서를 뒤집는다.
  const reorder = (value: unknown): unknown => Array.isArray(value) ? value.map(reorder)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reorder(v)])) : value;
  const saved = (birth: ReturnType<typeof at>) => ({
    readingId: "5f1b0c1e-0000-4000-8000-000000000003", content: "star", kind: "daily", kstDate: day, result: reorder(JSON.parse(JSON.stringify(starDailyResult(birth, day)))),
  });
  const read = async (savedWith: ReturnType<typeof at>, now: ReturnType<typeof at>, op: "detail" | "createReading" = "detail", strip?: (result: Record<string, unknown>) => Record<string, unknown>) => {
    vi.stubEnv("CHEMI_TAB", "true");
    const rpc = vi.fn(async (name: string) => {
      const row = () => { const value = saved(savedWith); return strip ? { ...value, result: strip(value.result as Record<string, unknown>) } : value; };
      if (name === "chemi_reading_detail") return row();
      if (name === "chemi_reading_context") return { day, saved: row() };
      if (name === "chemi_read_profile") return { birth: now, partners: [] };
      throw Error(`unexpected ${name}`);
    });
    vi.doMock("@/server/fanpage/dependencies", () => ({
      createFanpageDependencies: () => ({ authorize: async () => ({ appUserId: "u" }), rpc }),
    }));
    vi.resetModules();
    const routes = await import("./routes");
    const request = op === "detail"
      ? new Request("http://x/api/chemi/readings/r?c=dosa", { headers: { authorization: "Bearer t" } })
      : new Request("http://x/api/chemi/readings", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ content: "star", kind: "daily", character: "dosa" }) });
    return (await routes.rewardRoute(op, request, "5f1b0c1e-0000-4000-8000-000000000003")).json();
  };

  it("고치지 않았으면 표시가 없고 결과는 저장된 그대로다", async () => {
    const body = await read(at(seoul, "14:30"), at(seoul, "14:30"));
    expect(body.birthChange).toBeUndefined();
    expect(body.result).toEqual(JSON.parse(JSON.stringify(starDailyResult(at(seoul, "14:30"), day))));
  });

  it.each(["detail", "createReading"] as const)("%s: 태어난 곳만 바꾸면 place, 결과는 오늘 것 그대로", async (op) => {
    const body = await read(at(seoul, "14:30"), at(newYork, "14:30"), op);
    expect(body.birthChange).toBe("place");
    expect(body.result).toEqual(JSON.parse(JSON.stringify(starDailyResult(at(seoul, "14:30"), day))));
  });

  it("같은 시간대 안(서울→부산)에서 바꿔도 상승궁은 같지만 하우스가 달라 별점·이유가 바뀌므로 place 다", async () => {
    expect(starDailyResult(at(busan, "14:30"), day).ascendant).toBe(starDailyResult(at(seoul, "14:30"), day).ascendant);
    expect((await read(at(seoul, "14:30"), at(busan, "14:30"))).birthChange).toBe("place");
  });

  it("비어 있던 태어난 곳을 처음 넣어도 place 다(한국 시각 그대로)", async () => {
    expect((await read(at(null, "14:30"), at(seoul, "14:30"))).birthChange).toBe("place");
  });

  it("시각만 바꾸면 time, 모름으로 바꿔도 time", async () => {
    expect((await read(at(seoul, "14:30"), at(seoul, "09:10"))).birthChange).toBe("time");
    expect((await read(at(seoul, "14:30"), at(seoul, null))).birthChange).toBe("time");
  });

  it("생일을 바꾸면 birth", async () => {
    expect((await read(at(seoul, "14:30"), at(seoul, "14:30", "1995-05-09"))).birthChange).toBe("birth");
  });

  it("생일을 하루만 고쳐 태양이 1도 안으로 움직여도 birth 다(저장해 둔 생년월일과 직접 비교)", async () => {
    const before = starDailyResult(at(seoul, "14:30", "1995-07-05"), day).natal[0]!.longitude;
    const after = starDailyResult(at(seoul, "14:30", "1995-07-06"), day).natal[0]!.longitude;
    expect(Math.abs(after - before)).toBeLessThan(1);
    expect((await read(at(seoul, "14:30", "1995-07-05"), at(seoul, "14:30", "1995-07-06"))).birthChange).toBe("birth");
    expect((await read(at(seoul, "14:30", "1995-07-06"), at(seoul, "14:30", "1995-07-05"))).birthChange).toBe("birth");
  });

  it("생년월일 글자는 같고 달력만 음력으로 바꿔도 birth 다", async () => {
    expect((await read(at(seoul, "14:30"), { ...at(seoul, "14:30"), calendar: "lunar" })).birthChange).toBe("birth");
  });

  it("생년월일은 같고 시각만 다르면 time 이고, 생년월일이 적히지 않은 어제 저장분은 태양 1도로 가른다", async () => {
    expect((await read(at(seoul, "00:10", "1995-07-05"), at(seoul, "23:50", "1995-07-05"))).birthChange).toBe("time");
    const legacy = (savedWith: ReturnType<typeof at>, now: ReturnType<typeof at>) =>
      read(savedWith, now, "detail", ({ birthDate: _d, birthCalendar: _c, ...rest }) => rest);
    expect((await legacy(at(seoul, "14:30", "1995-07-05"), at(seoul, "09:10", "1995-07-05"))).birthChange).toBe("time");
  });

  it("시간대가 다른 해외 도시끼리 바꾸면 그 순간이 달라져 time 으로 본다(알려진 한계)", async () => {
    expect((await read(at(newYork, "14:30"), at(birthPlaceByName("런던") ?? seoul, "14:30"))).birthChange).toBe("time");
  });
});
