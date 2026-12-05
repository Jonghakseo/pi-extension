---
name: engineering-principles
description: "한 줄 수정보다 큰 코드 작업(설계·구현·리팩터링·디버깅·리뷰)에서 판단 기준이 되는 엔지니어링 원칙을 적용할 때 사용한다."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
---

# engineering-principles

코드를 덜 쓰고, 실물로 확인하고, 문제를 구조로 없애기 위한 원칙 24개의 색인이다. 원칙 하나가 `references/` 아래 파일 하나다.

## 쓰는 방법

1. 작업을 시작할 때 아래 색인에서 지금 상황에 해당하는 원칙을 고른다. "적용할 때" 칸이 기준이다.
2. 적용할 원칙은 그 파일을 끝까지 읽는다. 색인의 한 줄만 보고 적용하지 않는다.
3. 답변에는 결정에 영향을 준 원칙의 이름과, 그 원칙 때문에 달라진 선택을 함께 적는다. 이번 세션에서 파일을 읽은 원칙만 인용한다.

사용자의 지시와 프로젝트 규칙(`AGENTS.md` 등)이 원칙과 충돌하면 사용자의 지시와 프로젝트 규칙을 따른다. 한 줄 수정이나 단순한 질문에는 이 스킬을 쓰지 않는다.

설치할 것은 없다. 원칙 파일이 모두 있는지 확인하는 방법은 [references/setup.md](references/setup.md)에 있다.

## 색인

### 기본

| 원칙 | 적용할 때 | 규칙 |
| --- | --- | --- |
| [게으름 규약](references/laziness-protocol.md) | 리팩터링할 때, diff 크기를 가늠할 때, 추상화나 계층을 더하고 싶어질 때 | 삭제하는 쪽으로 기울고, 문제를 푸는 가장 작은 변경을 한다. |
| [기초부터 생각하기](references/foundational-thinking.md) | 로직을 쓰기 전 | 핵심 타입과 자료구조, 뼈대와 기능의 순서, 동시에 움직이는 주체들이 공유하는 것을 먼저 정한다. |
| [처음부터 다시 설계하기](references/redesign-from-first-principles.md) | 기존 설계에 새 요구사항을 넣을 때 | 그 요구사항이 첫날부터 기본 전제였던 것처럼 다시 설계한다. |
| [전제부터 의심하기](references/attack-the-premise.md) | 같은 전제를 깐 수정 두 개 이상이 같은 검사에서 실패했을 때 | 그 전제를 가정하는 수정을 또 쓰기 전에, 전제를 적고 직접 시험한다. |
| [더하기 전에 빼기](references/subtract-before-you-add.md) | 추가, 리팩터링, 재작성의 순서를 정할 때 | 죽은 무게를 먼저 걷어내고 단순해진 바탕 위에 쌓는다. |
| [읽는 부담 줄이기](references/minimize-reader-load.md) | 따라가기 어려운 코드를 리뷰하거나 다듬을 때 | 계층과 숨은 상태를 세고, 호출자가 하나뿐인 래퍼를 접고, 바뀌는 상태의 범위를 줄인다. |
| [결과 중심 실행](references/outcome-oriented-execution.md) | 단계 경계가 명시된, 계획된 재작성과 마이그레이션 | 목표 아키텍처로 수렴한다. 버릴 호환 상태를 유지하지 않는다. |
| [경험 우선](references/experience-first.md) | 제품, UX, 기능 범위를 놓고 절충할 때 | 구현의 편의보다 사용자의 만족을 고른다. |
| [설계 공간 다 살피기](references/exhaust-the-design-space.md) | 선례가 없는 새 상호작용이나 아키텍처 결정 | 확정하기 전에 경쟁하는 프로토타입 2~3개를 만들어 비교한다. |
| [지렛대 만들기](references/build-the-lever.md) | 사소하지 않은 모든 작업 | 손으로 하지 말고 그 일을 하거나 증명하는 도구(코드모드, 스크립트, 생성기)를 만든다. |

### 구조

