# 리팩토링 검토안: 검사를 줄이지 않고 배포를 빠르게

상태: **1~4단계 적용, 미배포** | 조사 기준: `dd93105` | 범위: 루트 도구, 확장 28개, 스킬 패키지 8개

## 결정 제안

가장 먼저 `verify:strict`의 중복 Vitest 실행을 제거한다. 이미 두 번 도는 같은 테스트를 한 번으로 합치는 편이 변경된 패키지만 검사하도록 릴리스 정책을 바꾸는 것보다 위험이 낮다. 다음으로 단일 패키지 배포 명령을 정리하고, 제품 코드는 `subagent` 내부의 중복 한 곳부터 줄인다. 세 작업은 독립적으로 검토·되돌릴 수 있게 나눈다.

## 1. 배포 전 검증: 측정한 뒤 Vitest 두 번을 한 번으로 (우선 승인 권장)

- **현행:** 루트 `package.json`에서 `verify:strict` → `test`는 전체 Vitest와 패키지별 테스트를 실행하고, 뒤의 `coverage:check`가 같은 Vitest 파일 집합을 다시 실행한다. `vitest.config.ts`의 `coverage.include`는 커버리지를 수집할 소스만 제한한다. 실행할 테스트 목록은 두 호출에서 같다. `lefthook.yml`의 pre-push와 배포 러너 양쪽에서 이 비용을 낸다. 예를 들어 커밋 1회·푸시 1회·단일 배포 1회를 모두 거치는 경우, 전체 Vitest 호출은 현재 5회(1+2+2)에서 제안 후 3회(1+1+1)가 된다. 호출 횟수의 차이가 곧 경과 시간 단축률은 아니다.
- **변경:** strict에서 `biome:strict` → `typecheck` → 전체 Vitest **커버리지 모드 1회** → `test:packages` → `check` 순서로 실행한다. 일상 개발용 `test`, `verify`, pre-commit의 의미는 그대로 둔다. `test:packages`의 Node/Python 스위트 4개와 지정 소스별 커버리지 100% 기준을 유지한다. 병렬화나 이전 커밋 결과 재사용은 도입하지 않는다.
- **측정:** 같은 장비·Node/pnpm·의존성·캐시 조건에서 변경 전후 각각 3회 실행해 `verify:strict` 경과 시간 중앙값과 단계별 시간을 비교한다. 단일 패키지 배포에서는 검증이 줄어든 시간만 절감으로 센다. npm 인증·사람의 승인·레지스트리 전파 시간은 별도다. 현재 실측한 시간이나 이미 달성한 개선율은 없다.
- **통과 기준:** 전후 테스트 파일·케이스 집합과 패키지별 스위트가 같고 커버리지 대상·임계치가 그대로이며, 워크스페이스 검사와 모의 배포 실패 차단 테스트가 통과해야 한다. 성능 목표는 strict 중앙값 **20% 단축**(합의용 목표). 재현되지 않거나 부하성 실패가 늘면 다른 검사를 생략하지 말고 단계별 실측부터 재검토한다.

### 1단계 결과

`verify:strict`를 `biome:strict` → `typecheck` → `coverage:check` → `test:packages` → `check` 순서로 바꿨다. 같은 장비에서 순차 실행했다(Node 24.22.3, pnpm 10.24.0).

| | 성공한 3회 (초) | 중앙값 |
| --- | --- | --- |
| 변경 전 | 53.487, 51.990, 51.574 | 51.990 |
| 변경 후 | 31.255, 30.294, 32.039 | 31.255 |

