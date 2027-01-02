import {afterEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("next/server",()=>({after:vi.fn()}));
const mock=vi.hoisted(()=>({provider:"cognito",config:{issuer:"https://cognito-idp.ap-northeast-2.amazonaws.com/ap-northeast-2_pool",clientId:"client",domain:"https://pool.auth.ap-northeast-2.amazoncognito.com",redirectUri:"https://kyaa.io/api/auth/cognito/callback",logoutUri:"https://kyaa.io/login",origin:"https://kyaa.io",cookieSecret:Buffer.alloc(32,7).toString("base64")},verify:vi.fn(),tokenRequest:vi.fn(),writeSession:vi.fn(),signIn:vi.fn(),member:vi.fn(),rpc:vi.fn(),kakao:false}));
vi.mock("./config",()=>({cognitoConfig:()=>mock.config,cognitoCleanupConfig:()=>mock.config,emailCognitoConfig:()=>mock.config}));
vi.mock("../../config/env",()=>({loadServerEnv:()=>({AUTH_PROVIDER:mock.provider,NEXT_PUBLIC_APP_URL:mock.config.origin,GIWA_CHAIN_ID:91342,COGNITO_KAKAO_ENABLED:mock.kakao})}));
vi.mock("./verifier",async original=>({...await original<typeof import("./verifier")>(),createCognitoVerifier:()=>mock.verify}));
vi.mock("./identity-repository",()=>({identityDatabase:()=>({rpc:mock.rpc})}));
vi.mock("./kyaa-identity",async original=>({...await original<typeof import("./kyaa-identity")>(),signInKyaaMember:mock.signIn,resolveKyaaMember:mock.member}));
vi.mock("./browser-session",async original=>({...await original<typeof import("./browser-session")>(),tokenRequest:mock.tokenRequest,writeSession:mock.writeSession}));
const accessJwt=(claims:Record<string,unknown>)=>`${Buffer.from(JSON.stringify({alg:"RS256"})).toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
import{start,callback,session,logout}from"./browser-routes";
import{CognitoKeysUnavailable}from"./verifier";
import{seal,FLOW_COOKIE,SESSION_COOKIE,unseal,digest}from"./browser-session";
afterEach(()=>{mock.provider="cognito";mock.kakao=false;vi.clearAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("creates S256 PKCE, state and nonce in an encrypted HttpOnly flow cookie",async()=>{
 const response=await start(new Request("https://kyaa.io/api/auth/cognito/start?provider=google&returnTo=%2Fpassport"));
 expect(response.status).toBe(303);const url=new URL(response.headers.get("location")!);
 expect(url.origin).toBe(mock.config.domain);expect(url.searchParams.get("code_challenge_method")).toBe("S256");
 const raw=response.headers.get("set-cookie")!;expect(raw).toContain("HttpOnly; Secure; SameSite=Lax");
 const flow=unseal(raw.split(";")[0].split("=")[1],mock.config.cookieSecret) as {state:string;nonce:string;verifier:string};
 expect(flow.state).toBe(url.searchParams.get("state"));expect(flow.nonce).toBe(url.searchParams.get("nonce"));expect(flow.verifier).toHaveLength(43);
 expect(url.searchParams.has("code_verifier")).toBe(false);
});
it("moves an approved www alias to the canonical auth origin before setting the host-only flow cookie",async()=>{
 vi.stubEnv("HOSTING_PROVIDER","aws");
 const response=await start(new Request("https://origin.kyaa.io/api/auth/cognito/start?provider=google&returnTo=%2Fpassport&locale=ja",{headers:{"x-forwarded-host":"www.kyaa.io","x-forwarded-proto":"https","sec-fetch-site":"same-origin"}}));
 expect(response.status).toBe(303);expect(response.headers.get("location")).toBe("https://kyaa.io/api/auth/cognito/start?provider=google&returnTo=%2Fpassport&locale=ja");
 expect(response.headers.has("set-cookie")).toBe(false);expect(mock.tokenRequest).not.toHaveBeenCalled();
 const rejected=await start(new Request("https://attacker.test/api/auth/cognito/start?provider=google"));
 expect(rejected.status).toBe(503);expect(rejected.headers.has("set-cookie")).toBe(false);
});
it("rejects state replay, duplicate code and a different callback origin before provider exchange",async()=>{
 const cookie=`${FLOW_COOKIE}=${seal({state:"state",verifier:"verifier",nonce:"nonce",expiresAt:Date.now()+60000,returnTo:"/passport"},mock.config.cookieSecret)}`;
 for(const url of ["https://kyaa.io/api/auth/cognito/callback?code=x&state=wrong","https://kyaa.io/api/auth/cognito/callback?code=x&code=y&state=state","https://attacker.test/api/auth/cognito/callback?code=x&state=state"]){
  const response=await callback(new Request(url,{headers:{cookie}}));
  expect(response.status).toBe(303);
  // An unvalidated flow keeps no return path: only the generic failure reason.
  expect(response.headers.get("location")).toBe("https://kyaa.io/login?authError=callback_failed");
  expect(response.headers.get("set-cookie")).not.toContain(`${SESSION_COOKIE}=`);
 }
 expect(mock.tokenRequest).not.toHaveBeenCalled();
});
it("returns a cancelled provider screen to the login page with its validated return path",async()=>{
 const cookie=`${FLOW_COOKIE}=${seal({state:"state",verifier:"verifier",nonce:"nonce",expiresAt:Date.now()+60000,returnTo:"/passport",locale:"ja"},mock.config.cookieSecret)}`;
 const response=await callback(new Request("https://kyaa.io/api/auth/cognito/callback?code=x&state=state&error=access_denied",{headers:{cookie}}));
 expect(response.status).toBe(303);
 expect(response.headers.get("location")).toBe("https://kyaa.io/login?returnTo=%2Fpassport&locale=ja&authError=callback_failed");
 expect(mock.tokenRequest).not.toHaveBeenCalled();
});
it("validates ID nonce, links or creates the member on the server and returns to login without tokens in the URL",async()=>{
 vi.stubEnv("HOSTING_PROVIDER","aws");
 mock.tokenRequest.mockResolvedValue({access_token:"secret-access",id_token:"secret-id",refresh_token:"secret-refresh",expires_in:600});
 const identity={issuer:mock.config.issuer,subject:"subject",email:"fan@example.test",tokenId:"id",provider:{name:"google",issuer:"https://accounts.google.com",subject:"g-1"}};
 mock.verify.mockResolvedValue(identity);
 mock.signIn.mockResolvedValue({appUserId:"00000000-0000-4000-8000-000000000001",identityKey:"did:privy:old"});
 const cookie=`${FLOW_COOKIE}=${seal({state:"state",verifier:"verifier",nonce:"nonce",expiresAt:Date.now()+60000,returnTo:"/passport"},mock.config.cookieSecret)}`;
 const response=await callback(new Request("https://origin-alb.test/api/auth/cognito/callback?code=one-time-code&state=state",{headers:{cookie,"x-forwarded-host":"kyaa.io","x-forwarded-proto":"https"}}));
 expect(response.status).toBe(303);expect(response.headers.get("location")).toBe("https://kyaa.io/login?returnTo=%2Fpassport&locale=ko");
 expect(mock.verify).toHaveBeenCalledWith("secret-id","id","nonce");
 expect(mock.signIn).toHaveBeenCalledWith(identity);
 expect(response.headers.get("set-cookie")).not.toContain("secret-");expect(response.headers.get("location")).not.toContain("secret-");
 expect(response.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=`);expect(response.headers.get("set-cookie")).toContain(`Max-Age=${30*86400}`);
 expect(mock.writeSession).toHaveBeenCalledWith(expect.any(String),expect.objectContaining({subject:"subject",refreshToken:"secret-refresh"}),mock.config);
});
it.each(["email_in_use","inactive","ambiguous"] as const)("creates no session and explains a blocked sign-in (%s)",async reason=>{
 mock.tokenRequest.mockResolvedValue({access_token:"access",id_token:"id",refresh_token:"refresh",expires_in:600});
 mock.verify.mockResolvedValue({issuer:mock.config.issuer,subject:"subject",email:"fan@example.test",tokenId:"id"});
 const {SignInBlockedError}=await import("./kyaa-identity");
 mock.signIn.mockRejectedValue(new SignInBlockedError(reason));
 const cookie=`${FLOW_COOKIE}=${seal({state:"state",verifier:"verifier",nonce:"nonce",expiresAt:Date.now()+60000,returnTo:"/passport"},mock.config.cookieSecret)}`;
 const response=await callback(new Request("https://kyaa.io/api/auth/cognito/callback?code=code&state=state",{headers:{cookie}}));
 expect(response.status).toBe(303);
 expect(response.headers.get("location")).toBe(`https://kyaa.io/login?returnTo=%2Fpassport&locale=ko&authError=${reason}`);
 expect(response.headers.get("set-cookie")).not.toContain(`${SESSION_COOKIE}=`);
 expect(mock.writeSession).not.toHaveBeenCalled();
});