| 원칙 | 적용할 때 | 규칙 |
| --- | --- | --- |
| [도메인을 구조로 모델링하기](references/model-the-domain.md) | 상태가 있는 로직을 쓸 때, 분기가 많거나 같은 형태 가정이 여러 파일에 반복될 때 | 도메인을 흩어진 조건문이 아니라 구조(상태 기계, 타입 모델, 표나 레지스트리, 리듀서)에 담는다. |
| [경계 규율](references/boundary-discipline.md) | 검증, 오류 처리, 프레임워크 어댑터를 연결할 때 | 가드는 시스템 경계에 두고, 안쪽 타입은 믿고, 비즈니스 로직은 순수하게 둔다. |
| [타입 시스템 규율](references/type-system-discipline.md) | 정적 타입 언어에서 타입이나 시그니처를 설계할 때 | 잘못된 상태를 표현할 수 없게 하고, 원시값에 브랜드를 붙이고, 외부 데이터는 경계에서 파싱한다. |
| [연산을 멱등하게](references/make-operations-idempotent.md) | 비정상 종료(크래시)와 재시도 속에서 도는 명령, 수명 주기 단계, 루프를 설계할 때 | 몇 번을 돌리든 같은 최종 상태로 수렴하게 한다. |
| [호출부를 옮기고 옛 API 지우기](references/migrate-callers-then-delete-legacy-apis.md) | 옛 호출부가 남은 상태에서 새 내부 API를 들일 때 | 옮기기와 지우기를 한 번에 한다. |
| [공유 상태는 직렬화하기 전에 분리](references/separate-before-serializing-shared-state.md) | 동시에 움직이는 주체들이 같은 파일, 브랜치, 키, 객체에 쓸 수 있을 때 | 공유 자체를 먼저 없앤다. |

### 검증

| 원칙 | 적용할 때 | 규칙 |
| --- | --- | --- |
| [동작을 증명하기](references/prove-it-works.md) | 작업을 마친 뒤, 끝났다고 말하기 전 | 대리 지표나 "컴파일된다"가 아니라 실물로 검증한다. |
| [근본 원인 고치기](references/fix-root-causes.md) | 디버깅할 때 | 증상을 거슬러 올라가 시스템이 처음 잘못한 곳을 고친다. 가드는 그 상태가 정당할 때만 수정이다. |
| [검증 가능한 단위로 나누기](references/sequence-verifiable-units.md) | 여러 단계의 작업, 커밋과 PR을 쌓는 순서 | 각각 검사로 끝나는 작은 단위로 나누고, 하나를 검증한 뒤 다음으로 간다. |
| [구현이 아니라 동작을 테스트](references/test-behavior-not-implementation.md) | 테스트를 쓰거나, 바꾸거나, 남길지 정할 때 | 코드를 사용하는 쪽이 관찰할 수 있는 것을 단언한다. |
| [숫자를 설명하기](references/explain-the-number.md) | 측정하기 전, 측정한 숫자를 믿거나 보고하거나 그에 따라 움직이기 전 | 무엇이 그 숫자를 제한하는지 찾고, 다른 것을 측정했을 가능성을 배제한다. |

### 위임

| 원칙 | 적용할 때 | 규칙 |
| --- | --- | --- |
| [컨텍스트 창 지키기](references/guard-the-context-window.md) | 큰 출력, 긴 파일, 반복 읽기, 나눠 맡기는 계획으로 컨텍스트가 차오를 때 | 덩치 큰 일은 하위 에이전트에게 보내고 본 대화에는 요약만 둔다. |
| [사람을 기다리며 멈추지 않기](references/never-block-on-the-human.md) | 되돌릴 수 있는 작업을 두고 "X를 할까요?"라고 묻고 싶어질 때 | 진행하고, 결과를 보여 주고, 사람이 나중에 바로잡게 한다. |

### 메타

| 원칙 | 적용할 때 | 규칙 |
| --- | --- | --- |
| [교훈을 구조에 새기기](references/encode-lessons-in-structure.md) | 같은 지시를 두 번째로 쓰고 있을 때 | 글을 더 쓰지 말고 린트, 메타데이터 플래그, 런타임 검사, 스크립트로 만든다. |

## 함께 쓰는 스킬

같은 패키지의 `bug-fix`, `refactor`, `perf`, `architect`, `blast-radius`는 작업 종류별 절차다. 그 스킬이 지금 작업에 맞으면 그 절차를 따르고, 이 색인은 절차 안에서 판단이 필요할 때 본다.
