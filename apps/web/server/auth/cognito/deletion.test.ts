import{TextEncoder as NodeTextEncoder}from"node:util";
import{beforeAll,beforeEach,expect,it,vi}from"vitest";
vi.mock("server-only",()=>({}));
const mock=vi.hoisted(()=>({send:vi.fn(),rpc:vi.fn(),verify:vi.fn(),env:{AUTH_PROVIDER:"privy",EMAIL_AUTH_PROVIDER:"cognito",COGNITO_USER_POOL_ID:"ap-northeast-2_social",COGNITO_EMAIL_USER_POOL_ID:"ap-northeast-2_email",COGNITO_EMAIL_CLIENT_ID:"email-client",NEXT_PUBLIC_APP_URL:"https://kyaa.io",AUTH_COOKIE_SECRET:Buffer.alloc(32,7).toString("base64"),SUPABASE_URL:"https://test.invalid",SUPABASE_SERVICE_ROLE_KEY:"test",PRIVY_APP_ID:"app",PRIVY_APP_SECRET:"test"}}));
vi.mock("../../config/env",()=>({loadServerEnv:()=>mock.env}));
vi.mock("./identity-repository",()=>({identityDatabase:()=>({rpc:mock.rpc})}));
vi.mock("@aws-sdk/client-cognito-identity-provider",async original=>({...await original<typeof import("@aws-sdk/client-cognito-identity-provider")>(),CognitoIdentityProviderClient:class{send=mock.send;}}));
vi.mock("./config",async original=>({...await original<typeof import("./config")>(),cognitoConfig:()=>({issuer:"https://cognito-idp.ap-northeast-2.amazonaws.com/ap-northeast-2_social",clientId:"social-client"})}));
vi.mock("./verifier",async original=>({...await original<typeof import("./verifier")>(),createCognitoVerifier:()=>mock.verify}));
vi.mock("@privy-io/node",()=>({PrivyClient:class{utils(){return{auth:()=>({verifyAccessToken:vi.fn()})};}users(){return{delete:vi.fn()};}}}));
vi.mock("@/server/data/client",()=>({createClient:()=>({rpc:vi.fn(),storage:{from:vi.fn()}})}));
vi.mock("@supabase/supabase-js",()=>({createClient:()=>({auth:{admin:{deleteUser:vi.fn()}}})}));
vi.mock("@/server/storage/transport",()=>({retryStorageDeletes:vi.fn()}));
vi.mock("@/server/auth/privy-node-verifier",()=>({createPrivyNodeAccessVerifier:()=>({verify:vi.fn()})}));
vi.mock("@/server/fan-auth/supabase-fan-auth-repository",()=>({createSupabaseFanAuthRepository:()=>({})}));
vi.mock("@/server/fan-auth/fan-auth-gate",()=>({authorizeFanRequest:vi.fn()}));
import{CognitoKeysUnavailable,cognitoDenied}from"./verifier";
import{signEmailSession}from"./email-session";
import{seal}from"./browser-session";
import{createAccountDeletionDependencies}from"@/server/profile/account-deletion-dependencies";
import{GET as deletionStatus}from"../../../app/api/me/account-deletion/status/route";
import{createDeleteAccountHandler}from"../../profile/account-deletion";
import{approvedCognitoDeletionSubject,cleanupCognitoEmail,cleanupCognitoSocial}from"./deletion";
beforeAll(()=>{Object.defineProperty(globalThis,"Uint8Array",{configurable:true,value:new NodeTextEncoder().encode("").constructor});});
beforeEach(()=>{vi.resetAllMocks();mock.env.EMAIL_AUTH_PROVIDER="cognito";mock.send.mockResolvedValue({});});
it("deletes the mapped email subject from its dedicated pool before disabling the old credential",async()=>{
 mock.rpc.mockResolvedValueOnce({data:"email-subject"}).mockResolvedValueOnce({data:null});
 await cleanupCognitoEmail("legacy-owner");
 expect(mock.send.mock.calls[0][0].input).toEqual({UserPoolId:"ap-northeast-2_email",Username:"email-subject"});
 expect(mock.rpc).toHaveBeenLastCalledWith("disable_legacy_email_credential",{p_legacy_user_id:"legacy-owner"});
});
it("cleans only already mapped social subjects even while Privy owns login",async()=>{
 mock.rpc.mockResolvedValue({data:["linked-subject"]});
 await cleanupCognitoSocial("did:privy:owner");
 expect(mock.rpc).toHaveBeenCalledWith("cognito_cleanup_subjects",{p_privy_user_id:"did:privy:owner"});
 expect(mock.send).toHaveBeenCalledTimes(1);
 expect(mock.send.mock.calls[0][0].input).toEqual({UserPoolId:"ap-northeast-2_social",Username:"linked-subject"});
 mock.send.mockClear();mock.rpc.mockResolvedValue({data:[]});
 await cleanupCognitoSocial("did:privy:unlinked");
 expect(mock.send).not.toHaveBeenCalled();
});
it("preserves retryable cleanup when provider deletion fails",async()=>{
 mock.rpc.mockResolvedValue({data:"email-subject"});mock.send.mockRejectedValue(new Error("unavailable"));
 await expect(cleanupCognitoEmail("legacy-owner")).rejects.toThrow("Provider cleanup unavailable");
 expect(mock.rpc).toHaveBeenCalledTimes(1);
});
it("skips Cognito cleanup when both providers are legacy",async()=>{
 mock.env.EMAIL_AUTH_PROVIDER="legacy";
 await cleanupCognitoSocial("did:privy:owner");
 expect(mock.rpc).not.toHaveBeenCalled();expect(mock.send).not.toHaveBeenCalled();
});

