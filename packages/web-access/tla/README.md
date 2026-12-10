# 공급자 페일오버·쿨다운 TLA+ 모델

`web_search`의 공급자 페일오버(`routing/run.ts`)와 여러 Pi 프로세스가 같이 쓰는 쿨다운 파일(`routing/cooldowns.ts`, `~/.pi/web-access/state.json`)을 검사하는 도구다. 패키지 코드가 아니고 npm에 올라가지 않는다(`package.json`의 `files`에 없다).

```bash
packages/web-access/tla/run.sh
# TLA_JAR(기본 ~/.cache/tla/tla2tools-1.7.4.jar), TLA_MODES, TLA_INVARIANTS,
# TLA_PROCS(기본 "p1, p2"), TLA_REQ, TLA_TIME, TLA_ROT, TLA_LIVENESS(빈 값이면 종료성 검사 생략)
# 결과는 /private/tmp/web-access-tla
```

## 모델

| 동작 | 코드 |
| --- | --- |
| `Start` | 검색 하나. 경로는 `search.ts`의 `searchRoute` 셋 중 하나: Codex `auto` `[openai, exa]`, `auto`·`exa` `[exa]`, `openai` `[openai]` |
| `Check` | `activeCooldown`. 쿨다운 파일을 한 번 읽는다(파일은 rename으로만 바뀌므로 한 스텝). 자격에 묶인 쿨다운은 지금 자격과 같을 때만 유효하다 |
| `Call` | 어댑터가 자격을 다시 읽어 요청을 보내고 공급자가 답한다. 답은 `ok`, `empty`, `rate`, `auth`, `quota`, `transient`(`uncertain` 포함), `notfound`(`invalid` 포함), `abort`(사용자 중단) 중 아무것이나 |
| `SetRead`, `SetWrite` | `store.set`. 프로세스 안에서는 동기지만 프로세스 사이에서는 읽고-고치고-쓰기라 두 스텝으로 나눴다 |
| `Rotate` | 자격이 바뀐다: 새 키, `/login`, 로그아웃, OAuth 갱신. 아무 스텝 사이에나 끼어든다 |
| `Tick` | 시간이 흐른다. 쿨다운 길이는 429 1, 키 거부 3, 키 있는 소진 3, 키 없는 소진 1 단위 |

`await` 자리마다 스텝을 끊었다. `activeCooldown`의 파일 읽기와 자격 조회는 한 스텝으로 합쳤다. 그 사이의 자격 변화는 `Rotate`가 이미 다루는 경우와 같다.

`MODE`로 이 작업의 커밋별 규칙을 비교한다.

| 모드 | 커밋 | 규칙 |
| --- | --- | --- |
| `fixed` | 지금 | 경로의 마지막 공급자는 쿨다운 중에도 부른다. 쿨다운은 어댑터가 알려 준 "실제로 보낸 자격"(`markSentCredential`)에 묶는다 |
| `preRead` | `0cb8b86` | 마지막 공급자는 부른다. 자격을 요청 전에 따로 조회한다 |
| `skipLast` | `cb9e91e` | `preRead`에 더해, 쿨다운 중이면 마지막 공급자도 건너뛴다 |
| `postRead` | `ec3d10f` | 쿨다운 중이면 다 건너뛴다. 자격을 실패 뒤에 조회한다 |

## 불변식

| 이름 | 뜻 |
| --- | --- |
| `LastAlwaysTried` | 경로를 끝까지 간 검색은 마지막 공급자를 실제로 불렀다. 쿨다운만으로 검색이 실패하지 않는다 |
| `RouteOrder` | 공급자를 경로 순서대로, 각각 한 번까지만 부른다 |
| `StopsStop` | 사용자 중단, `not_found`·`invalid`, 성공 뒤에는 아무것도 부르지 않는다 |
| `ResultMatches` | 결과(성공·중단·멈춤)가 마지막 시도와 맞는다 |
| `CooldownNamesRefused` | 자격에 묶인 쿨다운(키 거부, 소진)은 공급자가 실제로 거부한 자격을 가리킨다 |
| `NoWrongSkip` | 공급자가 거부한 적 없는 자격 때문에 그 공급자를 건너뛰지 않는다 |
| `NoLostUpdate` | 다른 프로세스가 쓴 살아 있는 쿨다운을 오래된 사본으로 덮지 않는다. **위반을 예상한다**: JSON 파일은 항목 하나를 잃는 것을 받아들인다 |
| `Terminates`(시간 논리) | 시작한 검색은 끝난다 |

