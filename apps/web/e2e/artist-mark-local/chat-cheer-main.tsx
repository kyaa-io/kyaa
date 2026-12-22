import { createRoot } from "react-dom/client";
import { GroupChatRoom } from "@/features/groups/ui/group-chat-room";
import { CheerComments } from "@/features/fanpage/ui/cheer-comments";
import { CheerReplies } from "@/features/fan-posts/ui/cheer-replies";
import "@/app/globals.css";
import "pretendard/dist/web/static/pretendard.css";
// 합성 fixture: 채팅방·응원 댓글·응원 답글 부품을 실제로 렌더하고 API 응답만 playwright가 대신한다. 운영 증거 아님.
const q = new URLSearchParams(location.search), view = q.get("view") ?? "chat";
const PID = "e9900000-0000-4000-8000-000000000001";
createRoot(document.getElementById("root")!).render(<main style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px" }}>
  {view === "chat" && <div style={{ height: 760 }}><GroupChatRoom pageId={PID} slug="elina" locale="ko" /></div>}
  {view === "cheer" && <CheerComments slug="elina" name="엘리나" locale="ko" />}
  {view === "replies" && <CheerReplies detail cheerId="e9900000-0000-4000-8000-000000000b01" slug="elina" locale="ko" returnTo="/elina" onChanged={() => {}} />}
</main>);