it("answers a signing-key outage as a retryable 503 AUTH_UNAVAILABLE and touches no deletion state",async()=>{
 mock.verify.mockRejectedValue(new CognitoKeysUnavailable());
 await expect(approvedCognitoDeletionSubject("kyaa-cognito:t")).rejects.toMatchObject({code:"AUTH_UNAVAILABLE",status:503});
 expect(mock.rpc).not.toHaveBeenCalled();
 const deps={verifySubject:async(authorization:string|null)=>(await approvedCognitoDeletionSubject(String(authorization)))!,rpc:mock.rpc,removeObject:vi.fn(),deleteProviderUser:vi.fn()};
 const response=await createDeleteAccountHandler(deps)(new Request("https://kyaa.io/api/me/account",{method:"DELETE",headers:{"content-type":"application/json"},body:JSON.stringify({confirmation:"DELETE"})}));
 expect(response.status).toBe(503);expect(await response.json()).toEqual({error:{code:"AUTH_UNAVAILABLE"}});
 expect(mock.rpc).not.toHaveBeenCalled();expect(mock.send).not.toHaveBeenCalled();
});
it("keeps a rejected token a 401 and an unapproved subject null",async()=>{
 mock.verify.mockRejectedValueOnce(cognitoDenied());
 await expect(approvedCognitoDeletionSubject("kyaa-cognito:t")).rejects.toMatchObject({code:"AUTHENTICATION_REQUIRED",status:401});
 mock.verify.mockResolvedValue({issuer:"i",subject:"s"});mock.rpc.mockResolvedValue({data:null});
 await expect(approvedCognitoDeletionSubject("kyaa-cognito:t")).resolves.toBeNull();
});

// These go through the real createAccountDeletionDependencies().verifySubject (Bearer parsing, token-kind branches), so a try/catch
// added around a branch that turns the 503 back into a 401 is caught here, not only in the helper-level tests above.
const legacyUserId="22222222-2222-4222-8222-222222222222",sessionId="11111111-1111-4111-8111-111111111111";
async function emailBearer(){
 const secret=mock.env.AUTH_COOKIE_SECRET;
 const token=await signEmailSession({sessionId,legacyUserId,expiresAt:Math.floor(Date.now()/1000)+600},{origin:"https://kyaa.io",cookieSecret:secret});
 const encryptedSession=seal({accessToken:"a",idToken:"i",refreshToken:"r",subject:"s",legacyUserId},secret);
 mock.rpc.mockResolvedValue({data:{sessionId,legacyUserId,encryptedSession}});
 return`Bearer ${token}`;
}
const deleteRequest=(authorization:string)=>new Request("https://kyaa.io/api/me/account",{method:"DELETE",headers:{authorization,"content-type":"application/json"},body:JSON.stringify({confirmation:"DELETE"})});
it("answers a key outage on a Cognito email token as 503 AUTH_UNAVAILABLE through the real dependencies, on delete and status",async()=>{
 const authorization=await emailBearer();
 mock.verify.mockRejectedValue(new CognitoKeysUnavailable());
 await expect(createAccountDeletionDependencies().verifySubject(authorization)).rejects.toMatchObject({code:"AUTH_UNAVAILABLE",status:503});
 const deleted=await createDeleteAccountHandler(createAccountDeletionDependencies())(deleteRequest(authorization));
 expect(deleted.status).toBe(503);expect(await deleted.json()).toEqual({error:{code:"AUTH_UNAVAILABLE"}});
 const status=await deletionStatus(new Request("https://kyaa.io/api/me/account-deletion/status",{headers:{authorization}}));
 expect(status.status).toBe(503);expect(await status.json()).toEqual({error:{code:"AUTH_UNAVAILABLE"}});
 expect(mock.rpc.mock.calls.map(call=>call[0])).not.toContain("claim_account_deletion");
});
it("answers a key outage on a Cognito social token as 503 AUTH_UNAVAILABLE through the real dependencies, on delete and status",async()=>{
 const authorization="Bearer kyaa-cognito:t";
 mock.verify.mockRejectedValue(new CognitoKeysUnavailable());
 await expect(createAccountDeletionDependencies().verifySubject(authorization)).rejects.toMatchObject({code:"AUTH_UNAVAILABLE",status:503});
 const deleted=await createDeleteAccountHandler(createAccountDeletionDependencies())(deleteRequest(authorization));
 expect(deleted.status).toBe(503);expect(await deleted.json()).toEqual({error:{code:"AUTH_UNAVAILABLE"}});
 const status=await deletionStatus(new Request("https://kyaa.io/api/me/account-deletion/status",{headers:{authorization}}));
 expect(status.status).toBe(503);expect(await status.json()).toEqual({error:{code:"AUTH_UNAVAILABLE"}});
 expect(mock.rpc).not.toHaveBeenCalled();
});
it("keeps a rejected Cognito email token a 401 through the real dependencies",async()=>{
 const authorization=await emailBearer();
 mock.verify.mockRejectedValue(cognitoDenied());
 await expect(createAccountDeletionDependencies().verifySubject(authorization)).rejects.toMatchObject({code:"AUTHENTICATION_REQUIRED",status:401});
});
