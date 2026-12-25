import { after } from "next/server";
import "server-only";
import { z } from "zod";
import { loadServerEnv } from "../../config/env";
import { cognitoConfig } from "./config";
import { CognitoKeysUnavailable, cognitoDenied, createCognitoVerifier, ensureCognitoKeys, COGNITO_TOKEN_PREFIX } from "./verifier";
import { identityDatabase } from "./identity-repository";
import { resolveKyaaMember } from "./kyaa-identity";
import { CognitoTokenUnavailable, authHeaders, boundedAuthJson, challenge, digest, opaque, readSession, requireOrigin, revokeSession, retryRemoteRevocations, rpc, seal, sessionSchema, unseal, writeSession } from "./browser-session";

const opaqueSchema=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const stateSchema=z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export async function nativeBridge(request:Request,operation:"issue"|"exchange"|"refresh"|"logout"):Promise<Response>{
  try{
    const config=cognitoConfig(),db=identityDatabase();
    const callback=loadServerEnv().COGNITO_NATIVE_REDIRECT_URI;
    if(!callback)throw cognitoDenied();
    const body=await boundedAuthJson(request);
    if(operation==="issue"){
      requireOrigin(request,config);
      const input=z.object({challenge:opaqueSchema,state:stateSchema}).strict().parse(body);
      const {session}=await readSession(request,config,db);
      const identity=await createCognitoVerifier(config)(session.idToken,"id");
      if(!await resolveKyaaMember(identity,loadServerEnv().GIWA_CHAIN_ID,db))throw cognitoDenied();
      const code=opaque();
      await rpc(db,"create_cognito_native_handoff",{p_code_hash:digest(code),p_challenge:input.challenge,p_encrypted_session:seal(session,config.cookieSecret)});
      const url=new URL(callback);url.search=new URLSearchParams({code,state:input.state}).toString();
      return Response.json({redirectUrl:url.toString()},{headers:authHeaders()});
    }
    // Flutter uses HTTPS POST. Browser requests must remain same-origin.
    if(request.headers.has("origin"))requireOrigin(request,config);
    let key:string;
    if(operation==="exchange"){
      const input=z.object({code:opaqueSchema,verifier:z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/)}).strict().parse(body);
      // The handoff code is single-use and cannot be given back, so the signing keys are checked before it is spent: a key outage then answers 503 and the app may retry the same code.
      await ensureCognitoKeys(config);
      const encrypted=await rpc(db,"consume_cognito_native_handoff",{p_code_hash:digest(input.code),p_challenge:challenge(input.verifier)});
      if(typeof encrypted!=="string")throw cognitoDenied();
      const session=sessionSchema.parse(unseal(encrypted,config.cookieSecret));
      const identity=await createCognitoVerifier(config)(session.idToken,"id");
      if(session.subject!==identity.subject || !await resolveKyaaMember(identity,loadServerEnv().GIWA_CHAIN_ID,db))throw cognitoDenied();
      key=opaque();await writeSession(key,session,config,db);
    }else{
      key=z.object({sessionToken:opaqueSchema}).strict().parse(body).sessionToken;
    }
    if(operation==="logout"){
      await revokeSession(key,config,db);
      after(async () => {
        try { await retryRemoteRevocations(config,db); } catch { console.error("COGNITO_REMOTE_REVOCATION_PENDING"); }
      });
      return Response.json({signedOut:true},{headers:authHeaders()});
    }
    const synthetic=new Request(config.origin,{headers:{cookie:`__Host-kyaa-cognito=${key}`}});
    const {session}=await readSession(synthetic,config,db);
    const identity=await createCognitoVerifier(config)(session.idToken,"id");
    const member=await resolveKyaaMember(identity,loadServerEnv().GIWA_CHAIN_ID,db);
    if(!member)throw cognitoDenied();
    const {appUserId,identityKey,walletAddress,chainId}=member;
    // privyUserId keeps its field name for the existing app contract; it carries the member's identity key.
    return Response.json({sessionToken:key,accessToken:COGNITO_TOKEN_PREFIX+session.accessToken,expiresAt:session.expiresAt,appUserId,privyUserId:identityKey,walletAddress,chainId},{headers:authHeaders()});
  }catch(error){
    // A token-endpoint or signing-key outage says nothing about the credential: the app must keep its session and retry.
    if(error instanceof CognitoTokenUnavailable || error instanceof CognitoKeysUnavailable)return Response.json({error:{code:"AUTH_UNAVAILABLE"}},{status:503,headers:authHeaders()});
    return Response.json({error:{code:"INVALID_NATIVE_AUTH_HANDOFF"}},{status:401,headers:authHeaders()});
  }
}
