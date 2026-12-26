import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { loadTemplate, validateConfig, renderTemplate, deploymentCommand, verifyIdentity, awsCredentialArguments, webDomains, verifyCertificateCoverage, watchesStackItself, stackUpdateFinished, deployWatchingStack } from './aws-platform-deploy.mjs';
import { EventEmitter } from 'node:events';

test('OIDC requires an assumed-role Actions session and does not select a local profile', () => {
  assert.throws(() => awsCredentialArguments('oidc', {}), /assumed-role/);
  assert.throws(() => awsCredentialArguments('oidc', { GITHUB_ACTIONS: 'true' }), /assumed-role/);
  assert.deepEqual(awsCredentialArguments('oidc', { GITHUB_ACTIONS: 'true', AWS_SESSION_TOKEN: 'fixture-session', AWS_ACCESS_KEY_ID: 'fixture-key' }), []);
  assert.deepEqual(awsCredentialArguments('local-fixture', {}), ['--profile', 'local-fixture']);
  const command = deploymentCommand({ profile: 'oidc', region: 'ap-northeast-2', stackName: 'fixture', environment: 'dev', kind: 'environment', cloudFormationRoleArn: 'arn:aws:iam::222222222222:role/byus-cfn' }, 'template.json', 'parameters.json');
  assert(!command.includes('--profile'));
  assert.equal(command[command.indexOf('--role-arn') + 1], 'arn:aws:iam::222222222222:role/byus-cfn');
});

const prodAccount = '111111111111';
const nonprodAccount = '222222222222';
function config(kind = 'environment', environment = 'dev') {
  const accountId = environment === 'prod' ? prodAccount : nonprodAccount;
  const parameters = { ProductionAccountId: prodAccount, NonproductionAccountId: nonprodAccount };
  if (kind === 'network') Object.assign(parameters, { NetworkTier: environment === 'prod' ? 'prod' : 'nonprod', AlbCertificateArn: `arn:aws:acm:ap-northeast-2:${accountId}:certificate/1234`, CloudFrontPrefixListId: 'pl-1234' });
  else parameters.Environment = environment;
  if (kind === 'environment') Object.assign(parameters, {
    NetworkStackName: 'byus-nonprod-network', WebImageUri: `${accountId}.dkr.ecr.ap-northeast-2.amazonaws.com/byus/web@sha256:${'a'.repeat(64)}`,
    WebDomainName: `${environment}.example.test`, OriginDomainName: `origin-${environment}.example.test`, InternalApiDomainName: `api-${environment}.example.test`,
    CloudFrontCertificateArn: `arn:aws:acm:us-east-1:${accountId}:certificate/1234`, WebAclArn: `arn:aws:wafv2:us-east-1:${accountId}:global/webacl/test/1234`,
    RuntimeConfigSecretArn: `arn:aws:secretsmanager:ap-northeast-2:${accountId}:secret:byus/${environment}/web-abc123`, ListenerPriority: 100,
    WebCallbackUrls: `https://${environment}.example.test/auth/callback`, WebLogoutUrls: `https://${environment}.example.test/`,
    MobileCallbackUrls: 'byus://callback', MobileLogoutUrls: 'byus://logout',
  });
  return { kind, environment, region: kind === 'edge-security' ? 'us-east-1' : 'ap-northeast-2', accountId, profile: 'test-only', stackName: `byus-${environment}-${kind}`, parameters,
    ...(kind === 'environment' ? { runtimeEnvironment: { PRIVY_APP_ID: 'test-only-app', PRIVY_APP_ENVIRONMENT: environment === 'prod' ? 'production' : 'development', BYUS_DATA_ENVIRONMENT: environment === 'prod' ? 'production' : 'development' } } : {}) };
}

for (const kind of ['network', 'environment', 'edge-security']) test(`${kind}: dev/staging/prod explicit scope validates`, async () => {
  const template = await loadTemplate(kind);
  for (const env of ['dev', 'staging', 'prod']) validateConfig(config(kind, env), template);
});

test('wrong account/region/environment fail before AWS', async () => {
  const template = await loadTemplate('environment');
  for (const mutate of [
    (c) => { c.accountId = prodAccount; }, (c) => { c.region = 'us-east-1'; },
    (c) => { c.environment = 'staging'; }, (c) => { c.parameters.ProductionAccountId = 'invalid'; },
    (c) => { c.parameters.CloudFrontCertificateArn = c.parameters.CloudFrontCertificateArn.replace('us-east-1', 'ap-northeast-2'); },
    (c) => { c.parameters.RuntimeConfigSecretArn = c.parameters.RuntimeConfigSecretArn.replace(nonprodAccount, prodAccount); },
    (c) => { c.parameters.Unknown = 'no'; }, (c) => { c.parameters.WebImageUri = c.parameters.WebImageUri.replace(/@sha256:.+$/, ':latest'); },
  ]) { const c = config(); mutate(c); assert.throws(() => validateConfig(c, template)); }
  assert.throws(() => verifyIdentity(config(), { Account: prodAccount }), /differs/);
  assert.doesNotThrow(() => verifyIdentity(config(), { Account: nonprodAccount }));
});

test('only explicit public configuration and secret key names enter a staging web task', async () => {
  const t = await loadTemplate('environment');
  const c = config('environment', 'staging');
  const web = renderTemplate(c, t).Resources.TaskDefinition.Properties.ContainerDefinitions[0];
  assert.equal(web.User, '1001:1001');
  assert.deepEqual(web.Secrets.map((s) => s.Name), ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET']);
  assert.equal(web.Secrets[0].ValueFrom['Fn::Sub'], '${RuntimeConfigSecretArn}:SUPABASE_URL::');
  assert.equal(web.Environment.find((e) => e.Name === 'HOSTING_PROVIDER').Value, 'aws');
  for (const key of ['PRIVY_APP_SECRET', 'UNREVIEWED_PUBLIC_VALUE', 'AWS_ACCESS_KEY_ID', 'NEXT_PUBLIC_SUPABASE_URL', 'NODE_OPTIONS']) {
    const bad = config(); bad.runtimeEnvironment[key] = 'must-not-render';
    assert.throws(() => renderTemplate(bad, t), /Secrets Manager|reserved/);
  }
  c.runtimeSecretKeys = ['SUPABASE_URL'];
  assert.throws(() => renderTemplate(c, t), /required key/);
});

test('legacy email authentication uses the application provider value', async () => {
  const t = await loadTemplate('environment'), c = config();
  c.runtimeEnvironment.EMAIL_AUTH_PROVIDER = 'supabase';
  assert.throws(() => validateConfig(c, t), /EMAIL_AUTH_PROVIDER/);
  c.runtimeEnvironment.EMAIL_AUTH_PROVIDER = 'legacy';
  assert.doesNotThrow(() => validateConfig(c, t));
  c.runtimeSecretKeys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET', 'SUPABASE_ANON_KEY'];
  assert.throws(() => validateConfig(c, t), /Invalid runtime secret/);
});

test('social app clients cannot write verification flags reserved for Cognito', async () => {
  const t = await loadTemplate('environment');
  for (const name of ['WebClient', 'MobileClient']) assert.deepEqual(t.Resources[name].Properties.WriteAttributes, ['email']);
  const c = config();
  c.runtimeEnvironment.COGNITO_NATIVE_REDIRECT_URI = 'kyaa-app://auth/cognito';
  c.runtimeEnvironment.COGNITO_ENROLLMENT_ENABLED = 'false';
  const web = renderTemplate(c, t).Resources.TaskDefinition.Properties.ContainerDefinitions[0];
  assert.equal(web.Environment.find(e => e.Name === 'COGNITO_NATIVE_REDIRECT_URI').Value, 'kyaa-app://auth/cognito');
});

test('PostgREST needs pinned image, separate secret, local URL and service token', async () => {
  const t = await loadTemplate('environment');
  const c = config();
  assert.equal(validateConfig(c, t).EnablePostgrest, 'false');
  assert.equal(validateConfig(c, t).EnableDatabase, 'false');
  c.parameters.EnablePostgrest = 'true';
  assert.throws(() => validateConfig(c, t));
  c.parameters.PostgrestImageUri = c.parameters.WebImageUri.replace('/byus/web@', '/byus/postgrest@');
  c.parameters.PostgrestSecretArn = c.parameters.RuntimeConfigSecretArn.replace('/web-', '/postgrest-');
  c.runtimeSecretKeys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET', 'POSTGREST_SERVICE_TOKEN'];
  c.runtimeEnvironment.POSTGREST_URL = 'https://external.example.test';
  assert.throws(() => validateConfig(c, t), /localhost/);
  c.runtimeEnvironment.POSTGREST_URL = 'http://127.0.0.1:3001';
  validateConfig(c, t);
  const pg = renderTemplate(c, t).Resources.TaskDefinition.Properties.ContainerDefinitions[1]['Fn::If'][1];
  assert.equal(pg.User, '1001:1001');
  assert(pg.Environment.some((e) => e.Name === 'PGRST_SERVER_PORT' && e.Value === '3001'));
});

test('Supabase secrets become optional only after every legacy data path is disabled', async () => {
  const t = await loadTemplate('environment');
  const c = config();
  Object.assign(c.parameters, {
    EnablePostgrest: 'true',
    PostgrestImageUri: c.parameters.WebImageUri.replace('/byus/web@', '/byus/postgrest@'),
    PostgrestSecretArn: c.parameters.RuntimeConfigSecretArn.replace('/web-', '/postgrest-'),
  });
  Object.assign(c.runtimeEnvironment, {
    POSTGREST_URL: 'http://127.0.0.1:3001', AWS_STORAGE_ENABLED: 'true',
    EMAIL_AUTH_PROVIDER: 'cognito', LEGACY_EMAIL_AUTH_ENABLED: 'false',
  });
  c.runtimeSecretKeys = ['PRIVY_APP_SECRET', 'REQUEST_HASH_SECRET', 'AUTH_COOKIE_SECRET', 'POSTGREST_SERVICE_TOKEN'];
  assert.doesNotThrow(() => renderTemplate(c, t));
  for (const key of ['AWS_STORAGE_ENABLED', 'EMAIL_AUTH_PROVIDER', 'LEGACY_EMAIL_AUTH_ENABLED']) {
    const partial = structuredClone(c);
    delete partial.runtimeEnvironment[key];
    assert.throws(() => renderTemplate(partial, t), /required key/);
  }
  for (const key of ['REQUEST_HASH_SECRET', 'AUTH_COOKIE_SECRET']) {
    const missing = structuredClone(c);
    missing.runtimeSecretKeys = missing.runtimeSecretKeys.filter((value) => value !== key);
    assert.throws(() => renderTemplate(missing, t), /required key/);
  }
});

test('production HA, private routing and nonproduction NAT sharing remain explicit', async () => {
  const n = await loadTemplate('network');
  assert.equal(n.Resources.Nat2.Condition, 'IsProduction');
  assert.deepEqual(n.Resources.AppRoute2.Properties.NatGatewayId['Fn::If'], ['IsProduction', { Ref: 'Nat2' }, { Ref: 'Nat1' }]);
  for (const az of [1, 2]) {
    assert(!Object.keys(n.Resources).some((key) => key === `DatabaseRoute${az}`));
    assert.equal(n.Resources[`DatabaseSubnet${az}`].Properties.MapPublicIpOnLaunch, false);
  }
  const t = await loadTemplate('environment');
  assert.deepEqual(t.Resources.Service.Properties.DesiredCount['Fn::If'], ['IsProduction', 3, 1]);
  assert.deepEqual(t.Resources.Service.Properties.DeploymentConfiguration, { MinimumHealthyPercent: 100, MaximumPercent: 200, DeploymentCircuitBreaker: { Enable: true, Rollback: true } });
  assert.deepEqual(t.Resources.TaskDefinition.Properties.Cpu['Fn::If'], ['IsProduction', '1024', '512']);
  assert.deepEqual(t.Resources.TaskDefinition.Properties.Memory['Fn::If'], ['IsProduction', '8192', '2048']);
  assert.deepEqual(t.Resources.Database.Properties.MultiAZ['Fn::If'], ['IsProduction', true, false]);
  assert.deepEqual(t.Resources.Database.Properties.BackupRetentionPeriod['Fn::If'], ['IsProduction', 14, 7]);
  assert.equal(t.Resources.Database.Properties.PubliclyAccessible, false);
  assert.equal(t.Resources.Database.Properties.ManageMasterUserPassword, true);
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters['rds.logical_replication'], '1');
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters.max_replication_slots, '10');
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters.max_wal_senders, '25');
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters.log_parameter_max_length_on_error, '0');
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters.idle_in_transaction_session_timeout, '60000');
  assert.equal(t.Resources.Database.DeletionPolicy, 'Snapshot');
  assert.equal(t.Resources.Database.UpdateReplacePolicy, 'Snapshot');
  assert.equal(t.Resources.WebTargetGroup.Properties.HealthCheckPath, '/api/health/live');
});

