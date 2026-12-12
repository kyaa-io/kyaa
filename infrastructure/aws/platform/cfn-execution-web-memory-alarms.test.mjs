import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const template=JSON.parse(await readFile(new URL('./cfn-execution-web-memory-alarms.json',import.meta.url)));
const environment=JSON.parse(await readFile(new URL('./environment.json',import.meta.url)));
const policy=template.Resources.WebMemoryAlarmPolicy.Properties;
const [logs,alarms]=policy.PolicyDocument.Statement;
const account='996702758024',region='ap-northeast-2';
const resolve=(sub,stack)=>sub['Fn::Sub'][0].replace('${AWS::Partition}','aws').replace('${AWS::Region}',region).replace('${AWS::AccountId}',account).replace('${Stack}',stack);
const glob=(pattern,value)=>new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*')}$`).test(value);

test('the template is limited to the Sallylab account and the Seoul region',()=>{
 const [account_,region_]=template.Rules.SallylabOnly.Assertions;
 assert.deepEqual(account_.Assert['Fn::Equals'],[{Ref:'AWS::AccountId'},account]);
 assert.deepEqual(region_.Assert['Fn::Equals'],[{Ref:'AWS::Region'},region]);
 assert.deepEqual(Object.keys(template.Resources),['WebMemoryAlarmPolicy']);
});

test('the default role and stack names follow the byus-<env> convention',()=>{
 assert.equal(policy.Roles[0]['Fn::If'][2]['Fn::Sub'],'byus-${Environment}-cfn-execution');
 assert.equal(policy.PolicyName['Fn::Sub'],'byus-${Environment}-cfn-web-memory-alarms');
 for(const resource of [...logs.Resource,...alarms.Resource]) {
  assert.equal(resource['Fn::Sub'][1].Stack['Fn::If'][2]['Fn::Sub'],'byus-${Environment}-platform');
 }
});

test('the grant covers exactly the metric filter and alarm actions the environment stack needs',()=>{
 assert.equal(logs.Effect,'Allow');assert.equal(alarms.Effect,'Allow');
 assert.deepEqual(logs.Action,['logs:PutMetricFilter','logs:DeleteMetricFilter','logs:DescribeMetricFilters']);
 assert(alarms.Action.includes('cloudwatch:PutMetricAlarm'));
 assert(alarms.Action.includes('cloudwatch:DeleteAlarms'));
 assert.equal(policy.PolicyDocument.Statement.length,2);
});

// Skipped on a base whose environment template predates the web memory resources.
const hasWebMemoryResources='WebRssAlarm' in environment.Resources;
test('the environment stack defines the filters and alarms the grant is written for',{skip:!hasWebMemoryResources},()=>{
 assert.equal(environment.Resources.WebRssMetricFilter.Type,'AWS::Logs::MetricFilter');
 assert.equal(environment.Resources.WebHeapUsedMetricFilter.Type,'AWS::Logs::MetricFilter');
 for(const name of ['WebRssAlarm','WebHeapUsedAlarm']) {
  assert.equal(environment.Resources[name].Type,'AWS::CloudWatch::Alarm');
  // The grant relies on the generated logical-id-based name; a fixed AlarmName would need a new pattern here.
  assert(!('AlarmName' in environment.Resources[name].Properties),name);
 }
});

test('resources are limited to the named stack web log group and the two web memory alarms',()=>{
 const stack='byus-prod-platform';
 const resources=[...logs.Resource,...alarms.Resource];
 for(const resource of resources) {
  const pattern=resolve(resource,stack);
  assert.notEqual(pattern,'*');
  assert(!/^arn:aws:[a-z]+:\*/.test(pattern),pattern);
 }
 const logPatterns=logs.Resource.map((r)=>resolve(r,stack));
 const group=`arn:aws:logs:${region}:${account}:log-group:${stack}-WebLogs-AbCdEf123456`;
 assert(logPatterns.some((p)=>glob(p,group)));
 assert(logPatterns.some((p)=>glob(p,`${group}:*`)));
 for(const other of [`byus-dev-platform-WebLogs-x`,`${stack}-ApiLogs-x`,`${stack}-OtherLogs-x`]) {
  const arn=`arn:aws:logs:${region}:${account}:log-group:${other}`;
  assert(!logPatterns.some((p)=>glob(p,arn)),other);
 }
 const alarmPatterns=alarms.Resource.map((r)=>resolve(r,stack));
 const alarm=(name)=>`arn:aws:cloudwatch:${region}:${account}:alarm:${stack}-${name}-AbCdEf123456`;
 assert.equal(alarmPatterns.length,2);
 assert(alarmPatterns.some((p)=>glob(p,alarm('WebRssAlarm'))));
 assert(alarmPatterns.some((p)=>glob(p,alarm('WebHeapUsedAlarm'))));
 for(const other of ['DatabaseStorageAlarm','WebCpuAlarm']) {
  assert(!alarmPatterns.some((p)=>glob(p,alarm(other))),other);
 }
 assert(!alarmPatterns.some((p)=>glob(p,`arn:aws:cloudwatch:${region}:${account}:alarm:byus-dev-platform-WebRssAlarm-x`)));
 assert(!alarmPatterns.some((p)=>glob(p,`arn:aws:cloudwatch:us-east-1:${account}:alarm:${stack}-WebRssAlarm-x`)));
});