- 중앙값 기준 20.7초, 39.9% 단축으로 목표 20%를 넘었다.
- 변경 전후 모두 Vitest 169개 파일, 2,281개 통과·1개 건너뜀이고, 패키지별 스위트 4개와 워크스페이스 검사 36개 패키지가 통과했다. 변경 후 커버리지는 statements 825/825, branches 630/630, functions 143/143, lines 744/744다. 전후 비교는 파일·케이스 수로 했고 테스트 이름 목록을 대조하지는 않았다.
- 변경 전 측정 4회 중 1회는 두 번째 Vitest 실행에서 `packages/task/poc.test.ts:165`가 `kill ESRCH`로 실패했다(63.018초, 표에서 제외하고 1회 더 측정). 변경 후 3회에서는 재현되지 않았지만 표본이 작아 해결됐다고 볼 수 없다. 원인은 조사하지 않았다.
- strict 게이트의 실패 순서가 바뀌었다. 워크스페이스 검사가 마지막이 됐고, 커버리지 미달과 테스트 실패가 같은 단계에서 보고된다.

## 2. 단일 패키지 배포 명령 정리 (별도 호환성 검토)

- **현행:** `pnpm run deploy <slug>`는 이미 매니페스트에서 패키지를 찾는다. 한편 `package.json`에는 패키지별 `publish:<slug>` 35개가 직접 `pnpm publish`를 호출한다. 둘은 같은 동작이 아니다. 후자에는 러너의 자동 patch, 대상 확인 dry-run, 게시 후 Registry 재조회가 없다. `task`는 매니페스트는 있으나 개별 스크립트가 없는 PoC다.
- **변경:** 일반적인 단일 배포의 공식 경로를 기존 `deploy`로 한정한다. README와 `.agents/skills/release-pi-extension/SKILL.md`에서 대체법과 **자동 patch 차이**를 알린다. 외부 자동화 사용자가 있는지 확인하고, 사용 중인 기존 명령은 전환 기간 동안 종전 의미를 유지한다. 신규 별칭 추가를 멈춘다. 삭제는 처음에는 별도 변경으로 미뤘고, 이후 승인을 받아 이번에 함께 했다(아래 결과). `publish:all`이나 전체 dry-run을 단일 배포로 치환하지 않으며 배포 가능 대상도 이 작업으로 늘리지 않는다.
- **통과 기준:** 새 패키지에 루트 스크립트 추가 없이 대상으로 지정할 수 있고, 잘못된 slug·버전·검증 실패나 dry-run 불일치에서 게시하지 않는다. `tests/deploy-package.test.ts`의 모의 Registry로 단일 대상, PTY 승인, 게시 후 재조회를 검사한다. 실제 npm 게시 없이 검토하며, 버전·태그·기존 명령의 의미를 조용히 바꾸지 않는다.

### 2단계 결과

- `scripts/deploy-package.mjs`: 게시를 시도하기 전(검증, dry-run, 게시 직전 Registry 확인)에 실패하면 자동으로 올린 patch 버전을 되돌린다. 이전에는 실패해도 `package.json`에 올린 버전이 남았다. 게시를 시도한 뒤에는 Registry에 올라갔을 수 있으므로 되돌리지 않는다. 그 사이 파일이 달라졌으면 건드리지 않는다.
- `tests/deploy-package.test.ts`: 검증 실패·dry-run 실패·게시 직전 Registry 확인 실패 시 버전 복원, 게시 시도 후 버전 유지, 실행 중 바뀐 `package.json` 보존을 검사한다. Ctrl+C로 중단하면 되돌리지 않는다.
- `README.md`와 릴리스 스킬에 `deploy`가 표준 경로이고 `publish:<slug>`는 추가하지 않는다고 적었다.
- 패키지별 `publish:<slug>` 35개를 `package.json`에서 삭제했다. 저장소 안에서 참조하는 곳은 없었다. 저장소 밖의 사용처는 확인하지 않았다. 전체 대상인 `publish:dry-run`, `publish:all`은 남겼다.

## 3. 제품 코드: `subagent` 안에서 중복 동작 하나를 통합 (별도 PR)