## 결과 (2026-12-10)

프로세스 1개, 검색 2번, 시간 3, 자격 변경 2번 상한:

| 모드 | `LastAlwaysTried` | `RouteOrder` | `StopsStop` | `ResultMatches` | `CooldownNamesRefused` | `NoWrongSkip` | `NoLostUpdate` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `fixed` | 통과 | 통과 | 통과 | 통과 | 통과 | 통과 | 통과 |
| `preRead` | 통과 | 통과 | 통과 | 통과 | **위반** | **위반** | 통과 |
| `skipLast` | **위반** | 통과 | 통과 | 통과 | **위반** | **위반** | 통과 |
| `postRead` | **위반** | 통과 | 통과 | 통과 | **위반** | **위반** | 통과 |

서로 다른 상태는 `fixed` 약 74만 개, 나머지 약 110만~150만 개다. `fixed`의 `Terminates`도 통과했다.

프로세스 2개, 검색 1번씩, 시간 2, 자격 변경 1번 상한의 `fixed`: `NoLostUpdate`만 예상대로 위반, 나머지 여섯은 통과(약 73만 개). 잃은 쿨다운 때문에 생기는 일은 그 공급자를 한 번 더 부르는 것뿐이고, 잘못 건너뛰거나(`NoWrongSkip`) 쿨다운만으로 실패하는(`LastAlwaysTried`) 일은 없다.

## 반례

- `skipLast`·`postRead`, `LastAlwaysTried`: Codex가 아닌 모델에서 Exa가 429. 다음 검색의 경로는 `[exa]`뿐인데 쿨다운이라 건너뛰고, 아무것도 부르지 않은 채 실패한다. `0cb8b86`에서 고쳤다.
- `preRead`·`skipLast`, `NoWrongSkip`: 자격 `k1`로 요청 전 조회를 마친 뒤 로그아웃되어 요청은 자격 없이 나가고 `auth`로 실패한다. 쿨다운은 거부된 적 없는 `k1`에 6시간 묶인다. 같은 `k1`으로 다시 로그인하면 Codex `auto`가 OpenAI를 건너뛴다. 이 재검증에서 찾았고, 어댑터가 보낸 자격을 오류에 붙이게(`markSentCredential`, `sentCredentialOf`) 고쳤다. 테스트: `provider-failover.test.ts`의 "does not cool down a login that came back after a request sent without one".
- `postRead`, `NoWrongSkip`: 요청이 나간 뒤 자격이 바뀌면 실패 뒤 조회가 새 자격을 읽어 쿨다운을 거기에 묶는다. 방금 고친 자격이 건너뛰어진다. `f8bf725`에서 고쳤다.
- `fixed`(프로세스 2개), `NoLostUpdate`: p1이 OpenAI 429를 받고 파일을 읽는다. p2가 Exa 429를 받아 파일에 Exa 쿨다운을 쓴다. p1이 앞서 읽은 사본에 OpenAI 쿨다운만 더해 쓰면서 Exa 쿨다운이 사라진다. 설계상 받아들인 손실이다(`routing/cooldowns.ts` 머리 주석). 2단계 할당량 장부는 SQLite 트랜잭션으로 이것을 막아야 한다.

## 모델에 넣지 않은 것

- 어댑터가 보낸 자격을 알려 주지 않을 때 실패 뒤에 조회하는 대체 경로. 두 어댑터 모두 모든 실패에 자격을 붙인다. 새 어댑터를 더할 때는 `markSentCredential`을 붙여야 이 모델의 `fixed`와 같다.
- deadline과 시도별 타임아웃 계산, 빈 결과의 내용, 오류 문구와 폴백 노트 문장(테스트가 본다).
- Exa 로컬 월 카운터(`~/.pi/exa-usage.json`), 쿨다운 파일이 깨지거나 쓸 수 없는 경우(읽기는 빈 파일로, 쓰기 실패는 무시로 처리한다).
- 프로세스 2개 구성은 상태 수 때문에 검색 1번씩, 시간 2로 줄였다.
