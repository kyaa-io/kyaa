import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error 순수 JS 모듈
import { ROOT, captureCommands, checkMap, discoverRoutes, findScreens, isMoveHandler, loadMap, renderMarkdown, routeOf, selectorProblem } from "../scripts/feature-map.mjs";

type Screen = { id: string; route: string; file: string; access: string };
const map = loadMap();
const byId = (id: string): Screen => map.screens.find((screen: Screen) => screen.id === id);

describe("FEATURE-MAP-1129 화면 지도", () => {
  it("지도의 주소·파일·선택자가 실제 화면과 같다(새 화면이 지도에 없으면 여기서 실패한다)", () => {
    expect(checkMap(map)).toEqual([]);
  });

  it("사용자 화면은 모두 지도에 있고 관리자 화면은 지도에 없다", () => {
    const { user, admin } = discoverRoutes();
    expect(user.length).toBeGreaterThan(100);
    expect(admin.length).toBeGreaterThan(10);
    const pages = map.screens.filter((screen: Screen) => !isMoveHandler(screen.file));
    expect(new Set(pages.map((screen: Screen) => screen.route))).toEqual(new Set(user.map((item: Screen) => item.route)));
  });

  it("옛 주소 이동은 route.ts 로도 지도에 둘 수 있고, 그 파일이 없거나 이동이 아니면 잡는다", () => {
    const moves = map.screens.filter((screen: Screen) => isMoveHandler(screen.file));
    expect(moves.map((screen: Screen) => screen.route)).toContain("/rankings");
    expect(moves.every((screen: Screen) => screen.access === "redirect")).toBe(true);
    const swap = (change: Partial<Screen>) => ({ ...map, screens: map.screens.map((screen: Screen) => (screen.id === "rankings" ? { ...screen, ...change } : screen)) });
    expect(checkMap(swap({ file: "apps/web/app/rankings/missing/route.ts" })).join("\n")).toContain("지도에는 있는데 화면이 없다: /rankings");
    expect(checkMap(swap({ access: "public" })).join("\n")).toContain("지도에는 있는데 화면이 없다: /rankings");
  });

  it("docs/feature-map.md 는 지도 JSON 에서 만든 그대로다", () => {
    expect(readFileSync(join(ROOT, "docs/feature-map.md"), "utf8")).toBe(renderMarkdown(map));
  });

  it("지도에 없는 화면과 없어진 화면을 검사가 잡는다", () => {
    const withoutNotices = { ...map, screens: map.screens.filter((screen: Screen) => screen.route !== "/notices") };
    expect(checkMap(withoutNotices).join("\n")).toContain("지도에 없는 화면: /notices");
    const extra = { ...map, screens: [...map.screens, { ...map.screens[0], id: "ghost", route: "/ghost-screen", example: "/ghost-screen" }] };
    expect(checkMap(extra).join("\n")).toContain("지도에는 있는데 화면이 없다: /ghost-screen");
  });

  it("없는 구역 선택자와 잘못된 상태 방법을 잡는다", () => {
    expect(selectorProblem('[data-testid="no-such-testid-zzz"]', 'data-testid="home-screen"')).toContain("소스에 없다");
    expect(selectorProblem('[data-testid="home-screen"]', 'data-testid="home-screen"')).toBeNull();
    expect(selectorProblem("#a", 'id="a"')).toBeNull();
    expect(selectorProblem(".class", "")).toContain("알 수 없는");
    const broken = { ...map, screens: [{ ...map.screens[0], states: [{ id: "x", ko: "x", recipe: "nope" }] }, ...map.screens.slice(1)] };
    expect(checkMap(broken).join("\n")).toContain('recipe "nope"');
  });

  it("(page) 같은 묶음 폴더는 주소에 넣지 않고 병렬 모달 자리는 남긴다", () => {
    expect(routeOf("apps/web/app/[slug]/(page)/page.tsx")).toBe("/[slug]");
    expect(routeOf("apps/web/app/page.tsx")).toBe("/");
    expect(routeOf("apps/web/app/@modal/(.)login/page.tsx")).toBe("/@modal/(.)login");
  });

  it("주소와 보이는 글자로 화면을 찾는다", () => {
    expect(findScreens(map, "https://dev.kyaa.io/benefits?locale=ko")[0].screen.id).toBe("benefits");
    expect(findScreens(map, "/elina?tab=board")[0].screen.id).toBe("slug");
    expect(findScreens(map, "/notices/some-notice")[0].screen.id).toBe("notices-slug");
    expect(findScreens(map, "럭키드로우")[0].screen.id).toBe("benefits");
    expect(findScreens(map, "존재하지않는글자zzz")).toEqual([]);
  });

  it("캡처 명령은 상태·폭마다 나오고 이동·모달 화면은 비어 있다", () => {
    const commands = captureCommands(map, byId("home"), { port: 3420, out: "/tmp/out" });
    expect(commands.map((item: { state: string; width: string }) => `${item.state}-${item.width}`)).toEqual(["guest-390", "guest-1440", "member-390", "member-1440"]);
    expect(commands[2].command).toContain("local-login --port 3420 --account fan-gold --path '/?locale=ko' --viewport 390x844");
    expect(commands[0].command).toContain("devshot.py --guest");
    expect(captureCommands(map, byId("rankings"))).toEqual([]);
  });

  it("주요 화면은 구역 선택자를 하나 이상 가진다", () => {
    for (const id of ["home", "benefits", "my", "chemi", "events", "passports"]) expect((byId(id) as Screen & { sections?: unknown[] }).sections?.length).toBeGreaterThan(0);
  });
});