- **선정 이유:** `packages/subagent/commands.ts`와 `tool-execute.ts` 양쪽에 `refreshDisplayTaskInBackground`가 있다. 비동기 요약이 늦게 도착했을 때 유효성을 확인하고 위젯을 갱신하는 절차를 두 곳에서 유지한다. 단순히 2천 줄짜리 파일을 분할하는 것과 달리 실제 수정 지점이 2개에서 1개로 줄어든다.
- **변경 경계:** 패키지 내부에서 갱신 절차만 합치고, 호출 경로의 `humanOnly` 이력 기록 차이는 명시적으로 보존한다. 모델 레지스트리 메서드는 두 경로 모두 바인딩해서 넘긴다. 세션 복원·실행 스케줄링·배치 완료 로직이나 공개 도구 이름/응답 형식은 바꾸지 않는다.
- **통과 기준:** 명령 및 도구 경로 각각에서 정상 갱신, 늦은 응답 무시, `humanOnly` 이력 처리를 회귀 테스트로 고정한다. 기존 `display-task`, 명령/도구 통합, 세션 복원 테스트 및 `pnpm run check`를 통과하고 새 내부 모듈이 있다면 대상 tarball에도 포함되는지 확인한다.

### 3단계 결과

- `refreshDisplayTaskInBackground`를 `run-utils.ts` 한 곳으로 합쳤다. 합치기 전과 같이 명령 경로는 `humanOnly` 실행을 세션 이력에 쓰지 않고, 도구 경로는 `recordHumanOnly` 옵션으로 항상 기록한다. 명령으로 `humanOnly`로 시작한 실행을 도구로 이어 가면 `deliveryMode`가 그대로 남기 때문이다. 도구 경로도 이제 모델 레지스트리 메서드를 바인딩해서 넘긴다.
- 이 로직에는 테스트가 없었다. `subagent-display-task-refresh.test.ts`에 7개를 추가했다(정상 갱신과 이력 기록, 바인딩, `humanOnly` 생략, `recordHumanOnly` 기록, 늦은 응답 무시, 요약 생략 조건, 요약 실패). 도구 호출부가 `recordHumanOnly`를 넘기는지는 `subagent-commands-tool-integration.test.ts`의 테스트 1개가 검사한다.
- 실제 코드에서 쓰지 않는 export를 지웠다. `utils/string-utils.ts` 15개(`normalizeWhitespace`만 남김), `utils/time-utils.ts` 4개, `utils/format-utils.ts` 5개, `constants.ts` 상수 5개, `updatePixelWidget`, `makeInheritedSessionCopy`, `parseSubagentCommandVerb`. 지운 함수만 검사하던 테스트도 함께 지웠다. 진입점은 `pi.extensions`의 `index.ts` 하나지만, `exports`가 없어 배포된 파일은 경로로 직접 import할 수 있다. 저장소 안에는 그런 사용처가 없다. Picky가 `subagent` 소스를 파일 단위로 복사해 쓰므로, 다음에 가져올 때 지운 함수와 겹치는지 확인해야 한다.
- 전체 게이트 통과: Vitest 170개 파일, 2,185개 통과·1개 건너뜀(지운 함수의 테스트 107개가 줄고 11개가 늘었다), 워크스페이스 검사 36개 패키지. 커버리지 100%는 `vitest.config.ts`에 지정한 소스 기준이며 `packages/subagent`와 `scripts/deploy-package.mjs`는 그 대상이 아니다. 이 두 곳의 근거는 타입 검사와 위 테스트다.
- **하지 않은 것:** 다른 패키지의 미사용 export(`memory-layer/storage.ts`, `vcc-ko` 등)는 직접 확인하지 않아 지우지 않았다.

## 4. `bash-async` 단계적 종료 (안내 적용, 코드 삭제는 보류)

`enhanced-bash/background`는 `bash-async`의 복사본에 가깝고, 프로젝트 신뢰 셸 설정 같은 수정이 `enhanced-bash`에만 들어가 있다. `bash-async`를 종료하고 `enhanced-bash`로 안내하는 것이 중복을 가장 많이 줄인다. 종료 표기와 함께 저장소 안의 안내를 맞췄다. 아래 세 항목은 변경 전 상태다.

