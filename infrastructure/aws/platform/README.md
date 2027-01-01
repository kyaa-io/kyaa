# AWS 플랫폼 배포 계약

이 디렉터리는 기존 리소스를 삭제하거나 DNS를 변경하지 않는 새 CloudFormation 스택이다. 실제 계정·인증서·이미지·시크릿을 지정한 뒤 배포할 수 있으며, 코드 작성이나 로컬 검증이 AWS 배포 완료를 뜻하지 않는다. 기존 Supabase·Privy·Vercel·Lambda는 이 스택의 생성·갱신으로 전환되지 않는다.

## 스택과 순서

| 파일 / kind | 리전 | 단위 | 생성하는 리소스 |
| --- | --- | --- | --- |
| `network.json` / `network` | 서울 `ap-northeast-2` | prod 전용 1개, nonprod 공유 1개 | 2AZ VPC, public/app/isolated DB 서브넷, prod NAT 2개·nonprod NAT 1개, 외부/내부 HTTPS ALB, S3 gateway endpoint |
| `edge-security.json` / `edge-security` | 버지니아 `us-east-1` | dev/staging/prod 각각 | CloudFront용 WAF 공통 관리 규칙·IP 요청량 제한 |
| `environment.json` / `environment` | 서울 `ap-northeast-2` | dev/staging/prod 각각 | ECS/Fargate, 각 환경의 ALB 규칙/대상 그룹, S3 버킷 2개, CloudFront, Cognito, SNS/CloudWatch; RDS/PostgREST 선택 |

계정 ID는 기본값이 없다. 현재 승인된 대상은 모든 환경에서 Sallylab `996702758024`다. `ProductionAccountId`와 `NonproductionAccountId`에 같은 계정을 명시하되 prod와 nonprod VPC/스택 및 환경별 IAM·DB·버킷·시크릿을 분리한다. 배포 CLI는 지정 profile의 STS 실제 계정을 확인하고 다른 계정이면 중단한다. 프로덕션 계정에 기존 서비스가 있다는 이유로 계정 역할을 추정하지 않는다. 직접 `aws cloudformation deploy`를 실행하면 CLI의 계정·네트워크·이미지 검증을 건너뛰므로 아래 스크립트를 사용한다. 계정의 IAM/SCP 통제는 별도 운영 권한 정책이다.

1. 각 계정에 기존 ECR 저장소, 서울 ALB 인증서, `us-east-1` CloudFront 인증서, 실행 설정 JSON 시크릿을 확보한다. 도메인 검증·DNS 소유권 확인은 먼저 끝낸다.
2. 읽기 전용 inventory에서 실제 VPC·ALB·ECR·RDS·인증서·hosted zone·CloudFront origin-facing managed prefix list ID를 확인한다. 시크릿 본문·사용자·객체 목록은 조회하지 않는다.
3. `network`를 해당 계정 서울에 한 번 배포한다. prod 네트워크와 nonprod 네트워크는 서로 다른 스택/VPC다. dev·staging은 같은 `NetworkStackName`을 사용한다.
4. 환경별 `edge-security`를 같은 계정 `us-east-1`에 배포하고 `WebAclArn` 출력을 환경 설정으로 전달한다. 리전 간 CloudFormation export를 사용하지 않는다.
5. `environment`를 서울에 배포한다. dev·staging의 `ListenerPriority`는 각각 달라야 한다. 초기 `EnableDatabase=false`, `EnablePostgrest=false`를 유지한다.
6. 출력한 origin ALB DNS, 내부 ALB DNS, CloudFront DNS를 확인한 뒤 DNS 레코드를 별도 작업으로 준비한다. 현재 운영 웹 도메인의 DNS를 바꾸는 단계는 포함하지 않는다. origin DNS가 먼저 ALB를 가리켜야 CloudFront 경유 요청이 성공한다.

네트워크에는 기존 ECR이나 ACM을 새로 만들거나 인증서를 발급하는 기능이 없다. 세 환경과 prod/nonprod 역할은 설정값과 배포 전 STS 확인으로 명시한다.

## 설정 파일

자격 증명 값을 저장소나 CLI 인수에 쓰지 않는다. 구성 파일은 `work/` 등 로컬 작업 경로에 만들고, 실제 식별자를 사용한다. 아래는 형식 설명이며 가짜 운영 설정 파일은 제공하지 않는다.

| 최상위 키 | 내용 |
| --- | --- |
| `kind` | `network`, `edge-security`, `environment` 중 하나 |
| `environment` | `dev`, `staging`, `prod` 중 하나. 공유 nonprod network는 dev 또는 staging을 지정 |
| `region` | network/environment: `ap-northeast-2`; edge-security: `us-east-1` |
| `accountId` | 실제 대상 12자리 계정 ID |
| `profile` | 해당 계정의 기존 AWS CLI profile. 기본 profile 추론 없음 |
| `stackName` | 명시적 새 스택명 |
| `parameters` | 아래 CloudFormation 파라미터 이름→문자열/숫자 객체. 리스트는 쉼표로 구분한 문자열 |
| `runtimeEnvironment` | environment 전용. 아래 허용한 공개 설정만 문자열로 지정 |
| `runtimeSecretKeys` | environment 전용. 기존 runtime JSON 시크릿에서 ECS에 주입할 키 이름 배열. 기본 필수 키 3개를 포함하고 필요한 기존 앱 키를 추가 |

모든 템플릿에는 `ProductionAccountId`, `NonproductionAccountId`가 필요하다. 나머지 파라미터의 정확한 형식·기본값은 각 JSON의 `Parameters`가 기준이다. 알 수 없는 파라미터와 설정 키는 렌더 단계에서 거절한다.

