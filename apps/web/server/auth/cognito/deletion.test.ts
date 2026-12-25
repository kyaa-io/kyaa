import{beforeEach,expect,it,vi}from"vitest";
vi.mock("server-only",()=>({}));
const mock=vi.hoisted(()=>({send:vi.fn(),rpc:vi.fn(),verify:vi.fn(),env:{AUTH_PROVIDER:"privy",EMAIL_AUTH_PROVIDER:"cognito",COGNITO_USER_POOL_ID:"ap-northeast-2_social",COGNITO_EMAIL_USER_POOL_ID:"ap-northeast-2_email",COGNITO_EMAIL_CLIENT_ID:"email-client",NEXT_PUBLIC_APP_URL:"https://kyaa.io"}}));
vi.mock("../../config/env",()=>({loadServerEnv:()=>mock.env}));
vi.mock("./identity-repository",()=>({identityDatabase:()=>({rpc:mock.rpc})}));
vi.mock("@aws-sdk/client-cognito-identity-provider",async original=>({...await original<typeof import("@aws-sdk/client-cognito-identity-provider")>(),CognitoIdentityProviderClient:class{send=mock.send;}}));
vi.mock("./config",async original=>({...await original<typeof import("./config")>(),cognitoConfig:()=>({issuer:"https://cognito-idp.ap-northeast-2.amazonaws.com/ap-northeast-2_social",clientId:"social-client"})}));
vi.mock("./verifier",async original=>({...await original<typeof import("./verifier")>(),createCognitoVerifier:()=>mock.verify}));
import{CognitoKeysUnavailable,cognitoDenied}from"./verifier";
import{createDeleteAccountHandler}from"../../profile/account-deletion";
import{approvedCognitoDeletionSubject,cleanupCognitoEmail,cleanupCognitoSocial}from"./deletion";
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