- **도구 이름이 다르다.** `bash-async`는 `bash_async` 도구를 등록하고, `enhanced-bash`는 내장 `bash`를 대체해 백그라운드 실행을 제공한다. 그대로 바꿔 끼울 수 없다.
- **`bash_async`를 쓰라고 안내하는 곳:** `skill-tmux-terminal`의 `SKILL.md`·`README.md`, `skill-skill-creator`의 `SKILL.md`. 문구를 바꾸면 `bash-async`만 설치한 사용자에게는 틀린 안내가 된다.
- **`task` 패키지:** README가 워커용으로 `bash-async` 설치를 안내하고, `poc.test.ts`가 실제 `bash_async` 명령을 실행한다.
- **적용:** `bash-async` README와 루트 README에 종료를 표기하고 설치 목록에서 뺐다. 스킬 2개와 `task` README는 `enhanced-bash`의 `bash`(`runInBackground`)와 `bash_async`를 함께 안내해 어느 쪽을 설치했어도 맞는 문구로 바꿨다.
- **남은 것:** `bash-async` 코드와 테스트는 그대로다. `task`의 `poc.test.ts`가 저장소 안의 `bash-async`를 실제로 실행하므로 코드를 지우려면 이 테스트를 먼저 옮겨야 한다. 바뀐 README와 스킬은 각 패키지를 배포해야 npm에 반영된다. npm deprecate는 외부 쓰기라 하지 않았다.
- **그 전까지:** `bash-async`를 고칠 때는 `enhanced-bash/background`에도 같은 수정이 필요한지 확인한다. `enhanced-bash`에만 들어간 셸 설정 수정을 `bash-async`에 옮길지는 종료 시점에 따라 정한다.

## 진행·복구 원칙

1단계에는 검증 스크립트와 설명만, 2단계에는 명령 호환성만, 3단계에는 `subagent` 동작 하나만 담는다. 테스트 누락·커버리지 약화·동작 차이가 발견되면 해당 변경만 되돌린다. 특히 1단계 비교 중에는 pre-push와 배포 러너가 모두 기존과 같은 `verify:strict` 진입점을 쓰게 유지한다. 나머지 패키지에는 파일 크기 기준으로 일괄 리팩토링을 적용하지 않는다. 파일럿 이후 같은 로직을 여러 번 고친 이력, 실패 빈도, 독립 설치에 미치는 영향을 근거로 다음 후보를 정한다.

## 이번에 하지 않을 일

- (4단계 방향이 정해지기 전의 판단) `bash-async`와 `enhanced-bash/background`에는 동일한 `async-task-provider.ts`, `delivery-guard.ts`가 있지만 두 패키지는 독립 설치된다. `enhanced-bash`는 내장 `bash`를 대체하며 README가 `bash-async`와의 동시 로드를 금한다. 셸 설정에 프로젝트 신뢰 여부를 전달하는 방식도 다르다. 공통 런타임 패키지를 발행하거나 서로를 직접 import하지 않는다. `delivery-guard.ts`는 `subagent`에서도 동일하다. 다음에 같은 수정이 다시 필요하면 런타임 의존성을 만들기보다 여러 구현에 같은 입력·기대값을 적용하는 테스트부터 검토한다.
- deprecated 확장과 `task` PoC는 기존 검증 범위에 두되 일괄 재작성·삭제·배포하지 않는다. 스킬 전용 패키지도 확장용 진입점 기준으로 재구성하지 않는다.
- 변경 파일 기반 부분 검증, Git 훅 완화, 새 빌드 시스템, 다중 패키지 자동 게시 도입은 보류한다. 1단계 실측 뒤에도 배포 준비가 병목일 때 별도 제안한다.

**남은 일:** 변경된 패키지 배포(`subagent`, `bash-async`, `skill-tmux-terminal`, `skill-skill-creator`, `task`는 PoC라 제외), npm deprecate 여부, `bash-async` 코드 삭제 시점.