| kind | 필수 추가 파라미터 | 선택 파라미터 |
| --- | --- | --- |
| network | `NetworkTier` (`prod`/`nonprod`), `AlbCertificateArn`, `CloudFrontPrefixListId` | `VpcCidr` (기본 `10.40.0.0/16`, 필요하면 별도 사설 대역 지정), `EnableAlbAccessLogs`(기본 `true`), `AlbAccessLogRetentionDays`(기본 30, 1~365) |
| edge-security | `Environment` | `RateLimitMode`(`off`·`count`·`block`, 기본 `off`. `off`이면 IP 요청량 규칙을 템플릿에서 뺀다), `RateLimitPerFiveMinutes`(IP당 5분 요청 한도, 템플릿 기본 2000, 100~2000000. 모드가 `off`면 쓰이지 않는다). 아래 절 참고. `EnableWafLogs`(기본 `true`), `WafLogRetentionDays`(기본 30, 7·14·30·60·90) |
| environment | `Environment`, `NetworkStackName`, `WebImageUri`, `WebDomainName`, `OriginDomainName`, `InternalApiDomainName`, `CloudFrontCertificateArn`, `WebAclArn`, `RuntimeConfigSecretArn`, `ListenerPriority`, `WebCallbackUrls`, `WebLogoutUrls`, `MobileCallbackUrls`, `MobileLogoutUrls` | `WebDomainAliases`, `EnableDatabase`, `EnablePostgrest`, `PostgrestImageUri`, `PostgrestSecretArn`, `PostgresEngineVersion`, `SecretKmsKeyArn`, `AlarmEmail`, `Route53HostedZoneId`, `WebHeapLimitMb`, `PostgrestPoolAcquisitionTimeoutSeconds`(기본 0 = 변수를 넣지 않음) |

`WebHeapLimitMb`(environment)는 웹 컨테이너의 Node 힙 상한(MB)이며 `NODE_OPTIONS`를 넣는 유일한 경로다. 설정에서 생략하면 dev·staging은 0, prod는 1792(배포 스크립트의 운영 기본값)로 정해진다. 0이면 `NODE_OPTIONS`를 넣지 않고, 512 이상이면 `NODE_OPTIONS=--max-old-space-size=<값>`을 넣는다. 작업 메모리보다 작게 잡아 V8이 컨테이너 한도 전에 GC를 세게 돌리게 한다: dev·staging(2048MB)은 최대 1792, prod(8192MB, 2026-12-12 4096에서 늘림, 같은 작업의 postgrest와 나눠 씀)는 최대 2048이다. 3072는 web이 3.4GB까지 차서 작업이 강제 종료됐기에(2026-12-12) 내렸다. `runtimeEnvironment`로는 `NODE_OPTIONS`를 넣을 수 없다.

웹이 1분마다 남기는 `memory_sample` 로그(`WebLogs`)를 `WebRssMetricFilter`·`WebHeapUsedMetricFilter`가 `Byus/<환경>/Web` 지표(`WebRssMb`·`WebHeapUsedMb`)로 바꾸고, `WebRssAlarm`(prod 6000MB·dev/staging 1600MB 초과)과 `WebHeapUsedAlarm`(prod 1600MB·dev/staging 1500MB 초과)이 5분 최대값이 2번 이어지면 `AlarmTopic`으로 알린다.

`WebImageUri`와 활성화한 `PostgrestImageUri`는 대상 계정의 서울 ECR `repository@sha256:64자리해시`가 필수다. `latest`나 변경 가능한 태그를 받지 않는다. x86_64 Linux 이미지여야 하며 컨테이너 UID/GID `1001:1001`로 실행할 수 있어야 한다. ECR/시크릿 메타데이터의 존재는 `validate --aws`와 `deploy --execute`가 읽기 전용으로 확인한다. 시크릿 내용·키 존재·실제 x86 아키텍처는 이 메타데이터 검증만으로 보장되지 않으므로 이미지 CI와 스테이징 부팅 검증이 필요하다.

`AlbCertificateArn`은 **서울** 인증서이며 각 환경의 `OriginDomainName`과 `InternalApiDomainName`을 포함해야 한다. 공유 nonprod ALB에는 dev·staging의 이름을 모두 포함하는 기존 인증서를 지정한다. `CloudFrontCertificateArn`은 **us-east-1**의 발급 완료(ISSUED) 인증서이며 실제 viewer 도메인 전체를 포함해야 한다. `WebDomainAliases`는 선택적인 쉼표 구분 목록이다. 미지정·빈 문자열이면 기존 `WebDomainName` 하나를 사용한다. 지정하면 canonical `WebDomainName`을 포함하고, 소문자 DNS 이름만 중복 없이 입력한다. 주소 scheme·경로·포트·wildcard·빈 항목은 거부한다. 운영의 네 도메인은 `WebDomainName=kyaa.io`, `WebDomainAliases=kyaa.io,www.kyaa.io,byus.kr,www.byus.kr`로 지정한다. `--aws` 검증은 us-east-1에서 인증서를 조회하고 모든 별칭의 SAN coverage를 확인하며, wildcard는 한 단계 하위 이름만 인정한다. CI release role bootstrap에도 해당 환경의 실제 `CloudFrontCertificateArn`을 전달한다. IAM은 이 인증서 하나의 `acm:DescribeCertificate`만 허용한다. 세 도메인은 서로 달라야 한다. environment 스택 이름은 CloudFront 리소스 이름 제한에 맞춰 최대 48자다. 웹 별칭과 origin/internal API 도메인도 겹치지 않아야 한다. 공개 origin은 외부 ALB, 내부 API 이름은 VPC에서 해석되는 private hosted zone의 내부 ALB 주소를 가리킨다. Route53 파라미터는 출력용이며 레코드를 생성하지 않는다.

### edge-security 본문 XSS 규칙

`CommonRules`의 `CrossSiteScripting_BODY`는 Count로 두고, 그 라벨(`awswaf:managed:aws:core-rule-set:CrossSiteScripting_Body`)이 붙은 요청을 `BlockCrossSiteScriptingBody`(우선순위 12)가 막는다. 예외는 `BlockOversizeBodies`의 multipart 업로드 예외(메서드·경로·`multipart/form-data;`)와 같은 문장이다. 업로드 이미지 안의 C2PA 메타데이터(`caBX` 안의 `<svg`)가 XSS로 오탐돼 업로드가 403이 났기 때문이다(2026-11-07 dev). 업로드 경로 밖의 본문 XSS 차단은 그대로다. 업로드 경로를 바꾸면 두 규칙이 같은 예외를 쓰는지 `scripts/aws-release-edge-security.test.mjs`가 확인한다.

### edge-security User-Agent 규칙