it("brings a sign-in started from the 케미 mission row back to the login page with the row's return path",async()=>{
 // The row sends a signed-out fan to /login?returnTo=/chemi?locale=<locale>; the login page hands the same value to start.
 for(const locale of ["ko","en","mn"]){
  const returnTo=`/chemi?locale=${locale}`;
  const started=await start(new Request(`https://kyaa.io/api/auth/cognito/start?${new URLSearchParams({provider:"google",returnTo,locale})}`));
  expect(started.status).toBe(303);
  const flowCookie=started.headers.get("set-cookie")!.split(";")[0],state=new URL(started.headers.get("location")!).searchParams.get("state")!;
  mock.tokenRequest.mockResolvedValue({access_token:"secret-access",id_token:"secret-id",refresh_token:"secret-refresh",expires_in:600});
  mock.verify.mockResolvedValue({issuer:mock.config.issuer,subject:"subject",email:"fan@example.test",tokenId:"id",provider:{name:"google",issuer:"https://accounts.google.com",subject:"g-1"}});
  mock.signIn.mockResolvedValue({appUserId:"00000000-0000-4000-8000-000000000001",identityKey:"did:privy:old"});
  const finished=await callback(new Request(`https://kyaa.io/api/auth/cognito/callback?code=one-time-code&state=${state}`,{headers:{cookie:flowCookie}}));
  expect(finished.status).toBe(303);
  expect(finished.headers.get("location")).toBe(`https://kyaa.io/login?${new URLSearchParams({returnTo,locale})}`);
  expect(finished.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=`);
 }
});
it("starts Kakao only when Cognito Kakao login is enabled",async()=>{
 expect((await start(new Request("https://kyaa.io/api/auth/cognito/start?provider=kakao"))).status).toBe(401);
 mock.kakao=true;
 const response=await start(new Request("https://kyaa.io/api/auth/cognito/start?provider=kakao"));
 expect(response.status).toBe(303);expect(new URL(response.headers.get("location")!).searchParams.get("identity_provider")).toBe("Kakao");
});
it("asks Google for the account picker on every start and leaves Apple unchanged", async () => {
 const google=new URL((await start(new Request("https://kyaa.io/api/auth/cognito/start?provider=google"))).headers.get("location")!);
 expect(google.searchParams.get("identity_provider")).toBe("Google");
 expect(google.searchParams.get("prompt")).toBe("select_account");
 expect(google.searchParams.has("login_hint")).toBe(false);
 const apple=new URL((await start(new Request("https://kyaa.io/api/auth/cognito/start?provider=apple"))).headers.get("location")!);
 expect(apple.searchParams.has("prompt")).toBe(false);
});
it("starts authorization while global legacy inventory is incomplete", async () => {
 mock.rpc.mockResolvedValue({data:false,error:null});
 const response=await start(new Request("https://kyaa.io/api/auth/cognito/start?provider=apple"));
 expect(response.status).toBe(303);
 expect(new URL(response.headers.get("location")!).searchParams.get("identity_provider")).toBe("SignInWithApple");
 expect(mock.rpc).not.toHaveBeenCalled();
});
it("keeps the callback closed and returns to login when member storage or issuance fails", async () => {
 mock.tokenRequest.mockResolvedValue({access_token:"access",id_token:"id",refresh_token:"refresh",expires_in:600});
 mock.verify.mockResolvedValue({issuer:mock.config.issuer,subject:"subject",email:"fan@example.test",tokenId:"id"});
 mock.signIn.mockRejectedValue(new Error("Identity service unavailable"));
 const cookie=`${FLOW_COOKIE}=${seal({state:"state",verifier:"verifier",nonce:"nonce",expiresAt:Date.now()+60000,returnTo:"/passport"},mock.config.cookieSecret)}`;
 const response=await callback(new Request("https://kyaa.io/api/auth/cognito/callback?code=code&state=state",{headers:{cookie}}));
 expect(response.status).toBe(303);
 expect(response.headers.get("location")).toBe("https://kyaa.io/login?returnTo=%2Fpassport&locale=ko&authError=callback_failed");
 expect(response.headers.get("set-cookie")).not.toContain(`${SESSION_COOKIE}=`);
 expect(mock.signIn).toHaveBeenCalledOnce();
 expect(mock.writeSession).not.toHaveBeenCalled();
});
it("retires old social entry points with only sanitized login context",async()=>{
 mock.provider="privy";
 for(const returnTo of ["/passport?tab=stamps","https://evil.test","//evil.test","/auth/cognito/link?returnTo=/passport","/api/auth/cognito/start"]){
  const response=await start(new Request(`https://kyaa.io/api/auth/cognito/start?provider=google&returnTo=${encodeURIComponent(returnTo)}&locale=ja&code=secret&state=secret`));
  expect(response.status).toBe(303);
  const target=new URL(response.headers.get("location")!);
  expect(target.origin+target.pathname).toBe("https://kyaa.io/login");
  expect(target.searchParams.get("returnTo")).toBe(returnTo.startsWith("/passport")?returnTo:"/");
  expect(target.searchParams.get("locale")).toBe("ja");
  expect(target.searchParams.has("code")).toBe(false);expect(target.searchParams.has("state")).toBe(false);
  expect(response.headers.get("set-cookie")).toContain(`${FLOW_COOKIE}=; Path=/; Max-Age=0`);
 }
 expect(mock.tokenRequest).not.toHaveBeenCalled();
});
it("retires callbacks without exchanging a code and trusts only a valid matching encrypted flow",async()=>{
 mock.provider="privy";
 const flow={state:"state",verifier:"verifier",nonce:"nonce",expiresAt:Date.now()+60000,returnTo:"/passport",locale:"ja"};
 for(const [value,state,expected] of [
  [seal(flow,mock.config.cookieSecret),"state","https://kyaa.io/login?returnTo=%2Fpassport&locale=ja"],
  [seal({...flow,returnTo:"https://evil.test"},mock.config.cookieSecret),"state","https://kyaa.io/login?returnTo=%2F&locale=ja"],
  [seal({...flow,returnTo:"/auth/cognito/link"},mock.config.cookieSecret),"state","https://kyaa.io/login?returnTo=%2F&locale=ja"],
  [seal({...flow,expiresAt:0},mock.config.cookieSecret),"state","https://kyaa.io/login"],
  [seal(flow,mock.config.cookieSecret),"wrong","https://kyaa.io/login"],
  ["tampered","state","https://kyaa.io/login"],
  ["","state","https://kyaa.io/login"],
 ] as const){
  const response=await callback(new Request(`https://kyaa.io/api/auth/cognito/callback?code=secret&state=${state}`,{headers:{cookie:`${FLOW_COOKIE}=${value}`}}));
  expect(response.status).toBe(303);expect(response.headers.get("location")).toBe(expected);
  expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
 }
 expect(mock.tokenRequest).not.toHaveBeenCalled();expect(mock.verify).not.toHaveBeenCalled();expect(mock.writeSession).not.toHaveBeenCalled();
});
it("does not retain callback context from foreign origins, duplicate states or OAuth errors",async()=>{
 mock.provider="privy";
 const cookie=`${FLOW_COOKIE}=${seal({state:"state",verifier:"v",nonce:"n",expiresAt:Date.now()+60000,returnTo:"/passport",locale:"ja"},mock.config.cookieSecret)}`;
 for(const url of ["https://evil.test/api/auth/cognito/callback?state=state","https://kyaa.io/api/auth/cognito/callback?state=state&state=state","https://kyaa.io/api/auth/cognito/callback?state=state&error=access_denied"]){
  const response=await callback(new Request(url,{headers:{cookie}}));
  expect(response.headers.get("location")).toBe("https://kyaa.io/login");
 }
 expect(mock.tokenRequest).not.toHaveBeenCalled();
});
it("returns JSON 401 for retired sessions",async()=>{
 mock.provider="privy";
 const response=await session(new Request("https://kyaa.io/api/auth/cognito/session"));
 expect(response.status).toBe(401);expect(await response.json()).toEqual({error:{code:"AUTHENTICATION_REQUIRED"}});expect(response.headers.has("location")).toBe(false);
 expect(mock.verify).not.toHaveBeenCalled();expect(mock.rpc).not.toHaveBeenCalled();
});
const logoutRequest=(cookie=true,origin="https://kyaa.io")=>new Request("https://kyaa.io/api/auth/cognito/logout",{method:"POST",headers:{origin,...(cookie?{cookie:`${SESSION_COOKIE}=${"a".repeat(43)}`}:{})}});
function oldSession(){
 return seal({accessToken:accessJwt({sub:"old-subject",origin_jti:"origin-old",jti:"jti-old"}),idToken:"old-id",refreshToken:"old-refresh",subject:"old-subject",expiresAt:0,sessionExpiresAt:Date.now()+60000},mock.config.cookieSecret);
}
it.each(["privy","cognito"])("commits local logout and clears its cookie without waiting for remote revoke under %s",async provider=>{
 mock.provider=provider;
 mock.rpc.mockImplementation(async(name:string)=>({data:name==="read_cognito_browser_session"?oldSession():null,error:null}));
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 const response=await logout(logoutRequest());
 expect(response.status).toBe(200);expect(fetcher).not.toHaveBeenCalled();
 expect(mock.rpc.mock.calls.map(([name])=>name)).toEqual(["read_cognito_browser_session","logout_cognito_browser_session"]);
 expect(mock.rpc).toHaveBeenCalledWith("logout_cognito_browser_session",expect.objectContaining({p_token_hash:digest("a".repeat(43)),p_token_ids:["origin-old","jti-old"],p_client_id:"client",p_encrypted_refresh_token:expect.any(String)}));
 expect(response.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=; Path=/; Max-Age=0`);
 expect(await response.json()).toEqual({logoutUrl:provider==="privy"?null:"https://pool.auth.ap-northeast-2.amazoncognito.com/logout?client_id=client&logout_uri=https%3A%2F%2Fkyaa.io%2Flogin"});
});
it.each(["read_cognito_browser_session","logout_cognito_browser_session"])("does not claim logout success on local storage failure at %s",async failure=>{
 mock.provider="privy";
 mock.rpc.mockImplementation(async(name:string)=>({data:name==="read_cognito_browser_session"?oldSession():null,error:name===failure?{message:"offline"}:null}));
 const response=await logout(logoutRequest());
 expect(response.status).toBe(503);expect(response.headers.has("set-cookie")).toBe(false);
});
it("requires same-origin logout before touching stale sessions",async()=>{
 mock.provider="privy";
 for(const origin of ["https://evil.test",""]){expect((await logout(logoutRequest(true,origin))).status).toBe(401);}
 const crossSite=logoutRequest();crossSite.headers.set("sec-fetch-site","cross-site");expect((await logout(crossSite)).status).toBe(401);
 expect(mock.rpc).not.toHaveBeenCalled();
});
it("finishes retired logout when its cookie or server session has already expired",async()=>{
 mock.provider="privy";mock.rpc.mockResolvedValue({data:null,error:null});
 for(const request of [logoutRequest(false),logoutRequest()]){
  const response=await logout(request);expect(response.status).toBe(200);expect(await response.json()).toEqual({logoutUrl:null});expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
 }
 mock.provider="cognito";expect((await logout(logoutRequest(false))).status).toBe(401);
});

it("logs only a callback failure stage, never provider error contents",async()=>{
 const log=vi.spyOn(console,"error").mockImplementation(()=>{});
 const flow=seal({state:"diagnostic",verifier:"v",nonce:"n",expiresAt:Date.now()+60000,returnTo:"/",locale:"ko"},mock.config.cookieSecret);
 mock.tokenRequest.mockRejectedValueOnce(new Error("private-token-and-account"));
 const response=await callback(new Request("https://kyaa.io/api/auth/cognito/callback?state=diagnostic&code=private-code",{headers:{cookie:`${FLOW_COOKIE}=${flow}`}}));
 expect(response.status).toBe(303);expect(log).toHaveBeenCalledExactlyOnceWith("COGNITO_CALLBACK_FAILED",{stage:"token"});
 expect(JSON.stringify(log.mock.calls)).not.toContain("private");log.mockRestore();
});

it.each(["503", "network", "timeout", "invalid_client", "invalid_grant"])("refresh %s preserves retryable sessions and removes only invalid grants",async failure=>{
 const key="r".repeat(43);
 const stored=seal({accessToken:accessJwt({origin_jti:"family",jti:"token"}),idToken:"id",refreshToken:"refresh",subject:"member",expiresAt:Date.now()-1000,sessionExpiresAt:Date.now()+600000},mock.config.cookieSecret);
 const rows=new Map([[digest(key),stored]]);
 mock.rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{
  if(name==="read_cognito_browser_session")return {data:rows.get(String(args.p_token_hash))??null};
  if(name==="logout_cognito_browser_session")rows.delete(String(args.p_token_hash));
  return {data:null};
 });
 vi.stubGlobal("fetch",vi.fn(async()=>{
  if(failure==="network")throw new TypeError("fetch failed");
  if(failure==="timeout")throw new DOMException("timed out","TimeoutError");
  return Response.json({error:failure},{status:failure==="503"?503:400});
 }));
 const response=await session(new Request("https://kyaa.io/api/auth/cognito/session",{headers:{cookie:`${SESSION_COOKIE}=${key}`}}));
 expect(response.status).toBe(failure==="invalid_grant"?401:503);
 expect(rows.has(digest(key))).toBe(failure!=="invalid_grant");
 if(failure!=="invalid_grant"){
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(mock.rpc.mock.calls.map(call=>call[0])).toEqual(["read_cognito_browser_session"]);
 }
});

function expiredSessionRows(key:string){
 const stored=seal({accessToken:accessJwt({origin_jti:"family",jti:"token"}),idToken:"id",refreshToken:"refresh",subject:"member",expiresAt:Date.now()-1000,sessionExpiresAt:Date.now()+600000},mock.config.cookieSecret);
 const rows=new Map([[digest(key),stored]]),calls:string[]=[];
 mock.rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{
  calls.push(name);
  if(name==="read_cognito_browser_session")return {data:rows.get(String(args.p_token_hash))??null};
  if(name==="write_cognito_browser_session")rows.set(String(args.p_token_hash),String(args.p_encrypted_session));
  if(name==="logout_cognito_browser_session")rows.delete(String(args.p_token_hash));
  return {data:null};
 });
 return {rows,calls};
}
const sessionRequest=(key:string)=>new Request("https://kyaa.io/api/auth/cognito/session",{headers:{cookie:`${SESSION_COOKIE}=${key}`}});
it("shares one refresh between sessions that expire at the same moment",async()=>{
 const key="c".repeat(43),{calls}=expiredSessionRows(key);
 vi.spyOn(console,"info").mockImplementation(()=>{});
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const fetcher=vi.fn(async()=>{await gate;return Response.json({access_token:accessJwt({origin_jti:"family",jti:"new"}),id_token:"new-id",refresh_token:"new-refresh",expires_in:900});});
 vi.stubGlobal("fetch",fetcher);
 mock.verify.mockResolvedValue({issuer:mock.config.issuer,subject:"member",email:"",tokenId:"family",tokenIds:["family"]});
 mock.member.mockResolvedValue({identityKey:"did:privy:member"});
 const pending=[1,2,3].map(()=>session(sessionRequest(key)));
 await vi.waitFor(()=>expect(calls.filter(name=>name==="read_cognito_browser_session")).toHaveLength(3));
 release();
 const responses=await Promise.all(pending);
 expect(responses.map(response=>response.status)).toEqual([200,200,200]);
 expect(fetcher).toHaveBeenCalledTimes(1);
 expect(calls.filter(name=>name==="write_cognito_browser_session")).toHaveLength(1);
 // Once finished, the shared entry is gone: a later expiry refreshes again.
 expect((await Promise.all(responses.map(response=>response.json()))).every(body=>body.userId==="did:privy:member")).toBe(true);
});
it("answers 503 and keeps the session when only the signing keys are unreachable",async()=>{
 const key="k".repeat(43),{rows,calls}=expiredSessionRows(key);
 vi.spyOn(console,"info").mockImplementation(()=>{});
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({access_token:accessJwt({jti:"new"}),id_token:"new-id",refresh_token:"new-refresh",expires_in:900})));
 mock.verify.mockRejectedValue(new CognitoKeysUnavailable());
 const response=await session(sessionRequest(key));
 expect(response.status).toBe(503);expect(await response.json()).toEqual({error:{code:"AUTH_UNAVAILABLE"}});
 expect(response.headers.has("set-cookie")).toBe(false);
 expect(rows.has(digest(key))).toBe(true);expect(calls).not.toContain("logout_cognito_browser_session");
});