test('CloudFront dynamic requests retain auth/cookies/query without caching', async () => {
  const t = await loadTemplate('environment');
  const d = t.Resources.Distribution.Properties.DistributionConfig;
  assert.equal(t.Resources.NoCachePolicy.Properties.CachePolicyConfig.MaxTTL, 0);
  assert.deepEqual(d.DefaultCacheBehavior.CachePolicyId, { Ref: 'NoCachePolicy' });
  const policy = t.Resources.DynamicOriginPolicy.Properties.OriginRequestPolicyConfig;
  assert.equal(policy.CookiesConfig.CookieBehavior, 'all');
  assert.equal(policy.QueryStringsConfig.QueryStringBehavior, 'all');
  assert.deepEqual(policy.HeadersConfig, { HeaderBehavior: 'allExcept', Headers: ['host'] });
  assert.deepEqual(d.CacheBehaviors.filter((b) => b.CachePolicyId.Ref === 'ImmutableCachePolicy').map((b) => b.PathPattern), ['/_next/static/*', '/public-assets/immutable/*']);
  assert.equal(d.Origins[0].CustomOriginConfig.OriginProtocolPolicy, 'https-only');
  assert(d.CustomErrorResponses.every((e) => e.ErrorCachingMinTTL === 0));
  assert(!Object.values(t.Resources).some((r) => r.Type === 'AWS::Route53::RecordSet'));
});

test('optimized public images cache by source, width, quality and accepted format without credentials', async () => {
  const t = await loadTemplate('environment');
  const behavior = t.Resources.Distribution.Properties.DistributionConfig.CacheBehaviors.find(b => b.PathPattern === '/_next/image');
  assert.deepEqual(behavior.CachePolicyId, { Ref: 'ImageCachePolicy' });
  assert.deepEqual(behavior.AllowedMethods, ['GET', 'HEAD']);
  assert.equal(behavior.TargetOriginId, 'app');
  assert.equal(behavior.OriginRequestPolicyId, undefined);
  const policy = t.Resources.ImageCachePolicy.Properties.CachePolicyConfig;
  assert.equal(policy.MinTTL, 0);
  assert.equal(policy.DefaultTTL, 0);
  assert.equal(policy.MaxTTL, 86400);
  const key = policy.ParametersInCacheKeyAndForwardedToOrigin;
  assert.deepEqual(key.QueryStringsConfig, { QueryStringBehavior: 'whitelist', QueryStrings: ['url', 'w', 'q'] });
  assert.deepEqual(key.HeadersConfig, { HeaderBehavior: 'whitelist', Headers: ['Accept'] });
  assert.deepEqual(key.CookiesConfig, { CookieBehavior: 'none' });
});

test('Next static files move to the public bucket only when NextStaticAssets is serve, after the CDN update', async () => {
  const t = await loadTemplate('environment');
  assert.equal(t.Parameters.NextStaticAssets.Default, 'off');
  assert.deepEqual(t.Parameters.NextStaticAssets.AllowedValues, ['off', 'upload', 'serve']);
  assert.deepEqual(t.Conditions.ServeNextStaticFromAssets, { 'Fn::Equals': [{ Ref: 'NextStaticAssets' }, 'serve'] });
  const behavior = t.Resources.Distribution.Properties.DistributionConfig.CacheBehaviors.find((b) => b.PathPattern === '/_next/static/*');
  assert.deepEqual(behavior.TargetOriginId, { 'Fn::If': ['ServeNextStaticFromAssets', 'assets', 'app'] });
  assert.deepEqual(behavior.AllowedMethods, ['GET', 'HEAD']);
  assert.deepEqual(t.Resources.Service.DependsOn, ['WebListenerRule', 'Distribution', 'PublicAssetsPolicy']);
});

test('private proof objects cannot enter OAC policy and OAuth has no client secrets', async () => {
  const t = await loadTemplate('environment');
  const statement = t.Resources.PublicAssetsPolicy.Properties.PolicyDocument.Statement.find((s) => s.Sid === 'CloudFrontReadPublicAssetsOnly');
  assert.deepEqual(statement.Resource.map((r) => r['Fn::Sub']), ['${PublicAssetsBucket.Arn}/public-assets/*', '${PublicAssetsBucket.Arn}/_next/static/*']);
  assert.equal(t.Resources.PrivateProofsPolicy.Properties.PolicyDocument.Statement.length, 1);
  for (const bucket of ['PublicAssetsBucket', 'PrivateProofsBucket']) {
    assert(Object.values(t.Resources[bucket].Properties.PublicAccessBlockConfiguration).every(Boolean));
    assert.equal(t.Resources[bucket].DeletionPolicy, 'Retain');
  }
  for (const client of ['WebClient', 'MobileClient']) {
    assert.equal(t.Resources[client].Properties.GenerateSecret, false);
    assert.deepEqual(t.Resources[client].Properties.AllowedOAuthFlows, ['code']);
  }
  const task = t.Resources.TaskRole.Properties.Policies[0].PolicyDocument.Statement;
  assert(task.every((s) => !JSON.stringify(s).includes('secretsmanager')));
});

test('application roles keep separate environment-scoped permission boundaries', async () => {
  const t = await loadTemplate('environment');
  for (const [role, name] of [['ExecutionRole', 'execution'], ['TaskRole', 'task']]) {
    assert.equal(t.Resources[role].Properties.PermissionsBoundary['Fn::Sub'], `arn:\${AWS::Partition}:iam::\${AWS::AccountId}:policy/byus-\${Environment}-app-${name}-boundary`);
  }
});