`CommonRules`의 `NoUserAgent_HEADER`는 Count로 집계하고, `BlockNoUserAgent`(우선순위 13)는 해당 라벨이 붙은 요청을 차단한다. 대소문자를 구분해 URI 경로가 `/api/telegram/`로 시작하는 요청은 이 차단에서 제외한다. 텔레그램 웹훅의 비밀 헤더 검증과 다른 WAF 규칙은 계속 적용된다. [AWS 관리형 규칙 라벨](https://docs.aws.amazon.com/waf/latest/developerguide/aws-managed-rule-groups-baseline.html)

### edge-security 환경별 요청 한도

`RateLimitMode`가 IP당 5분 요청량 규칙(`RateLimit`, 우선순위 20)의 동작을 정한다.

| 모드 | 렌더 결과 |
| --- | --- |
| `off`(기본) | `RateLimit` 없음. `CommonRules`, `BlockOversizeBodies`, `BlockCrossSiteScriptingBody`, `BlockNoUserAgent` 적용 |
| `count` | `RateLimit`이 있되 Count(집계만, 차단 없음) |
| `block` | `RateLimit`이 있고 Block(한도 초과 시 차단) |

| 환경 | 입력 | 근거 |
| --- | --- | --- |
| dev | `RateLimitMode: block`, `RateLimitPerFiveMinutes: 20000` | 팀 QA가 한 공용 IP에서 나와 5분 최대 2541건까지 관측됨(2026-11-05 dev WAF 지표). 두 키를 모두 설정에 넣어야 한다 |
| 운영 | 두 키를 넘기지 않음(= `off`) | 운영 ACL(`byus-prod-edge-security`)에는 2026-10-27에 제거된 뒤 `RateLimit`이 없다. 사용자 결정으로 IP 제한 제거를 유지한다(2026-11-05, Q-PROD-WAF-RATE) |

- 기본값이 `off`이므로 설정에 키를 넘기지 않고 운영 스택을 저장소 템플릿으로 갱신해도 차단 규칙이 되살아나지 않는다. 이때 현재 배포된 규칙 구성과의 차이는 커밋 29771ff51(11-04)의 정규식 2줄(`operator/channels` 알림 자산 경로 허용)뿐이다.
- dev를 `scripts/aws-platform-deploy.mjs`로 다시 배포할 때 `RateLimitMode: block`과 `RateLimitPerFiveMinutes: 20000`을 넘기지 않으면 규칙이 빠진다(`off`). 기존 입력 파일에는 `RateLimitMode`가 없으므로 새 입력 파일을 쓴다.
- 운영에서 규칙을 다시 켤지는 사용자 결정이다. 결정에 따라 `count` 또는 `block`과 한도를 운영 설정에 명시한다. 임의로 넣지 않는다.
- 저장소 템플릿에는 10-24 첫 커밋부터 11-05 이전까지 `RateLimit`(2000, Block)이 항상 있었다.
- 2026-10-27 제거 경위(CloudTrail, 읽기 전용 조회): 사업 계정의 IAM 사용자가 AWS CLI로 변경 세트 두 개를 만들어 실행했다. 21:35 KST `hotfix-ip-rate-count-20261027`(설명 "Disable IP rate blocking for kyaa.io; retain request metrics and existing security rules"), 21:40 KST `hotfix-remove-ip-rate-20261027`(설명 "Remove IP rate limit rule per user request; preserve all other WAF protection"). 뒤의 것이 규칙을 없앴다. 요청 원문과 당시 템플릿 본문은 확인하지 못했다.
- 운영 ACL의 규칙은 2026-11-05 쓰기 권한 프로필의 읽기로 확인했다(`CommonRules`, `BlockOversizeBodies`만 있음). `kyaa-readonly`로는 `wafv2:GetWebACL`이 막혀 다시 읽지 못한다.
- CI는 edge-security 스택을 갱신하지 않는다. `.github/workflows/aws-platform.yml`은 `cfn-lint`만 돌리고, 배포 단계는 `kind: environment`만 받는다(`scripts/aws-release.mjs`). edge-security 갱신은 사람이 수동으로 한다.

### dev에서 403을 만났을 때 구분

1. **WAF 차단**: 본문이 CloudFront의 "Request blocked" HTML이고 JSON이 아니다. dev 전 경로(`/`, `/api/health/live` 포함)가 동시에 403이면 거의 확실하다. 2026-11-05 15:05, 15:11대 보고가 이 모양이었고 같은 분에 `RateLimit` 차단 지표가 있었다. `edge-security.json`의 Block은 사용자 지정 응답이 없으므로 기본 WAF 응답이 나간다(AWS 기본 동작, 이 저장소에서 응답 원문으로 재확인한 것은 아님). 차단되면 같은 IP의 5분 합계가 한도 아래로 내려올 때까지 모든 요청이 막힌다(2026-11-05 실측 약 2~3분).
2. **앱 권한 거부**: 본문이 JSON 오류이고 특정 API·화면만 403이며 같은 시각 다른 경로는 200이다. 앱은 `FORBIDDEN`, `MEMBERS_REQUIRED`, `FANPAGE_FORBIDDEN` 같은 코드로 403을 준다(`apps/web/server/**` route 코드 기준). 이때는 WAF 지표에 차단이 없다. 예: 2026-11-05 15:17 attachment-policy 403은 같은 분 WAF 차단 0이어서 WAF가 아니었다(앱 사유 자체는 미확인).
3. **CloudFront·기타**: `environment.json`의 CustomErrorResponses는 400·403·404·405 등을 캐시하지 않게(`ErrorCachingMinTTL: 0`) 두었을 뿐 본문을 바꾸지 않는다. 위 두 경우에 맞지 않는 403(예: 오리진 접근 거부)은 응답 헤더의 `x-cache`(`Error from cloudfront`)와 요청 ID로 CloudFront 로그를 본다. 이 경우의 본문 모양은 이 저장소에서 확인하지 못했다(추측).

판정은 시각으로 한다. 403이 난 분의 지표를 읽는다. dev 웹 ACL은 CloudFront 범위라 리전은 `us-east-1`이고, ACL 이름은 `WebAcl-YenUGmRSqkEN`(dev), 규칙 이름은 `RateLimit`·`CommonRules`·`BlockOversizeBodies`다.

```sh
aws --profile kyaa-readonly --region us-east-1 --no-cli-pager cloudwatch get-metric-statistics \
  --namespace AWS/WAFV2 --metric-name BlockedRequests \
  --dimensions Name=WebACL,Value=WebAcl-YenUGmRSqkEN Name=Rule,Value=RateLimit \
  --start-time 2026-11-05T06:35:00Z --end-time 2026-11-05T09:00:00Z --period 300 --statistics Sum
```
`Rule` 값을 `ALL`로 바꾸고 `--metric-name`을 `AllowedRequests`로 바꾸면 전체 요청 수가 된다. 데이터 포인트가 없는 구간은 요청이나 차단이 없던 구간이다. 지표는 1~2분 늦게 반영될 수 있다. `kyaa-readonly`로는 `wafv2:GetWebACL`·샘플 요청 조회가 막혀 있어 IP별 요청 수는 볼 수 없다.

## 관측 설정: 접근 로그·DB 관측·풀 대기 시간

2026-12-02 06:09~06:28 인도발 자동 요청이 홈 문서를 초당 약 2회 불러 DB가 포화됐을 때 ALB·CloudFront·WAF 로그가 모두 꺼져 있어 IP·UA를 확인하지 못했다(WAF 표본도 꺼져 있어 0건). 아래는 손 설정이 아니라 템플릿 매개변수로 켠다.

| 대상 | 스택 | 매개변수 | 기본 | 결과 |
| --- | --- | --- | --- | --- |
| 공개 ALB 접근 로그 | `network` (서울, prod 1개·nonprod 1개) | `EnableAlbAccessLogs`, `AlbAccessLogRetentionDays` | `true`, 30일 | 스택이 항상 만드는 S3 버킷(SSE-S3·공개 차단·TLS 강제·수명 주기 삭제)에 `public-alb/` 접두사로 기록. 버킷 정책은 `logdelivery.elasticloadbalancing.amazonaws.com`에 이 계정·이 리전의 ALB만 허용. 내부 ALB는 켜지 않는다. `false`는 ALB 속성만 끄고 버킷과 기존 객체는 보존 기간까지 남는다 |
| WAF 요청 로그 | `edge-security` (`us-east-1`, dev/staging/prod 각각) | `EnableWafLogs`, `WafLogRetentionDays` | `true`, 30일 | CloudWatch Logs 로그 그룹 `aws-waf-logs-byus-<환경>`. 쿠키·`authorization` 헤더와 쿼리 문자열은 가린다(`RedactedFields`). 규칙·ACL의 `SampledRequestsEnabled`는 모두 `true`(3시간 표본, 추가 비용 없음) |
| RDS 느린 쿼리·성능 | `environment` | (고정) | | 파라미터 그룹 `log_min_duration_statement=1000`(ms, 동적 값, 재부팅 없음, 이미 내보내는 `postgresql` 로그로 CloudWatch에 들어감). `EnablePerformanceInsights=true`, 보존 7일(무료 구간, 재부팅·다운타임 없음) |
| PostgREST 풀 대기 | `environment` | `PostgrestPoolAcquisitionTimeoutSeconds` | `0` | `0`이면 `PGRST_DB_POOL_ACQUISITION_TIMEOUT`을 넣지 않아 PostgREST 기본 10초를 유지(머지만으로 실행 중 작업이 바뀌지 않음). `1~10`이면 그 값을 넣는다 |

- `pg_stat_statements`는 RDS 기본 `shared_preload_libraries`(`pg_stat_statements,pg_tle`)에 이미 들어 있어 재부팅이 필요 없다. 쿼리 통계는 DB 안에서 `create extension pg_stat_statements`를 한 번 해야 보이며 템플릿이 아니라 migration으로 한다.
- 풀 대기를 3초로 낮추는 값은 홈 공개 읽기가 지난 값(stale)으로 응답하게 만드는 웹 변경(INCIDENT-HOME-OUTAGE-1202)이 운영에 올라간 뒤에 설정한다. 그 전에 3초로 낮추면 풀이 찰 때 지금보다 빨리 504가 난다.
- `network`·`edge-security` 스택은 CI가 갱신하지 않으므로 운영자가 `scripts/aws-platform-deploy.mjs`로 직접 배포한다. `environment`는 기존 릴리스 경로로 배포한다. CloudFormation 실행 역할(`byus-<env>-cfn-platform-N`)은 이 저장소에 없다. 새 리소스를 만드는 `network`(S3 버킷·정책)와 `edge-security`(로그 그룹·`wafv2:PutLoggingConfiguration`·`logs:PutResourcePolicy`·`logs:CreateLogDelivery`) 배포 전에 배포 주체의 권한을 확인하고, `environment`의 RDS 변경(`rds:ModifyDBInstance`, `rds:ModifyDBParameterGroup`)은 DEV에서 먼저 성공을 확인한다.
- 로그에는 클라이언트 IP가 들어 있으므로 보존 기간을 늘릴 때는 개인정보 처리 방침과 함께 검토한다.

## 명령

`scheduled-workers.json`의 `EnableMediaProcessing`은 업로드 요청 처리만 제어하며 기본값은 `true`다. 정기 실행은 별도의 `EnableSchedules`와 소유권 검증을 따른다.

온체인 공개 조회는 `onchain_verified_snapshot`에 저장된 전체 검증 결과만 읽으며, 15분이 지난 결과는 표시하지 않는다. `onchain-dashboard` 갱신 호출에는 기존 인증·AWS 소유권 헤더와 `x-byus-onchain-stream: 1`이 필요하다. 응답은 10초마다 JSON 앞 공백을 보내며, HTTP 200만으로 성공을 판단하지 않는다. 본문을 끝까지 읽고 `{updated: boolean}`을 확인해야 한다. 검증·저장이 실패하거나 연결이 끊기면 성공으로 처리하지 않는다. 기존 클라이언트는 409로 거부한다.

갱신 시간 상한은 action 검증 420초, 전체 검증·게시 540초, 호출·route 570초, Cron Lambda 600초다. 다른 Cron 호출의 240초 제한과 CloudFront·ALB 설정은 유지한다. 새 배포 검증에서는 실제 CloudFront 경로의 첫 응답과 30초 미만 heartbeat 간격, 최종 게시 결과, 공개 조회의 검증 시각을 함께 확인한다.

운영 스케줄 배포는 최초 검증 때 기존 Vercel의 중단 응답을 확인하고 `LegacyGateRevision`을 저장한다. 같은 환경의 성공한 스택에 일치하는 검증 기록이 있을 때만 이후 Vercel 조회를 생략하며, 현재 AWS 버전과 DB 쓰기 중단 증거는 계속 검사한다. 최초 기록 저장 전에 Vercel을 종료하지 않는다. 이전 배포 스크립트로 되돌리면 Vercel 조회가 다시 필요하다.

```sh
# 기본 동작: 로컬 렌더와 배포 명령 출력. AWS 호출/리소스 변경 없음.
node scripts/aws-platform-deploy.mjs --config "$PLATFORM_CONFIG"
node scripts/aws-platform-deploy.mjs plan --config "$PLATFORM_CONFIG" --out "$PLATFORM_OUTPUT"

# 로컬 검사: 별도 설치한 cfn-lint 경로를 지정할 수 있다.
node scripts/aws-platform-deploy.mjs validate --config "$PLATFORM_CONFIG" --cfn-lint "$CFN_LINT"

# STS/CloudFormation/연결 리소스 메타데이터만 읽는 검증
node scripts/aws-platform-deploy.mjs validate --config "$PLATFORM_CONFIG" --aws

# profile/계정/환경을 같은 설정에서 읽는다. 출력에는 자격 증명 본문이 없다.
node scripts/aws-platform-deploy.mjs inventory --config "$PLATFORM_CONFIG"

# --execute가 없으면 plan과 같은 출력만 한다.
node scripts/aws-platform-deploy.mjs deploy --config "$PLATFORM_CONFIG"
# 아래 명령만 실제 생성/갱신. 배포 종료 결과까지 기다리고 실패 시 nonzero 반환.
node scripts/aws-platform-deploy.mjs deploy --config "$PLATFORM_CONFIG" --execute

node --test scripts/aws-platform-deploy.test.mjs
cfn-lint infrastructure/aws/platform/network.json infrastructure/aws/platform/environment.json infrastructure/aws/platform/edge-security.json
```

`$PLATFORM_CONFIG` 등은 호출자가 준비한 실제 로컬 파일/실행 경로를 뜻한다. 렌더 결과는 기본 `work/aws-platform/<stackName>/`에 쓰고 파일 권한을 새 파일 기준 `0600`으로 설정한다. 템플릿은 AWS inline 51,200바이트 제한 이내로 압축한다. 파라미터 JSON에는 자격 증명 **값**이 없어야 한다. 기본 plan은 파일 생성만 하고 STS까지 호출하지 않으므로 실제 계정 접근 확인은 `--aws` 또는 `--execute`로 구분한다. inventory는 동일한 완성 구성으로 실행하는 읽기 전용 진단이다.

`cfn-lint` 메타데이터 제외는 `W6001`(네트워크 출력의 의도한 재출력), `W1030`(비활성 PostgREST의 빈 선택 ARN을 IAM 스키마가 분기 없이 검사) 두 경고다. 활성 분기의 ARN은 CloudFormation Rules·파라미터 정규식·CLI·계약 테스트로 확인한다. 다른 오류와 경고를 무시하지 않는다.

## 런타임 연결

web 컨테이너는 `HOSTING_PROVIDER=aws`, `APP_ENV=<환경>`, `APP_URL=https://<WebDomainName>`, `PORT=3000`, `HOSTNAME=0.0.0.0`, `NODE_ENV=production`을 받는다. AWS에서는 공개 설정을 이미지 빌드에 넣지 않고 실행 시 지정한다. `LEGACY_DOMAIN_REDIRECT_STATUS`는 기존 proxy 계약의 `307`·`308`만 공개 runtime 값으로 허용한다. 비활성화는 이 변수를 생략하며 문자열 `disabled`를 넣지 않는다. 운영 source의 기존 byus.kr 리다이렉트는 `308`로 유지한다. 별칭을 추가해도 `APP_URL`은 canonical `WebDomainName`으로 유지하며, OAuth callback·cookie·인증의 origin 정책은 앱의 기존 계약을 따른다.

`runtimeEnvironment` 필수 키는 `PRIVY_APP_ID`, `PRIVY_APP_ENVIRONMENT` (`development`/`production`), `BYUS_DATA_ENVIRONMENT` (`development`/`production`)다. dev·staging은 development, prod는 production으로 검증한다. 나머지 공개 허용 키는 다음과 같다.

- `PRIVY_APPLE_LOGIN_ENABLED`, `PRIVY_TEST_ACCOUNT_LOGIN_ENABLED`, `WEB_PUSH_VAPID_PUBLIC_KEY`
- `FAN_SESSION_ISSUE`(`on`/`off`만 허용, 없으면 `on`. `off`는 자체 팬 세션 쿠키 발급을 끄는 비상 스위치이며 값 변경은 새 배포가 있어야 적용된다. 절차는 `docs/operations/fan-session-switch.md`)
- `SESSION_WALLET_DEFER`(`on`/`off`만 허용. 새 회원의 로그인 동기화가 지갑 노출을 기다리지 않고 회원 행을 먼저 만들게 하는 스위치. 없으면 dev 만 `on`, staging·prod 는 `off`. 헤더 `X-Kyaa-Session-Wallet: deferred` 를 보내는 새 웹에만 적용되고 모바일 앱·옛 번들은 영향 없음. 값 변경은 새 배포가 있어야 적용)
- `GIWA_CHAIN_ID`, `GIWA_RPC_URL`, `GIWA_EXPLORER_URL`, `BYUS_PASSPORT_CONTRACT_ADDRESS`, `BYUS_STAMP_CONTRACT_ADDRESS`, `BYUS_RELAYER_ADDRESS`
- `KYAA_AD_CLICK_REWARD_ENABLED`(`true`/`false`, 광고 배너 클릭 +5 마일리지. 꺼지면 배너 보상 표시가 없고 `/api/me/dukjil/ad-reward`는 404, 지급 0. 없으면 dev 에서만 `true`가 들어가고 staging·prod 는 꺼짐. 마일리지가 나가는 새 보상은 이처럼 스위치 뒤에 둠. 켜지면 비어 있는 광고 자리에 공개 협찬 배너를 배치하고 AdSense 스크립트와 광고 단위(`ADSENSE_SLOT_*`)를 끔 — 구글 광고를 보거나 누른 사람에게 보상하면 안 되고 두 단위 자리가 우리 광고 배너 자리와 같아서)
- `KYAA_PRIVY_SDK_ALWAYS`(`true`/`false`만 허용. `true` 면 로그인 흔적이 없는 방문자에게도 Privy 로그인 SDK 를 첫 HTML 에 넣는 옛 동작으로 되돌림 — 코드 수정 없이 이 값만 바꿔 다시 배포. 없으면 `false` 와 같고, 흔적 없는 방문자는 SDK 를 받지 않음. 운영 첫 반영을 `true` 로 올렸다가 Google·Apple·이메일 로그인 확인 뒤 지우는 순서도 가능)
- `KYAA_FEATURE_JJINFAN_GAUGE`(`true`/`false`, 홈 찐팬 100 게이지·`/guide/jjinfan` 도전 구역. 없으면 `BYUS_DATA_ENVIRONMENT=development`에서만 켜지고 prod는 꺼짐)
- `KYAA_REWARDED_AD_UNIT`(`/네트워크코드/광고단위`, 비어 있으면 광고 교환 버튼은 꺼짐, 단위만 있고 플래그가 없으면 meta·CSP도 열리지 않고 꺼진 상태이므로 단위와 플래그를 함께 설정), `KYAA_REWARDED_TICKET_EXCHANGE_ENABLED`(`true`/`false`,  `true`는 광고 단위와 세션 설정 5개 전부 필요: `KYAA_REWARDED_AD_SESSION_TTL_SECONDS`, `KYAA_REWARDED_AD_MIN_WATCH_SECONDS`, `KYAA_REWARDED_AD_ISSUE_LIMIT`, `KYAA_REWARDED_AD_ISSUE_WINDOW_SECONDS`, `KYAA_REWARDED_AD_DAILY_CAP`, 모두 양의 정수, 기본값 없음, 하나라도 없으면 배포 검증 실패). 런타임 값이라 같은 이미지를 dev→운영으로 승격해도 환경별로 갈리며, 운영 설정은 Google 테스트 네트워크(`/22639388115/`) 단위를 거절한다. 빌드 타임 `NEXT_PUBLIC_*`는 이 목적에도 쓰지 않는다.
- `KYAA_DAILY_TAB`(`true`/`false`, 아래 탭 '일상'·`/daily`·`/api/daily`. `true`면 MY 탭 대신 일상 탭이 되고 MY 는 프로필 메뉴로 간다. 없으면 DEV·staging·prod 모두 꺼짐(지금 탭 그대로). 화면이 확정된 뒤 `true`를 넣어 다시 배포)
- `KYAA_DAILY_CREATOR_INPUT`(`true`/`false`, 일상에서 크리에이터 본인이 자기 게시물의 장소·제품을 확인·입력. `KYAA_DAILY_TAB`도 `true`여야 하고 `true`는 DEV 에서만 받는다. 없으면 꺼짐)
- `KYAA_GOODS_MENU`(`true`/`false`, 하단 메뉴 덕질→굿즈), `DONATION_VOTE_ENABLED`(`true`/`false`, `/events/donation-vote`·관리자 투표 화면). 없으면 dev·prod 에서 `true`가 들어가고 staging 에는 키가 들어가지 않음. 명시적인 `false`로 기본값을 덮어쓸 수 있음
- `KAKAO_OAUTH_MODE`, `KAKAO_CLIENT_ID`, `KAKAO_REDIRECT_URI`, `KAKAO_ALIMTALK_ENROLLMENT_ENABLED`, `PHONE_SMS_ENROLLMENT_MODE`, `PHONE_SMS_SENDER`, `CHZZK_LIVE_ENABLED`
- `POSTGREST_URL` (활성화 시 `http://127.0.0.1:3001` 고정)

현재 web 환경 검사에서 요구하는 GIWA·계약주소 등도 실제 설정으로 제공해야 한다. 플랫폼 스크립트는 주소·RPC·OAuth 공급자 값을 추측하지 않고, 기존 앱 검증을 대체하지 않는다. `NEXT_PUBLIC_*`, AWS 정적 액세스 키, 임의 환경 변수, 공개 map의 비밀 값 주입을 허용하지 않는다.

`RuntimeConfigSecretArn`은 기존 JSON 시크릿을 참조한다. 필수 `runtimeSecretKeys`는 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PRIVY_APP_SECRET`이며 필요한 기존 선택 키(예: 이메일·SMS·Kakao·Telegram 자격 증명)는 이름만 추가한다. ECS는 `secretArn:JSON_KEY::`로 각 키를 주입한다. `POSTGREST_SERVICE_TOKEN`은 PostgREST 활성화 때 추가해야 한다. 기존 Google/Apple/Privy 자격 증명은 호출자가 제공하는 기존 시크릿·설정을 그대로 사용하며 새 값을 만들지 않는다. Cognito Google/Apple identity provider의 미확인 매핑·자격 증명은 이 템플릿에 자동 생성하지 않는다.

IAM execution role은 해당 ECR 저장소 pull, 해당 로그 그룹 쓰기, 참조한 runtime/PostgREST 시크릿 읽기만 허용한다. ECR 인증 토큰만 AWS API 요구에 따라 `Resource=*`다. task role에는 자기 환경 assets/proofs 버킷 객체와 bucket list 권한만 있고 시크릿 전체 조회 권한이나 정적 AWS 키를 주지 않는다. 기존 시크릿이 고객 관리 KMS 키를 사용하면 그 키를 `SecretKmsKeyArn`으로 명시하고 키 정책도 execution role을 허용해야 한다. 두 시크릿은 같은 지정 CMK 또는 AWS 기본 키를 사용해야 한다. 다른 CMK를 임의로 넓혀 허용하지 않는다.

실행 역할은 시크릿을 부팅 시 주입한다. 시크릿 회전 뒤에는 새 ECS 태스크 배포가 필요하다. `SecretString`/RDS master password를 CloudFormation 파라미터나 로그에 넣지 않는다.

## 헬스체크·네트워크

| 경로/포트 | 용도 | 접근 |
| --- | --- | --- |
| web `3000` `/api/health/live` | 프로세스 생존, 외부 DB의 일시 장애가 태스크 전체 교체를 유발하지 않음 | 외부 ALB SG만 task SG로 진입 |
| web `/api/health/ready` | 읽기 전용 DB 준비 상태 | 실제 배포 검증에서 따로 확인 |
| PostgREST `3001` | REST API | web는 같은 태스크 localhost; worker는 VPC 내부 ALB의 HTTPS hostname |
| PostgREST admin `3002` `/ready` | 내부 ALB의 DB 준비 상태 확인 | 내부 ALB SG만 접근 |
| RDS `5432` | PostgreSQL TLS (`rds.force_ssl=1`) | 해당 환경 task SG만 기본 허용 |

외부 ALB는 CloudFront origin-facing managed prefix list의 443만 받는다. ALB의 이름별 규칙은 `OriginDomainName`만 라우팅하며, 알 수 없는 이름은 404를 반환한다. 환경별로 자동 생성한 48자 Secrets Manager 시크릿을 CloudFront의 `X-Byus-Origin-Verify` custom header와 ALB listener 조건이 함께 참조한다. ALB는 올바른 host와 비밀 header를 모두 확인해 다른 고객의 CloudFront를 통한 origin 우회를 막는다. 값은 설정 파일이나 출력에 남기지 않는다. AWS의 distribution/rule 설정 조회 권한을 가진 운영자는 실제 header를 볼 수 있으므로 그 권한도 제한한다. 이 시크릿은 Retain이며 CloudFormation 배포 권한에 생성·조회 권한이 필요하다. 회전 시에는 CloudFront와 ALB의 새 값 수용 순서를 별도 검증한다. 내부 ALB는 VPC CIDR의 443만 받고, public IP 없는 app 서브넷의 태스크에 전달한다. ECS awsvpc 모드에서 web·sidecar는 같은 ENI/SG를 공유하므로 컨테이너별 SG가 아니라 **포트별 출발 SG 제한**으로 분리한다. worker를 연결하려면 VPC 서브넷/보안 그룹을 따로 구성하고 내부 DNS를 사용할 수 있어야 한다. 기존 Lambda를 자동으로 VPC에 넣지 않는다.

prod 서비스는 1vCPU/2GiB 태스크 2개를 2AZ에 분산하고 minHealthy 100%, max 200%, 자동 rollback circuit breaker를 사용한다. dev·staging은 각 0.5vCPU/1GiB 태스크 1개다. nonprod NAT 1개 장애 시 dev·staging 외부 통신이 동시에 끊길 수 있으며 교차 AZ NAT 통신 비용도 발생한다. DB 서브넷에는 인터넷/NAT 기본 경로가 없다.

## CloudFront·스토리지

동적 요청은 TTL min/default/max를 모두 0으로 지정하고 모든 메서드·쿠키·쿼리·Authorization을 origin으로 전달한다. `Host`만 origin 도메인으로 재작성해 서울 ALB 인증서와 맞춘다. `APP_URL`이 브라우저의 정식 도메인이며 서버 절대 URL·쿠키·OAuth 콜백은 이 값을 사용해야 한다. Next 서버 액션을 사용한다면 browser origin과 origin host 차이도 앱 설정에서 검증해야 한다. viewer-request CloudFront Function은 클라이언트가 넣은 `X-Forwarded-Host`를 실제 viewer `Host`로 덮어쓴다. 앱이 서버 액션의 browser origin을 확인할 수 있게 하되 위조된 전달 헤더는 신뢰하지 않는다.

1년 캐시 경로는 `/_next/static/*`와 `/public-assets/immutable/*`뿐이다. HTML·API·그 외 `/public-assets/*`는 저장하지 않는다. 공개 이미지 최적화 경로 `/_next/image`는 원본 URL·너비·품질 쿼리와 `Accept` 헤더별로 origin의 캐시 지시를 따르되 최대 1일 저장한다. 최소·기본 TTL은 0이므로 `private`·`no-store` 응답을 강제로 저장하지 않으며, 쿠키·Authorization은 이 경로에 전달하지 않는다. 인증이 필요한 이미지의 기존 blob API는 이 캐시에 포함하지 않는다. CloudFront 오류 응답 캐시 TTL도 0이다. 공개 assets 버킷도 S3 public access를 전부 차단하고 OAC 배포 ARN을 제한해 `public-assets/*` 객체만 읽게 한다. `public-assets/immutable/`에는 이름에 콘텐츠 해시를 넣은 변경하지 않는 객체만 업로드해야 한다. 나머지 키나 private proofs 버킷은 CloudFront origin으로 공개하지 않는다. 두 버킷 모두 암호화·버전 관리·TLS 강제·삭제 시 Retain을 적용한다. 앱의 기존 업로드/다운로드 URL은 이 스택을 생성해도 자동 전환되지 않는다.

정책 근거: AWS [origin request policy](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-request-understand-origin-request-policy.html), [관리형 모든 viewer header 전달 정책](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-origin-request-policies.html). 쿠키·인증 전달과 캐시를 분리해 로그인 응답을 공유 캐시에 저장하지 않는다.

## RDS·Cognito·후속 전환

`EnableDatabase=true`이면 PostgreSQL 17을 생성한다. 운영은 `db.t4g.medium`, Multi-AZ standby, gp3 50GB(최대 200GB 자동 증설), 암호화, 14일 PITR, 삭제 보호다. nonprod는 각 `db.t4g.small`, Single-AZ, 20GB(최대 100GB), 7일 PITR이다. logical replication을 위해 `rds.logical_replication=1`, replication slots 10, WAL senders 25, logical workers 4, worker processes 8을 설정한다. 이 항목들은 RDS PG17의 static 파라미터이므로 기존 인스턴스에 적용하면 재부팅이 필요하고, 새 생성에서는 최초 기동에 적용한다. 실제 워커 여유·메모리·이관 부하는 별도 rehearsal로 확인한다. 오류 파라미터 로깅 길이는 0이다. `idle_in_transaction_session_timeout`은 60000(60초)이다. 이 파라미터는 dynamic이라 재부팅이 필요 없다. 트랜잭션을 연 채 60초 넘게 쉬는 세션은 끊기며(SQLSTATE 25P03), 역할·세션에서 따로 지정한 값이 이 값보다 우선한다. minor는 AWS 기본 17 계열 또는 명시한 `17.x`를 사용하고 자동 minor 업그레이드만 허용한다. RDS 관리 master secret ARN만 출력한다. 앱에는 master secret을 주지 않으며, 최소 권한 DB role·스키마·데이터·JWT를 준비한 뒤 별도 PostgREST 시크릿을 제공한다. DB의 삭제/교체는 Snapshot을 남긴다. prod 삭제 보호를 끄는 것은 별도 명시적인 운영 변경이다.

[PostgREST admin server 공식 계약](https://docs.postgrest.org/en/stable/references/admin_server.html)의 별도 `/ready` 경로를 사용한다. `EnablePostgrest=true`는 RDS 생성과 독립적이다. 기존에 준비한 private PostgreSQL에 붙일 수도 있지만 DB URI는 검증된 TLS 연결이어야 한다. 별도 JSON 시크릿의 키는 `PGRST_DB_URI`, `PGRST_JWT_SECRET`, `PGRST_DB_SCHEMAS`, `PGRST_DB_ANON_ROLE`다. 일반 앱이 DB superuser를 사용하지 않도록 역할·RPC·JWT 권한은 DB 이관 단계에서 준비해야 한다. 플랫폼은 데이터 이관, replication, writer fence, cutover, 기존 JWT 호환을 구현하거나 성공으로 간주하지 않는다. DB 전환은 root의 별도 실행 절차를 따른다.

Cognito는 환경마다 새 pool·secret 없는 web/mobile client·hosted login domain을 생성한다. 클라이언트는 authorization code flow만 허용하며 앱은 PKCE S256을 사용해야 한다. 이 생성만으로 로그인 제공자·기존 계정·지갑을 옮기지 않는다. 기존 Google/Apple 공급자와 사용자의 Privy 지갑을 유지하며, Cognito provider 설정·이메일 발송·앱 PKCE 연결·계정 linking 검증은 인증 이관 단계의 선행 조건이다. 실제 콜백과 로그아웃 URL을 입력하고 로그인 전환 전 그 URL을 검증한다.

SNS email 구독은 선택이며 수신자가 확인해야 활성화된다. CloudWatch는 ECS CPU/메모리, ALB healthy count/5xx, 선택 DB CPU/남은 저장 공간을 감시한다. healthy count 데이터가 없을 때도 경보를 발생시킨다. WAF 공통 규칙과 rate limit은 새 환경의 실제 업로드·OAuth·봇 패턴으로 확인한 뒤 운영 유입을 전환해야 한다. 경보 생성과 실제 알림 수신 성공은 별도 검증이다.

PostgREST 이미지는 `Dockerfile.postgrest.aws`와 `buildspec-postgrest.yml`로 별도 생성하고 ECR digest로 고정한다. 공식 PostgREST 14.18 이미지와 AWS 공개 RDS CA bundle을 포함하며 UID 1001로 실행한다. `PGRST_DB_URI`에는 `sslmode=verify-full&sslrootcert=/etc/ssl/certs/rds-ca-bundle.crt`를 지정한다. CA 원본은 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem 이며, 인증서를 갱신할 때 AWS 원문·해시·실제 TLS 연결을 다시 확인한다.

- `CHEMI_TAB`: 케미 탭 플래그. 값이 정확히 `true`일 때만 케미 탭 버튼·페이지·API가 열리고, 없거나 다른 값이면 페이지·API가 404이고 탭 버튼이 없다. `true`/`false`만 허용하며 운영은 값을 넣지 않는다(꺼짐). `true`이면 `runtimeSecretKeys`에 `CHEMI_TAROT_SALT`(타로 뽑기 소금값, 32자 이상, 런타임 비밀 JSON의 같은 이름 키)가 있어야 배포 설정 검사를 통과한다.
- `CHEMI_WEEKLY_RANKINGS`: 케미 입구 주간 랭킹은 기본 공개한다. `false`로 설정하면 케미 입구에서 랭킹 카드 대신 기존 목록 배치를 표시한다. 질문하기와 알림은 기존 환경 설정을 따른다.
- `CHEMI_ASK_AI`: 케미 질문하기 답을 AI(Vertex AI Gemini)로 쓰는 플래그. `true`는 dev 에서만 허용하고 운영은 값을 넣지 않는다(꺼짐 = 규칙 문장). `true`이면 `runtimeSecretKeys`에 `CHEMI_ASK_AI_GCP_KEY`(Vertex AI User 권한만 가진 GCP 서비스 계정 키 JSON 또는 그 base64)가 있어야 배포 설정 검사를 통과한다. 모델을 바꿀 때만 `CHEMI_ASK_AI_MODEL`(기본 `gemini-3.5-flash-lite`)을 넣는다.
- Instagram 댓글 → DM(`/api/instagram/webhook`): 값은 `runtimeEnvironment`가 아니라 런타임 JSON 시크릿에 두고 `runtimeSecretKeys`에는 이름만 더한다. 이름은 `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_TOKEN_ENCRYPTION_KEY`(base64 32바이트), `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`, `INSTAGRAM_GRAPH_VERSION`(`vN.0`), `INSTAGRAM_APP_ORIGIN`(환경 주소, 끝 슬래시 없음) 6개다. 웹 코드가 서명 확인·DM 발송에 쓰는 이름과 글자 그대로 같아야 하며, 이름만 있고 시크릿에 키가 없으면 ECS 작업이 시작하지 못한다. 서명이 Meta 앱 시크릿으로 되는 경우에만 `INSTAGRAM_WEBHOOK_APP_SECRET`을 더한다. 필수 키가 아니라 `CHEMI_*`처럼 검사에 걸리지 않으며 환경별 `AWS_PLATFORM_CONFIG_JSON`에서 정한다. 미디어 수집 스위치 `INSTAGRAM_INTEGRATION_ENABLED`는 webhook 수신에 필요 없다.
- `KYAA_FEATURE_QUIZ_LEARN`: 서버 전용 퀴즈 학습 플래그. 서버에서는 `true`일 때 켜진다. 로컬 dev 환경 생성 및 dev·운영 배포 설정은 기본 `true`이며 명시적인 `false`로 끌 수 있다. 꺼지면 학습 RPC를 호출하지 않고 결과의 알아보기 및 관리자 힌트 입력을 숨긴다.