test('deploy command targets only the configured stack and default CLI never executes AWS', async () => {
  const c = config();
  const command = deploymentCommand(c, '/tmp/template.json', '/tmp/parameters.json');
  assert(command.includes('file:///tmp/parameters.json'));
  assert.equal(command[command.indexOf('--region') + 1], 'ap-northeast-2');
  const directory = await mkdtemp(join(tmpdir(), 'byus-platform-test-'));
  try {
    const { writeFile } = await import('node:fs/promises');
    const file = join(directory, 'config.json');
    await writeFile(file, JSON.stringify(c));
    for (const action of [[], ['deploy']]) {
      const result = spawnSync(process.execPath, [resolve('scripts/aws-platform-deploy.mjs'), ...action, '--config', file, '--out', directory], { encoding: 'utf8', env: { ...process.env, PATH: '/does-not-exist' } });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(result.stdout).executed, false);
      assert(Buffer.byteLength(await readFile(join(directory, 'environment.json'))) < 51200);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});


test('an empty AlarmEmail is warned about without blocking and a set address is silent', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'byus-platform-alarm-'));
  try {
    const { writeFile } = await import('node:fs/promises');
    const run = async (parameters) => {
      const c = config();
      c.parameters = { ...c.parameters, ...parameters };
      const file = join(directory, 'config.json');
      await writeFile(file, JSON.stringify(c));
      return spawnSync(process.execPath, [resolve('scripts/aws-platform-deploy.mjs'), '--config', file, '--out', directory], { encoding: 'utf8', env: { ...process.env, PATH: '/does-not-exist' } });
    };
    const empty = await run({ AlarmEmail: '' });
    assert.equal(empty.status, 0, empty.stderr);
    assert.match(empty.stderr, /AlarmEmail is empty/);
    const set = await run({ AlarmEmail: 'ops@example.invalid' });
    assert.equal(set.status, 0, set.stderr);
    assert.doesNotMatch(set.stderr, /AlarmEmail is empty/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('viewer host cannot be spoofed and ALB accepts only the secret-bearing CloudFront origin', async () => {
  const t = await loadTemplate('environment');
  const r = t.Resources;
  const run = runInNewContext(`${r.ViewerHostFunction.Properties.FunctionCode}; handler;`);
  const request = { headers: { host: { value: 'dev.example.test' }, 'x-forwarded-host': { value: 'attacker.example.test' }, authorization: { value: 'test-token' } } };
  assert.equal(run({ request, viewer: { ip: '192.0.2.7' } }).headers['x-forwarded-host'].value, 'dev.example.test');
  assert.equal(request.headers.authorization.value, 'test-token');
  assert.equal(request.headers['x-byus-client-ip'].value, '192.0.2.7');
  const association = r.Distribution.Properties.DistributionConfig.DefaultCacheBehavior.FunctionAssociations[0];
  assert.equal(association.EventType, 'viewer-request');
  const header = r.Distribution.Properties.DistributionConfig.Origins[0].OriginCustomHeaders[0];
  const condition = r.WebListenerRule.Properties.Conditions.find((c) => c.Field === 'http-header').HttpHeaderConfig;
  assert.equal(header.HeaderName, condition.HttpHeaderName);
  assert.deepEqual(header.HeaderValue, condition.Values[0]);
  assert.equal(header.HeaderValue['Fn::Sub'], '{{resolve:secretsmanager:${OriginVerificationSecret}:SecretString}}');
  assert.equal(r.OriginVerificationSecret.Properties.GenerateSecretString.PasswordLength, 48);
  assert.equal(r.OriginVerificationSecret.DeletionPolicy, 'Retain');
});

test('Sallylab can host all environments with environment-specific network tiers', async () => {
  for (const kind of ['network', 'environment', 'edge-security']) {
    const template = await loadTemplate(kind);
    for (const env of ['dev', 'staging', 'prod']) {
      const c = config(kind, env);
      c.parameters.ProductionAccountId = c.accountId;
      c.parameters.NonproductionAccountId = c.accountId;
      assert.doesNotThrow(() => validateConfig(c, template));
      assert.equal(template.Rules?.SeparateAccounts, undefined);
    }
  }
});

test('task identity cleanup and browser uploads stay limited to the environment', async () => {
  const t = await loadTemplate('environment');
  const policy = t.Resources.TaskRole.Properties.Policies.find(p => p.PolicyName === 'delete-own-environment-identities');
  assert.equal(policy.PolicyDocument.Statement[0].Action, 'cognito-idp:AdminDeleteUser');
  assert.deepEqual(policy.PolicyDocument.Statement[0].Resource, [{'Fn::GetAtt':['UserPool','Arn']},{'Fn::GetAtt':['EmailUserPool','Arn']}]);
  const cors = t.Resources.PrivateProofsBucket.Properties.CorsConfiguration.CorsRules[0];
  assert.deepEqual(cors.AllowedMethods, ['PUT','GET','HEAD']);
  assert.deepEqual(cors.AllowedHeaders, ['content-type','x-upsert','if-none-match']);
  assert.equal(JSON.stringify(cors.AllowedOrigins).includes('*'), false);
  assert.deepEqual(t.Conditions.IsDevelopment, {'Fn::Equals': [{Ref: 'Environment'}, 'dev']});
  assert.deepEqual(cors.AllowedOrigins['Fn::If'][2][1], {'Fn::If': ['IsDevelopment', 'http://localhost:3000', {Ref: 'AWS::NoValue'}]});
  assert.equal(cors.AllowedOrigins['Fn::If'][1].some(origin => origin.includes('localhost')), false);
  assert.match(t.Resources.ViewerHostFunction.Properties.FunctionCode, /x-byus-client-ip.*event.viewer.ip/);
});


test('viewer aliases preserve the single-domain default and require canonical exact unique DNS names', async () => {
  const template=await loadTemplate('environment');
  const baseline=validateConfig(config(),template);
  assert.equal(baseline.WebDomainAliases,'');
  assert.deepEqual(webDomains(baseline),['dev.example.test']);
  assert.deepEqual(template.Resources.Distribution.Properties.DistributionConfig.Aliases,{'Fn::If':['HasWebDomainAliases',{Ref:'WebDomainAliases'},[{Ref:'WebDomainName'}]]});
  const c=config('environment','prod');
  c.parameters.WebDomainName='kyaa.io';c.parameters.WebDomainAliases='kyaa.io, www.kyaa.io,byus.kr,www.byus.kr';
  assert.equal(validateConfig(c,template).WebDomainAliases,'kyaa.io,www.kyaa.io,byus.kr,www.byus.kr');
  for(const invalid of ['www.kyaa.io','kyaa.io,kyaa.io','kyaa.io, kyaa.io','kyaa.io,','kyaa.io,,www.kyaa.io','kyaa.io,*.kyaa.io','kyaa.io,WWW.kyaa.io','kyaa.io,https://www.kyaa.io','kyaa.io,www.kyaa.io/path','kyaa.io,www.kyaa.io:443','kyaa.io,www.kyaa.io.','kyaa.io,-bad.kyaa.io','kyaa.io,bad-.kyaa.io','kyaa.io,127.0.0.1','kyaa.io,'+'a'.repeat(64)+'.test']) {
    c.parameters.WebDomainAliases=invalid;assert.throws(()=>validateConfig(c,template),undefined,invalid);
  }
  c.parameters.WebDomainAliases='kyaa.io,'+c.parameters.OriginDomainName;
  assert.throws(()=>validateConfig(c,template),/must be different/);
});

test('viewer forwarding uses each actual alias and certificate coverage includes every alias', async () => {
  const aliases=['kyaa.io','www.kyaa.io','byus.kr','www.byus.kr'];
  const template=await loadTemplate('environment');const run=runInNewContext(`${template.Resources.ViewerHostFunction.Properties.FunctionCode}; handler;`);
  for(const alias of aliases)assert.equal(run({request:{headers:{host:{value:alias},'x-forwarded-host':{value:'untrusted.example.test'}}},viewer:{ip:'192.0.2.7'}}).headers['x-forwarded-host'].value,alias);
  assert.doesNotThrow(()=>verifyCertificateCoverage(aliases,{Status:'ISSUED',DomainName:'kyaa.io',SubjectAlternativeNames:aliases}));
  assert.doesNotThrow(()=>verifyCertificateCoverage(aliases,{Status:'ISSUED',DomainName:'kyaa.io',SubjectAlternativeNames:['*.kyaa.io','byus.kr','*.byus.kr']}));
  assert.throws(()=>verifyCertificateCoverage(aliases,{Status:'ISSUED',DomainName:'kyaa.io',SubjectAlternativeNames:['www.kyaa.io','byus.kr']}),/www.byus.kr/);
  assert.throws(()=>verifyCertificateCoverage(['kyaa.io'],{Status:'ISSUED',DomainName:'*.kyaa.io'}),/kyaa.io/);
  assert.throws(()=>verifyCertificateCoverage(['deep.www.kyaa.io'],{Status:'ISSUED',DomainName:'*.kyaa.io'}),/deep.www.kyaa.io/);
  assert.throws(()=>verifyCertificateCoverage(aliases,{Status:'PENDING_VALIDATION',SubjectAlternativeNames:aliases}),/ISSUED/);
});

test('legacy redirect setting accepts only existing enabled states; omission disables', async () => {
  const template=await loadTemplate('environment'),c=config();
  assert.doesNotThrow(()=>validateConfig(c,template));
  for(const status of ['307','308']){c.runtimeEnvironment.LEGACY_DOMAIN_REDIRECT_STATUS=status;assert.doesNotThrow(()=>validateConfig(c,template));}
  for(const status of ['disabled','false','301','200']){c.runtimeEnvironment.LEGACY_DOMAIN_REDIRECT_STATUS=status;assert.throws(()=>validateConfig(c,template),/307 or 308/);}
});

test('AWS validation reads the edge certificate in us-east-1 and rejects missing alias coverage', async () => {
  const directory=await mkdtemp(join(tmpdir(),'byus-alias-validation-'));
  try {
    const c=config('environment','prod');c.parameters.WebDomainName='kyaa.io';c.parameters.WebDomainAliases='kyaa.io,www.kyaa.io,byus.kr,www.byus.kr';
    const file=join(directory,'config.json');await writeFile(file,JSON.stringify(c));
    const fixture=join(directory,'aws');
    await writeFile(fixture,`#!${process.execPath}
const args=process.argv.slice(2);const service=args.find(x=>['sts','cloudformation','acm','secretsmanager','ecr'].includes(x));
let result={};
if(service==='sts')result={Account:'${prodAccount}'};
if(service==='acm'){
 if(args[args.indexOf('--region')+1]!=='us-east-1')process.exit(9);
 result={Certificate:{Status:'ISSUED',DomainName:'kyaa.io',SubjectAlternativeNames:JSON.parse(process.env.FIXTURE_CERT_NAMES)}};
}
if(service==='cloudformation'&&args.includes('describe-stacks'))result={Stacks:[{Outputs:[{OutputKey:'NetworkTier',OutputValue:'prod'}],Parameters:[{ParameterKey:'ProductionAccountId',ParameterValue:'${prodAccount}'},{ParameterKey:'NonproductionAccountId',ParameterValue:'${nonprodAccount}'}]}]};
process.stdout.write(JSON.stringify(result));
`);await chmod(fixture,0o700);
    const run=(names)=>spawnSync(process.execPath,[resolve('scripts/aws-platform-deploy.mjs'),'validate','--aws','--config',file,'--out',directory],{encoding:'utf8',env:{...process.env,PATH:directory,FIXTURE_CERT_NAMES:JSON.stringify(names)}});
    const planned=spawnSync(process.execPath,[resolve('scripts/aws-platform-deploy.mjs'),'plan','--config',file,'--out',directory],{encoding:'utf8',env:{...process.env,PATH:'/does-not-exist'}});
    assert.equal(planned.status,0,planned.stderr);assert.equal(JSON.parse(planned.stdout).executed,false);
    const missing=run(['kyaa.io','www.kyaa.io','byus.kr']);assert.notEqual(missing.status,0);assert.match(missing.stderr,/www.byus.kr/);
    const covered=run(['kyaa.io','www.kyaa.io','byus.kr','www.byus.kr']);assert.equal(covered.status,0,covered.stderr);assert.equal(JSON.parse(covered.stdout).executed,false);
    const parameters=JSON.parse(await readFile(join(directory,'parameters.json'),'utf8'));assert.equal(parameters.find(p=>p.ParameterKey==='WebDomainAliases').ParameterValue,c.parameters.WebDomainAliases);
  } finally {await rm(directory,{recursive:true,force:true});}
});


test('CI certificate validation has read-only access to its exact edge certificate', async () => {
  const template=JSON.parse(await readFile(resolve('infrastructure/aws/platform/ci-role.json'),'utf8'));
  const statement=template.Resources.ReleaseRole.Properties.Policies[0].PolicyDocument.Statement.find(s=>s.Action==='acm:DescribeCertificate');
  assert.deepEqual(statement,{Effect:'Allow',Action:'acm:DescribeCertificate',Resource:{Ref:'CloudFrontCertificateArn'}});
  assert.match(template.Parameters.CloudFrontCertificateArn.AllowedPattern,/us-east-1/);
});


test('CI can upload public assets to its own bucket prefix but never delete them', async () => {
  const template=JSON.parse(await readFile(resolve('infrastructure/aws/platform/ci-role.json'),'utf8'));
  const statements=template.Resources.ReleaseRole.Properties.Policies.flatMap(p=>p.PolicyDocument.Statement);
  const text=JSON.stringify(statements.filter(s=>JSON.stringify(s).includes('PublicAssetsBucketArn')));
  assert.deepEqual(statements.find(s=>s.Action==='s3:ListBucket'&&JSON.stringify(s).includes('PublicAssetsBucketArn')).Resource,{Ref:'PublicAssetsBucketArn'});
  assert.ok(statements.some(s=>JSON.stringify(s.Action)===JSON.stringify(['s3:GetObject','s3:PutObject'])&&JSON.stringify(s.Resource)===JSON.stringify([{'Fn::Sub':'${PublicAssetsBucketArn}/public-assets/*'},{'Fn::Sub':'${PublicAssetsBucketArn}/_next/static/*'}])));
  assert.doesNotMatch(text,/Delete/);
  assert.equal(template.Parameters.PublicAssetsBucketArn.Default,undefined);
});


test('CI OIDC trust uses the observed immutable repository identity and exact environment', async () => {
  const template=JSON.parse(await readFile(resolve('infrastructure/aws/platform/ci-role.json'),'utf8'));
  const trust=template.Resources.ReleaseRole.Properties.AssumeRolePolicyDocument.Statement;
  assert.equal(trust.length,1);
  assert.deepEqual(trust[0],{
    Effect:'Allow',Principal:{Federated:{Ref:'OidcProviderArn'}},Action:'sts:AssumeRoleWithWebIdentity',
    Condition:{StringEquals:{
      'token.actions.githubusercontent.com:aud':'sts.amazonaws.com',
      'token.actions.githubusercontent.com:sub':{'Fn::Sub':'repo:kyaa-io@307444286/kyaa@1307387500:environment:${Environment}'},
    }},
  });
  assert.deepEqual(template.Parameters.Environment.AllowedValues,['dev','staging','prod']);
  for(const environment of template.Parameters.Environment.AllowedValues){
    assert.equal(trust[0].Condition.StringEquals['token.actions.githubusercontent.com:sub']['Fn::Sub'].replace('${Environment}',environment),`repo:kyaa-io@307444286/kyaa@1307387500:environment:${environment}`);
  }
});

 test('chemi tab flag is explicit runtime configuration, disabled by omission', async () => {
 const t=await loadTemplate('environment'),c=config();
 const web=(r)=>r.Resources.TaskDefinition.Properties.ContainerDefinitions.find(x=>x.Name==='web');
 assert.equal(web(renderTemplate(c,t)).Environment.some(x=>x.Name==='CHEMI_TAB'),false);
 c.runtimeEnvironment.CHEMI_TAB='true';
 const listed=structuredClone(c);listed.runtimeSecretKeys=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','PRIVY_APP_SECRET'];
 assert.throws(()=>validateConfig(listed,t),/required key/);
 assert(web(renderTemplate(c,t)).Environment.some(x=>x.Name==='CHEMI_TAB'&&x.Value==='true'));
 assert(web(renderTemplate(c,t)).Secrets.some(x=>x.Name==='CHEMI_TAROT_SALT'&&JSON.stringify(x.ValueFrom).includes(':CHEMI_TAROT_SALT::')));
 c.runtimeEnvironment.CHEMI_TAB='1';assert.throws(()=>validateConfig(c,t),/CHEMI_TAB/);
 });

 test('chemi ask AI is dev only and needs its service account secret', async () => {
 const t=await loadTemplate('environment'),c=config();
 const web=(r)=>r.Resources.TaskDefinition.Properties.ContainerDefinitions.find(x=>x.Name==='web');
 assert.equal(web(renderTemplate(c,t)).Environment.some(x=>x.Name==='CHEMI_ASK_AI'),false);
 c.environment='dev';c.runtimeEnvironment.CHEMI_ASK_AI='true';
 const listed=structuredClone(c);listed.runtimeSecretKeys=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','PRIVY_APP_SECRET'];
 assert.throws(()=>validateConfig(listed,t),/required key/);
 assert(web(renderTemplate(c,t)).Secrets.some(x=>x.Name==='CHEMI_ASK_AI_GCP_KEY'&&JSON.stringify(x.ValueFrom).includes(':CHEMI_ASK_AI_GCP_KEY::')));
 c.runtimeEnvironment.CHEMI_ASK_AI_MODEL='gpt-x';assert.throws(()=>validateConfig(c,t),/CHEMI_ASK_AI_MODEL/);
 delete c.runtimeEnvironment.CHEMI_ASK_AI_MODEL;
 const prod=config('environment','prod');prod.runtimeEnvironment.CHEMI_ASK_AI='true';assert.throws(()=>validateConfig(prod,t),/CHEMI_ASK_AI can be enabled only in dev/);
 prod.runtimeEnvironment.CHEMI_ASK_AI='false';validateConfig(prod,t);
 });

 test('groups cutover flag is explicit runtime configuration, disabled by omission', async () => {
 const t=await loadTemplate('environment'),c=config();
 assert.equal(renderTemplate(c,t).Resources.TaskDefinition.Properties.ContainerDefinitions.find(x=>x.Name==='web')?.Environment.some(x=>x.Name==='KYAA_GROUPS_ENABLED'),false);
 c.runtimeEnvironment.KYAA_GROUPS_ENABLED='true';
 const rendered=renderTemplate(c,t);
 assert(rendered.Resources.TaskDefinition.Properties.ContainerDefinitions.find(x=>x.Name==='web').Environment.some(x=>x.Name==='KYAA_GROUPS_ENABLED'&&x.Value==='true'));
 c.runtimeEnvironment.KYAA_GROUPS_ENABLED='1';assert.throws(()=>validateConfig(c,t),/KYAA_GROUPS_ENABLED/);
 });

test('rewarded ad runtime values are public runtime settings; production rejects the Google test unit', async () => {
 const t=await loadTemplate('environment'),c=config();
 const web=()=>renderTemplate(c,t).Resources.TaskDefinition.Properties.ContainerDefinitions.find(x=>x.Name==='web').Environment;
 assert.equal(web().some(x=>x.Name?.startsWith('KYAA_REWARDED')),false);
 c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT='/22639388115/rewarded_web_example';c.runtimeEnvironment.KYAA_REWARDED_TICKET_EXCHANGE_ENABLED='true';
 const S={KYAA_REWARDED_AD_SESSION_TTL_SECONDS:'11',KYAA_REWARDED_AD_MIN_WATCH_SECONDS:'3',KYAA_REWARDED_AD_ISSUE_LIMIT:'5',KYAA_REWARDED_AD_ISSUE_WINDOW_SECONDS:'13',KYAA_REWARDED_AD_DAILY_CAP:'7'};
 assert.throws(()=>validateConfig(c,t),/requires KYAA_REWARDED_AD_SESSION_TTL_SECONDS/);
 for(const k of Object.keys(S)){const d={...S};delete d[k];c.runtimeEnvironment={...c.runtimeEnvironment,...S};delete c.runtimeEnvironment[k];assert.throws(()=>validateConfig(c,t),new RegExp('requires.*'+k));c.runtimeEnvironment[k]=S[k];for(const bad of ['0','-1','1.5','abc']){c.runtimeEnvironment[k]=bad;assert.throws(()=>validateConfig(c,t),/must be a positive integer/);}c.runtimeEnvironment[k]=S[k];}
 Object.assign(c.runtimeEnvironment,S);
 if(c.environment!=='prod'){validateConfig(c,t);assert(web().some(x=>x.Name==='KYAA_REWARDED_AD_UNIT'));}
 const p=config('environment','prod');p.runtimeEnvironment.KYAA_REWARDED_AD_UNIT='/22639388115/rewarded_web_example';assert.throws(()=>validateConfig(p,t),/Production forbids the Google test rewarded/);
 {const d=config('environment','dev');d.runtimeEnvironment.GA4_MEASUREMENT_ID='G-WKSF9KP5QW';assert.doesNotThrow(()=>validateConfig(d,t));d.runtimeEnvironment.GA4_MEASUREMENT_ID='G-HPXFR0PQP0';assert.throws(()=>validateConfig(d,t),/is the prod stream/);d.runtimeEnvironment.GA4_MEASUREMENT_ID='UA-1';assert.throws(()=>validateConfig(d,t),/GA4 measurement ID/);
  const q=config('environment','prod');q.runtimeEnvironment.GA4_MEASUREMENT_ID='G-WKSF9KP5QW';assert.throws(()=>validateConfig(q,t),/is the dev stream/);q.runtimeEnvironment.GA4_MEASUREMENT_ID='G-HPXFR0PQP0';assert.doesNotThrow(()=>validateConfig(q,t));}
  {const a=config('environment','prod');a.runtimeEnvironment.ADSENSE_SLOT_HOME_MID='1234567890';a.runtimeEnvironment.ADSENSE_SLOT_BOARD_SIDE='9876543210';assert.doesNotThrow(()=>validateConfig(a,t));a.runtimeEnvironment.ADSENSE_SLOT_HOME_MID='ca-pub-6764620785144038';assert.throws(()=>validateConfig(a,t),/AdSense ad unit ID/);}
 c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT='bad';assert.throws(()=>validateConfig(c,t),/KYAA_REWARDED_AD_UNIT/);
 delete c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT;assert.throws(()=>validateConfig(c,t),/requires KYAA_REWARDED_AD_UNIT/);
 c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT='/1/x';c.runtimeEnvironment.KYAA_REWARDED_TICKET_EXCHANGE_ENABLED='false';assert.throws(()=>validateConfig(c,t),/session settings require/);c.runtimeEnvironment.KYAA_REWARDED_TICKET_EXCHANGE_ENABLED='true';delete c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT;for(const k of Object.keys(S))delete c.runtimeEnvironment[k];
 c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT='/1/x';for(const flag of ['false',undefined]){if(flag===undefined)delete c.runtimeEnvironment.KYAA_REWARDED_TICKET_EXCHANGE_ENABLED;else c.runtimeEnvironment.KYAA_REWARDED_TICKET_EXCHANGE_ENABLED=flag;assert.throws(()=>validateConfig(c,t),/requires KYAA_REWARDED_TICKET_EXCHANGE_ENABLED=true/);}
 c.runtimeEnvironment.KYAA_REWARDED_AD_UNIT='/1/x';c.runtimeEnvironment.KYAA_REWARDED_TICKET_EXCHANGE_ENABLED='1';assert.throws(()=>validateConfig(c,t),/must be true or false/);
});

test('regional login flags are explicitly allowed runtime values and default to omission', async () => {
  const template = await loadTemplate('environment'), source = config();
  const flags = ['PRIVY_LINE_LOGIN_ENABLED', 'PRIVY_FACEBOOK_LOGIN_ENABLED', 'PRIVY_NAVER_LOGIN_ENABLED'];
  const webEnvironment = (rendered) => rendered.Resources.TaskDefinition.Properties.ContainerDefinitions.find((container) => container.Name === 'web').Environment;
  assert(flags.every((key) => !webEnvironment(renderTemplate(source, template)).some((entry) => entry.Name === key)));
  for (const key of flags) source.runtimeEnvironment[key] = 'true';
  assert.doesNotThrow(() => validateConfig(source, template));
  const rendered = webEnvironment(renderTemplate(source, template));
  assert(flags.every((key) => rendered.some((entry) => entry.Name === key && entry.Value === 'true')));
});

test('quiz learning defaults on in dev and production with explicit opt-out', async () => {
 const template = await loadTemplate('environment');
 const dev = config(); validateConfig(dev, template);
 assert.equal(dev.runtimeEnvironment.KYAA_FEATURE_QUIZ_LEARN, 'true');
 const disabled = config(); disabled.runtimeEnvironment.KYAA_FEATURE_QUIZ_LEARN = 'false'; validateConfig(disabled, template);
 assert.equal(disabled.runtimeEnvironment.KYAA_FEATURE_QUIZ_LEARN, 'false');
 const prod = config('environment', 'prod'); validateConfig(prod, template);
 assert.equal(prod.runtimeEnvironment.KYAA_FEATURE_QUIZ_LEARN, 'true');
 prod.runtimeEnvironment.KYAA_FEATURE_QUIZ_LEARN = 'false'; validateConfig(prod, template);
 assert.equal(prod.runtimeEnvironment.KYAA_FEATURE_QUIZ_LEARN, 'false');
});

test('FAN_SESSION_ISSUE is a public runtime setting that only accepts on or off', async () => {
  const template = await loadTemplate('environment');
  const webEnvironment = (rendered) => rendered.Resources.TaskDefinition.Properties.ContainerDefinitions.find((container) => container.Name === 'web').Environment;
  for (const environment of ['dev', 'prod']) {
    const absent = config('environment', environment);
    assert(!webEnvironment(renderTemplate(absent, template)).some((entry) => entry.Name === 'FAN_SESSION_ISSUE'));
    for (const value of ['on', 'off']) {
      const source = config('environment', environment); source.runtimeEnvironment.FAN_SESSION_ISSUE = value;
      assert.doesNotThrow(() => validateConfig(source, template));
      assert(webEnvironment(renderTemplate(source, template)).some((entry) => entry.Name === 'FAN_SESSION_ISSUE' && entry.Value === value));
    }
    for (const value of ['ON', 'OFF', 'true', 'false', '0', 'disabled', ' off']) {
      const source = config('environment', environment); source.runtimeEnvironment.FAN_SESSION_ISSUE = value;
      assert.throws(() => validateConfig(source, template), /FAN_SESSION_ISSUE must be on or off/);
    }
  }
  const secret = config(); secret.runtimeEnvironment.FAN_SESSION_ISSUE = 'off'; secret.runtimeSecretKeys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET', 'FAN_SESSION_ISSUE'];
  assert.throws(() => validateConfig(secret, template), /Use a Secrets Manager JSON key/);
});

test('SESSION_WALLET_DEFER is a public runtime setting that only accepts on or off', async () => {
  const template = await loadTemplate('environment');
  const webEnvironment = (rendered) => rendered.Resources.TaskDefinition.Properties.ContainerDefinitions.find((container) => container.Name === 'web').Environment;
  for (const environment of ['dev', 'prod']) {
    assert(!webEnvironment(renderTemplate(config('environment', environment), template)).some((entry) => entry.Name === 'SESSION_WALLET_DEFER'));
    for (const value of ['on', 'off']) {
      const source = config('environment', environment); source.runtimeEnvironment.SESSION_WALLET_DEFER = value;
      assert.doesNotThrow(() => validateConfig(source, template));
      assert(webEnvironment(renderTemplate(source, template)).some((entry) => entry.Name === 'SESSION_WALLET_DEFER' && entry.Value === value));
    }
    for (const value of ['ON', 'true', '0', ' off']) {
      const source = config('environment', environment); source.runtimeEnvironment.SESSION_WALLET_DEFER = value;
      assert.throws(() => validateConfig(source, template), /SESSION_WALLET_DEFER must be on or off/);
    }
  }
});

test('the provisional dev-only wallet xpub cannot enter production', async () => {
  const t = await loadTemplate('environment');
  const xpub = 'xpub6DXar8jpDrxoTZBrEvgTqsLQeZr2mqmKhW5GWyuPeqVpBdm9TaxRB5sR5fTqXG7oGt7vtNLRJmmqUL9zGRXT6c8URBcmACNKy3tWnL1xXAj';
  const dev = config('environment', 'dev'); dev.runtimeEnvironment.KYAA_WALLET_XPUB = xpub;
  assert.doesNotThrow(() => validateConfig(dev, t));
  const prod = config('environment', 'prod'); prod.runtimeEnvironment.KYAA_WALLET_XPUB = xpub;
  assert.throws(() => validateConfig(prod, t), /dev-only provisional/);
  dev.runtimeEnvironment.KYAA_WALLET_XPUB = 'xprv-not-public';
  assert.throws(() => validateConfig(dev, t), /public xpub/);
});

test('Telegram alerts run every minute', async () => {
  const template = JSON.parse(await readFile(new URL('../infrastructure/aws/platform/scheduled-workers.json', import.meta.url), 'utf8'));
  assert.equal(template.Resources.ScheduleTelegramAlerts.Properties.ScheduleExpression, 'rate(1 minute)');
});

test('signup raffle defaults on only in dev and validates explicit switches', async () => {
  const template = await loadTemplate('environment');
  const dev = config(); validateConfig(dev, template);
  assert.equal(dev.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE, 'true');
  const prod = config('environment', 'prod'); validateConfig(prod, template);
  assert.equal(prod.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE, 'false');
  dev.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE = 'false'; validateConfig(dev, template);
  assert.equal(dev.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE, 'false');
  dev.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE = 'invalid';
  assert.throws(() => validateConfig(dev, template), /KYAA_FEATURE_SIGNUP_RAFFLE must be true or false/);
});


test('production signup raffle accepts explicit booleans and renders the runtime flag', async () => {
  const template = await loadTemplate('environment');
  for (const value of ['true', 'false']) {
    const source = config('environment', 'prod');
    source.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE = value;
    const rendered = renderTemplate(source, template).Resources.TaskDefinition.Properties.ContainerDefinitions.find(container => container.Name === 'web').Environment;
    assert(rendered.some(entry => entry.Name === 'KYAA_FEATURE_SIGNUP_RAFFLE' && entry.Value === value));
  }
  for (const value of ['1', 'TRUE', '', true, false]) {
    const source = config('environment', 'prod');
    source.runtimeEnvironment.KYAA_FEATURE_SIGNUP_RAFFLE = value;
    assert.throws(() => validateConfig(source, template), /KYAA_FEATURE_SIGNUP_RAFFLE/);
  }
});

test('45+ runtime keys use S3 validation and deploy upload without AWS; small DEV stays inline', async () => {
  const { validateAws } = await import('./aws-platform-deploy.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'platform-large-'));
  try {
    for (const environment of ['dev', 'prod']) {
      const c = config('environment', environment);
      c.templateBucket = 'fixture-template-bucket';
      c.runtimeSecretKeys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET', 'SNS_INGEST_SECRET', ...Array.from({ length: 60 }, (_, i) => `FIXTURE_KEY_${i}_${"X".repeat(90)}`)];
      validateConfig(c, await loadTemplate('environment'));
      const file = join(dir, 'config.json');
      await writeFile(file, JSON.stringify(c));
      const result = spawnSync(process.execPath, [resolve('scripts/aws-platform-deploy.mjs'), 'deploy', '--config', file, '--out', dir], { encoding: 'utf8', env: { ...process.env, PATH: '/missing' } });
      assert.equal(result.status, 0, result.stderr);
      const plan = JSON.parse(result.stdout);
      assert.equal(plan.executed, false);
      assert((await readFile(plan.templatePath)).length > 51200);
      assert.equal(plan.deployCommand[plan.deployCommand.indexOf('--s3-bucket') + 1], c.templateBucket);
      const calls = [];
      await assert.rejects(validateAws(c, {}, plan.templatePath, (_, args) => {
        calls.push(args);
        if (args[0] === 'sts') return { Account: c.accountId };
        if (args[0] === 'acm') throw new Error('fixture stop after template validation');
        return {};
      }), /fixture stop/);
      assert.equal(calls[1][0], 's3api');
      assert.equal(calls[1][calls[1].indexOf('--expected-bucket-owner') + 1], c.accountId);
      assert(calls[2].includes('--template-url'));
      assert(!calls[2].includes('--template-body'));
      assert(calls[2].some(a => a.includes(`/releases/${environment}/templates/`)));
      c.templateBucket = undefined;
      await writeFile(file, JSON.stringify(c));
      const missing = spawnSync(process.execPath, [resolve('scripts/aws-platform-deploy.mjs'), '--config', file, '--out', dir], { encoding: 'utf8', env: { ...process.env, PATH: '/missing' } });
      assert.match(missing.stderr, /require templateBucket/);
    }
    const c = config();
    const file = join(dir, 'small.json');
    await writeFile(file, JSON.stringify(renderTemplate(c, await loadTemplate('environment'))));
    const calls = [];
    await assert.rejects(validateAws(c, {}, file, (_, args) => {
      calls.push(args);
      if (args[0] === 'sts') return { Account: c.accountId };
      if (args[0] === 'acm') throw new Error('stop');
      return {};
    }), /stop/);
    assert(calls[1].includes('--template-body'));
    assert(!deploymentCommand(c, file, 'params').includes('--s3-bucket'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('weekly rankings can be switched off in production runtime configuration', async () => {
  const template = await loadTemplate('environment');
  const production = config('environment', 'prod');
  const environment = () => renderTemplate(production, template).Resources.TaskDefinition.Properties
    .ContainerDefinitions.find(container => container.Name === 'web').Environment;
  assert.equal(environment().some(entry => entry.Name === 'CHEMI_WEEKLY_RANKINGS'), false);
  production.runtimeEnvironment.CHEMI_WEEKLY_RANKINGS = 'false';
  assert(environment().some(entry => entry.Name === 'CHEMI_WEEKLY_RANKINGS' && entry.Value === 'false'));
  production.runtimeEnvironment.CHEMI_WEEKLY_RANKINGS = 'off';
  assert.throws(() => validateConfig(production, template), /CHEMI_WEEKLY_RANKINGS/);
});

test('revamp switches default on in dev and prod web tasks and are omitted in staging', async () => {
  const template = await loadTemplate('environment');
  const keys = ['KYAA_GOODS_MENU', 'DONATION_VOTE_ENABLED'];
  const webEnv = (source) => Object.fromEntries(renderTemplate(source, template).Resources.TaskDefinition.Properties.ContainerDefinitions[0].Environment.map(({ Name, Value }) => [Name, Value]));
  for (const environment of ['dev', 'staging', 'prod']) {
    const env = webEnv(config('environment', environment));
    for (const key of keys) assert.equal(env[key], environment === 'staging' ? undefined : 'true');
  }
  const prod = config('environment', 'prod');
  const explicit = config('environment', 'prod');
  for (const key of keys) explicit.runtimeEnvironment[key] = 'false';
  const { KYAA_GOODS_MENU, DONATION_VOTE_ENABLED, ...otherProdEnv } = webEnv(prod);
  const { KYAA_GOODS_MENU: goodsOff, DONATION_VOTE_ENABLED: voteOff, ...otherExplicitEnv } = webEnv(explicit);
  assert.equal(goodsOff, 'false');
  assert.equal(voteOff, 'false');
  assert.deepEqual(otherProdEnv, otherExplicitEnv);
  for (const key of keys) {
    const off = config(); off.runtimeEnvironment[key] = 'false';
    assert.equal(webEnv(off)[key], 'false');
    const invalid = config(); invalid.runtimeEnvironment[key] = 'yes';
    assert.throws(() => validateConfig(invalid, template), new RegExp(`${key} must be true or false`));
  }
});

test('the ad click reward switch is on by default only in dev; staging and production stay off until set', async () => {
  const template = await loadTemplate('environment');
  const key = 'KYAA_AD_CLICK_REWARD_ENABLED';
  const webValue = (source) => renderTemplate(source, template).Resources.TaskDefinition.Properties.ContainerDefinitions[0].Environment.find(({ Name }) => Name === key)?.Value;
  assert.equal(webValue(config()), 'true');
  for (const environment of ['staging', 'prod']) assert.equal(webValue(config('environment', environment)), undefined);
  // Production wave 4 turns it on with the explicit key; dev can be turned off the same way.
  for (const [environment, value] of [['prod', 'true'], ['dev', 'false']]) {
    const explicit = config('environment', environment); explicit.runtimeEnvironment[key] = value;
    assert.equal(webValue(explicit), value);
  }
  const invalid = config(); invalid.runtimeEnvironment[key] = 'yes';
  assert.throws(() => validateConfig(invalid, template), new RegExp(`${key} must be true or false`));
});

test('the Privy sign-in SDK rollback switch can be set as a plain runtime value and only accepts true or false', async () => {
  const template = await loadTemplate('environment');
  const key = 'KYAA_PRIVY_SDK_ALWAYS';
  const webValue = (source) => renderTemplate(source, template).Resources.TaskDefinition.Properties.ContainerDefinitions[0].Environment.find(({ Name }) => Name === key)?.Value;
  // Absent means the new behaviour: visitors with no sign-in trace do not download the SDK.
  for (const environment of ['dev', 'staging', 'prod']) assert.equal(webValue(config('environment', environment)), undefined);
  for (const environment of ['dev', 'prod']) {
    for (const value of ['true', 'false']) {
      const explicit = config('environment', environment); explicit.runtimeEnvironment[key] = value;
      assert.equal(webValue(explicit), value);
    }
  }
  const invalid = config(); invalid.runtimeEnvironment[key] = 'yes';
  assert.throws(() => validateConfig(invalid, template), new RegExp(`${key} must be true or false`));
});

test('DEV certification secrets are injected once in dev and excluded from other environments', async () => {
  const template = await loadTemplate('environment');
  const keys = [
    'TELEGRAM_DEV_CERTIFICATION_BOT_TOKEN',
    'TELEGRAM_DEV_CERTIFICATION_CHAT_ID',
    'TELEGRAM_DEV_CERTIFICATION_WEBHOOK_SECRET',
    'TELEGRAM_DEV_CERTIFICATION_ADMIN_MAP',
  ];
  const baseKeys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET'];
  for (const environment of ['dev', 'staging', 'prod']) {
    const c = config('environment', environment);
    c.runtimeSecretKeys = baseKeys;
    const secrets = () => renderTemplate(c, template).Resources.TaskDefinition.Properties.ContainerDefinitions[0].Secrets;
    const entries = (names) => names.map((Name) => ({ Name, ValueFrom: { 'Fn::Sub': `\${RuntimeConfigSecretArn}:${Name}::` } }));
    assert.deepEqual(secrets(), entries(environment === 'dev' ? [...baseKeys, ...keys] : baseKeys));
    c.runtimeSecretKeys = [...baseKeys, keys[0]];
    if (environment === 'dev') assert.deepEqual(secrets(), entries([...baseKeys, ...keys]));
    else assert.throws(secrets, /only allowed in dev/);
  }
});

// Resolves the Fn::If / Fn::Sub / Ref subset the web task definition uses, the way CloudFormation would for these parameter values.
function resolveTemplate(template, parameters) {
  const conditions = (name) => evalCondition(template.Conditions[name]);
  const evalCondition = (node) => {
    if (node.Condition) return conditions(node.Condition);
    if (node['Fn::Not']) return !evalCondition(node['Fn::Not'][0]);
    if (node['Fn::Equals']) { const [a, b] = node['Fn::Equals'].map(resolve); return String(a) === String(b); }
    throw new Error(`Unsupported condition ${JSON.stringify(node)}`);
  };
  const resolve = (node) => {
    if (Array.isArray(node)) return node.map(resolve).filter((x) => x !== undefined);
    if (!node || typeof node !== 'object') return node;
    if (node.Ref === 'AWS::NoValue') return undefined;
    if (node.Ref) return parameters[node.Ref];
    if (node['Fn::If']) return resolve(node['Fn::If'][conditions(node['Fn::If'][0]) ? 1 : 2]);
    if (node['Fn::Sub'] && typeof node['Fn::Sub'] === 'string') return node['Fn::Sub'].replace(/\$\{(\w+)\}/g, (_, name) => parameters[name]);
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, resolve(v)]));
  };
  return resolve(template.Resources.TaskDefinition.Properties);
}

test('web heap limit is one NODE_OPTIONS entry driven by WebHeapLimitMb, never through runtimeEnvironment', async () => {
  const t = await loadTemplate('environment'), c = config();
  const web = (r) => r.Resources.TaskDefinition.Properties.ContainerDefinitions.find((x) => x.Name === 'web');
  const options = (r) => JSON.stringify(web(r).Environment).match(/"NODE_OPTIONS"/g) ?? [];
  const rendered = renderTemplate(c, t);
  assert.equal(t.Parameters.WebHeapLimitMb.Default, 0);
  assert.deepEqual(t.Conditions.HasWebHeapLimit, { 'Fn::Not': [{ 'Fn::Equals': [{ Ref: 'WebHeapLimitMb' }, '0'] }] });
  assert.equal(options(rendered).length, 1);
  const entry = web(rendered).Environment.find((x) => x['Fn::If']?.[1]?.Name === 'NODE_OPTIONS');
  assert.deepEqual(entry['Fn::If'], ['HasWebHeapLimit', { Name: 'NODE_OPTIONS', Value: { 'Fn::Sub': '--max-old-space-size=${WebHeapLimitMb}' } }, { Ref: 'AWS::NoValue' }]);
  assert.deepEqual(t.Resources.TaskDefinition.Properties.Memory['Fn::If'], ['IsProduction', '8192', '2048']);
  assert(2048 > t.Parameters.WebHeapLimitMb.Default && Number(t.Resources.TaskDefinition.Properties.Memory['Fn::If'][1]) > t.Parameters.WebHeapLimitMb.MaxValue);
  for (const ok of [0, 512, 1536, 1792]) { c.parameters.WebHeapLimitMb = ok; validateConfig(c, t); }
  for (const bad of [100, 511, 1793, 3072, 'abc']) { c.parameters.WebHeapLimitMb = bad; assert.throws(() => validateConfig(c, t), /WebHeapLimitMb|Invalid WebHeapLimitMb/); }
  const p = config('environment', 'prod');
  for (const ok of [0, 512, 1792, 2048]) { p.parameters.WebHeapLimitMb = ok; validateConfig(p, t); }
  for (const bad of [511, 2049, 3072]) { p.parameters.WebHeapLimitMb = bad; assert.throws(() => validateConfig(p, t), /WebHeapLimitMb|Invalid WebHeapLimitMb/); }
});

test('next formal deploy renders the live production web task: 8192 MB memory and NODE_OPTIONS max-old-space-size 1792, dev without NODE_OPTIONS', async () => {
  const t = await loadTemplate('environment');
  const resolved = (environment, mutate = () => {}) => {
    const c = config('environment', environment);
    mutate(c);
    const values = validateConfig(c, t);
    const task = resolveTemplate(renderTemplate(c, t), values).ContainerDefinitions.find((x) => x.Name === 'web');
    return { values, memory: resolveTemplate(renderTemplate(c, t), values).Memory, options: task.Environment.filter((e) => e.Name === 'NODE_OPTIONS') };
  };
  const prod = resolved('prod');
  assert.equal(prod.values.WebHeapLimitMb, '1792');
  assert.equal(prod.memory, '8192');
  assert.deepEqual(prod.options, [{ Name: 'NODE_OPTIONS', Value: '--max-old-space-size=1792' }]);
  const prodExplicit = resolved('prod', (c) => { c.parameters.WebHeapLimitMb = 1792; });
  assert.deepEqual(prodExplicit.options, prod.options);
  assert.deepEqual(resolved('prod', (c) => { c.parameters.WebHeapLimitMb = 2048; }).options, [{ Name: 'NODE_OPTIONS', Value: '--max-old-space-size=2048' }]);
  for (const environment of ['dev', 'staging']) {
    const nonprod = resolved(environment);
    assert.equal(nonprod.values.WebHeapLimitMb, '0');
    assert.equal(nonprod.memory, '2048');
    assert.deepEqual(nonprod.options, []);
  }
  assert.deepEqual(resolved('dev', (c) => { c.parameters.WebHeapLimitMb = 1536; }).options, [{ Name: 'NODE_OPTIONS', Value: '--max-old-space-size=1536' }]);
});

test('web memory_sample log lines become two metrics with alarms on the same SNS topic as MemoryAlarm', async () => {
  const t = await loadTemplate('environment');
  const r = t.Resources;
  const namespace = { 'Fn::Sub': 'Byus/${Environment}/Web' };
  for (const [filter, metric, field] of [['WebRssMetricFilter', 'WebRssMb', 'rssMb'], ['WebHeapUsedMetricFilter', 'WebHeapUsedMb', 'heapUsedMb']]) {
    assert.equal(r[filter].Type, 'AWS::Logs::MetricFilter');
    assert.deepEqual(r[filter].Properties.LogGroupName, { Ref: 'WebLogs' });
    assert.equal(r[filter].Properties.FilterPattern, `{ $.event = "memory_sample" && $.${field} = * }`);
    assert.deepEqual(r[filter].Properties.MetricTransformations, [{ MetricNamespace: namespace, MetricName: metric, MetricValue: `$.${field}`, Unit: 'Megabytes' }]);
  }
  for (const [alarm, metric, prod, nonprod] of [['WebRssAlarm', 'WebRssMb', 6000, 1600], ['WebHeapUsedAlarm', 'WebHeapUsedMb', 1600, 1500]]) {
    const a = r[alarm].Properties;
    assert.equal(r[alarm].Type, 'AWS::CloudWatch::Alarm');
    assert.deepEqual(a.Namespace, namespace);
    assert.equal(a.MetricName, metric);
    assert.equal(a.Statistic, 'Maximum');
    assert.equal(a.Period, 300);
    assert.equal(a.EvaluationPeriods, 2);
    assert.equal(a.ComparisonOperator, 'GreaterThanThreshold');
    assert.equal(a.TreatMissingData, 'notBreaching');
    assert.deepEqual(a.Threshold, { 'Fn::If': ['IsProduction', prod, nonprod] });
    assert.deepEqual(a.AlarmActions, r.MemoryAlarm.Properties.AlarmActions);
    assert.deepEqual(a.OKActions, r.MemoryAlarm.Properties.OKActions);
  }
  assert(6000 < Number(r.TaskDefinition.Properties.Memory['Fn::If'][1]) && 1600 < 1792 && 1600 < 2048 && 1500 < 2048);
  const thresholds = (environment) => {
    const values = validateConfig(config('environment', environment), t);
    return ['WebRssAlarm', 'WebHeapUsedAlarm'].map((name) => resolveTemplate({ Conditions: t.Conditions, Resources: { TaskDefinition: { Properties: r[name].Properties.Threshold } } }, values));
  };
  assert.deepEqual(thresholds('prod'), [6000, 1600]);
  assert.deepEqual(thresholds('dev'), [1600, 1500]);
  assert.deepEqual(thresholds('staging'), [1600, 1500]);
});

test('incident observability: ALB access log bucket, WAF request log and sampled requests are template parameters, never hand-set', async () => {
  const n = await loadTemplate('network');
  assert.equal(n.Parameters.EnableAlbAccessLogs.Default, 'true');
  assert.equal(n.Parameters.AlbAccessLogRetentionDays.Default, 30);
  const bucket = n.Resources.AlbAccessLogBucket;
  assert.equal(bucket.Properties.LifecycleConfiguration.Rules[0].ExpirationInDays.Ref, 'AlbAccessLogRetentionDays');
  assert.deepEqual(Object.values(bucket.Properties.PublicAccessBlockConfiguration), [true, true, true, true]);
  assert.equal(bucket.Properties.BucketEncryption.ServerSideEncryptionConfiguration[0].ServerSideEncryptionByDefault.SSEAlgorithm, 'AES256');
  const delivery = n.Resources.AlbAccessLogBucketPolicy.Properties.PolicyDocument.Statement.find((s) => s.Sid === 'PublicAlbLogDelivery');
  assert.equal(delivery.Principal.Service, 'logdelivery.elasticloadbalancing.amazonaws.com');
  assert.match(delivery.Resource['Fn::Sub'], /\/public-alb\/AWSLogs\/\$\{AWS::AccountId\}\/\*$/);
  assert.deepEqual(n.Resources.PublicAlb.DependsOn, ['InternetRoute', 'AlbAccessLogBucketPolicy']);
  const attrs = JSON.stringify(n.Resources.PublicAlb.Properties.LoadBalancerAttributes);
  for (const key of ['access_logs.s3.enabled', 'access_logs.s3.bucket', 'access_logs.s3.prefix']) assert(attrs.includes(key), key);
  assert(!JSON.stringify(n.Resources.InternalAlb).includes('access_logs'));
  for (const environment of ['dev', 'prod']) {
    const c = config('network', environment);
    assert.equal(validateConfig(c, n).EnableAlbAccessLogs, 'true');
    c.parameters.EnableAlbAccessLogs = 'false'; c.parameters.AlbAccessLogRetentionDays = 14; validateConfig(c, n);
    c.parameters.AlbAccessLogRetentionDays = 0; assert.throws(() => validateConfig(c, n), /AlbAccessLogRetentionDays/);
  }

  const e = await loadTemplate('edge-security');
  const sampled = [];
  JSON.stringify(e.Resources.WebAcl, (key, value) => { if (key === 'SampledRequestsEnabled') sampled.push(value); return value; });
  assert(sampled.length >= 6 && sampled.every((value) => value === true), 'every WAF rule and the ACL keep sampled requests');
  assert.equal(e.Parameters.WafLogRetentionDays.Default, 30);
  assert.equal(e.Resources.WafLogGroup.Properties.LogGroupName['Fn::Sub'], 'aws-waf-logs-byus-${Environment}');
  const logging = e.Resources.WafLogging.Properties;
  assert.equal(e.Resources.WafLogging.Condition, 'WafLogsEnabled');
  assert.match(logging.LogDestinationConfigs[0]['Fn::Sub'], /log-group:\$\{WafLogGroup\}$/);
  assert(!logging.LogDestinationConfigs[0]['Fn::Sub'].endsWith(':*'));
  assert.deepEqual(logging.RedactedFields, [{ SingleHeader: { Name: 'cookie' } }, { SingleHeader: { Name: 'authorization' } }, { QueryString: {} }]);
  for (const environment of ['dev', 'prod']) {
    const c = config('edge-security', environment);
    assert.equal(validateConfig(c, e).EnableWafLogs, 'true');
    c.parameters.WafLogRetentionDays = 7; validateConfig(c, e);
    c.parameters.WafLogRetentionDays = 31; assert.throws(() => validateConfig(c, e), /WafLogRetentionDays/);
  }
});

test('incident observability: RDS slow-query log, Performance Insights and the PostgREST pool wait are template-driven', async () => {
  const t = await loadTemplate('environment');
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters.log_min_duration_statement, '1000');
  assert.equal(t.Resources.DatabaseParameters.Properties.Parameters.shared_preload_libraries, undefined, 'preload list is the engine default (already holds pg_stat_statements); changing it would need a reboot');
  assert.equal(t.Resources.Database.Properties.EnablePerformanceInsights, true);
  assert.equal(t.Resources.Database.Properties.PerformanceInsightsRetentionPeriod, 7);
  assert.deepEqual(t.Resources.Database.Properties.EnableCloudwatchLogsExports, ['postgresql', 'upgrade']);
  assert.equal(t.Parameters.PostgrestPoolAcquisitionTimeoutSeconds.Default, 0);
  const poolEnv = (environment, seconds) => {
    const c = config('environment', environment);
    Object.assign(c.parameters, { EnablePostgrest: 'true', PostgrestImageUri: c.parameters.WebImageUri.replace('/byus/web@', '/byus/postgrest@'), PostgrestSecretArn: c.parameters.RuntimeConfigSecretArn.replace('/web-', '/postgrest-') });
    c.runtimeSecretKeys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRIVY_APP_SECRET', 'POSTGREST_SERVICE_TOKEN'];
    c.runtimeEnvironment.POSTGREST_URL = 'http://127.0.0.1:3001';
    if (seconds !== undefined) c.parameters.PostgrestPoolAcquisitionTimeoutSeconds = seconds;
    const values = validateConfig(c, t);
    const task = resolveTemplate(renderTemplate(c, t), values);
    return task.ContainerDefinitions.find((x) => x.Name === 'postgrest').Environment.filter((e) => e.Name === 'PGRST_DB_POOL_ACQUISITION_TIMEOUT');
  };
  for (const environment of ['dev', 'prod']) {
    assert.deepEqual(poolEnv(environment), [], 'default leaves PostgREST at its own 10 second wait, so merging this changes no running task');
    assert.deepEqual(poolEnv(environment, 3), [{ Name: 'PGRST_DB_POOL_ACQUISITION_TIMEOUT', Value: '3' }]);
  }
  for (const environment of ['dev', 'prod']) {
    const c = config('environment', environment);
    assert.equal(validateConfig(c, t).PostgrestPoolAcquisitionTimeoutSeconds, '0');
    c.parameters.PostgrestPoolAcquisitionTimeoutSeconds = 3; assert.equal(validateConfig(c, t).PostgrestPoolAcquisitionTimeoutSeconds, '3');
    c.parameters.PostgrestPoolAcquisitionTimeoutSeconds = 11; assert.throws(() => validateConfig(c, t), /PostgrestPoolAcquisitionTimeoutSeconds/);
  }
});

test('only DEV checks the stack itself every 5 s; staging and production keep the CLI wait', () => {
  assert.equal(watchesStackItself({ environment: 'dev' }), true);
  assert.equal(watchesStackItself({ environment: 'staging' }), false);
  assert.equal(watchesStackItself({ environment: 'prod' }), false);
});

test('a stack counts as finished only when this update reached UPDATE_COMPLETE', () => {
  const before = '2026-12-26T02:26:33.000Z';
  const now = '2026-12-26T04:11:00.000Z';
  assert.equal(stackUpdateFinished({ StackStatus: 'UPDATE_COMPLETE', LastUpdatedTime: before }, before), false, 'the previous release left this UPDATE_COMPLETE');
  assert.equal(stackUpdateFinished({ StackStatus: 'UPDATE_IN_PROGRESS', LastUpdatedTime: now }, before), false);
  assert.equal(stackUpdateFinished({ StackStatus: 'UPDATE_COMPLETE_CLEANUP_IN_PROGRESS', LastUpdatedTime: now }, before), false);
  assert.equal(stackUpdateFinished({ StackStatus: 'UPDATE_ROLLBACK_COMPLETE', LastUpdatedTime: now }, before), false);
  assert.equal(stackUpdateFinished({ StackStatus: 'UPDATE_COMPLETE', LastUpdatedTime: now }, before), true);
  assert.equal(stackUpdateFinished({ StackStatus: 'UPDATE_COMPLETE', LastUpdatedTime: now }, undefined), true, 'a stack never updated before has no LastUpdatedTime');
  assert.equal(stackUpdateFinished(undefined, before), false);
});

function fakeCli() {
  const child = new EventEmitter();
  child.killed = [];
  child.kill = (signal) => { child.killed.push(signal); setImmediate(() => child.emit('exit', null, signal)); return true; };
  return child;
}

test('DEV ends the CLI wait once this update is UPDATE_COMPLETE and reports success', async () => {
  const child = fakeCli();
  const before = '2026-12-26T02:26:33.000Z';
  const now = '2026-12-26T04:11:00.000Z';
  const looks = [
    { StackStatus: 'UPDATE_COMPLETE', LastUpdatedTime: before },
    { StackStatus: 'UPDATE_IN_PROGRESS', LastUpdatedTime: now },
    { StackStatus: 'UPDATE_COMPLETE_CLEANUP_IN_PROGRESS', LastUpdatedTime: now },
    { StackStatus: 'UPDATE_COMPLETE', LastUpdatedTime: now },
  ];
  let calls = 0;
  const spawned = [];
  const result = await deployWatchingStack({
    command: ['cloudformation', 'deploy', '--stack-name', 'fixture'], previousUpdate: before, checkMs: 1, log: () => {},
    describeStack: () => looks[Math.min(calls++, looks.length - 1)],
    spawnAws: (bin, args, options) => { spawned.push([bin, args, options.stdio]); return child; },
  });
  assert.deepEqual(result, { status: 0 });
  assert.deepEqual(child.killed, ['SIGTERM']);
  assert.equal(calls, 4);
  assert.deepEqual(spawned, [['aws', ['--no-cli-pager', 'cloudformation', 'deploy', '--stack-name', 'fixture'], 'inherit']]);
});

test('DEV keeps the CLI result when the CLI ends first or the stack read fails', async () => {
  const failing = fakeCli();
  setTimeout(() => failing.emit('exit', 255, null), 5);
  const failed = await deployWatchingStack({
    command: ['cloudformation', 'deploy'], previousUpdate: 'x', checkMs: 1, log: () => {},
    describeStack: () => ({ StackStatus: 'UPDATE_ROLLBACK_IN_PROGRESS', LastUpdatedTime: 'y' }), spawnAws: () => failing,
  });
  assert.deepEqual(failed, { status: 255 });
  assert.deepEqual(failing.killed, []);

  const unread = fakeCli();
  setTimeout(() => unread.emit('exit', 0, null), 5);
  const ok = await deployWatchingStack({
    command: ['cloudformation', 'deploy'], previousUpdate: 'x', checkMs: 1, log: () => {},
    describeStack: () => { throw new Error('throttled'); }, spawnAws: () => unread,
  });
  assert.deepEqual(ok, { status: 0 });
  assert.deepEqual(unread.killed, []);

  const stopped = fakeCli();
  setTimeout(() => stopped.emit('exit', null, 'SIGKILL'), 5);
  const killed = await deployWatchingStack({
    command: ['cloudformation', 'deploy'], previousUpdate: 'x', checkMs: 1, log: () => {},
    describeStack: () => ({ StackStatus: 'UPDATE_IN_PROGRESS', LastUpdatedTime: 'y' }), spawnAws: () => stopped,
  });
  assert.deepEqual(killed, { status: 1 }, 'a CLI stopped from outside is a failure, not a finished deploy');
});
