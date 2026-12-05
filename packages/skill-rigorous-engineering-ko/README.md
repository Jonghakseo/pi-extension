# @ryan_nookpi/pi-skill-rigorous-engineering-ko

![rigorous-engineering-ko: Principles and playbooks for bug fixes, refactors, performance, design, and blast radius.](./cover.svg)

코드 작업을 근거로 확인하면서 하게 만드는 스킬 여섯 개의 한국어판입니다. 원칙 24개의 색인 하나와, 버그 수정·리팩터링·성능·설계·영향 범위 확인의 절차 다섯 개가 들어 있습니다. Lauren Tan의 [pstack](https://github.com/cursor/plugins/tree/main/pstack)에서 핵심만 골라 Pi의 도구에 맞게 고쳤습니다.

## 설치

```bash
pi install npm:@ryan_nookpi/pi-skill-rigorous-engineering-ko
```

여섯 스킬이 함께 설치됩니다. 쓰지 않을 스킬은 `pi config`에서 하나씩 끌 수 있습니다. Picky의 Hub에서는 여섯 스킬을 한 묶음으로 켜고 끕니다. 같은 이름의 스킬이 `~/.pi/agent/skills` 등 다른 위치에 있으면 Pi는 먼저 찾은 쪽 하나만 씁니다. 기존 복사본은 지우고 설치하세요.

## 언어판

이 패키지는 한국어판입니다. 영어판은 [`@ryan_nookpi/pi-skill-rigorous-engineering-en`](../skill-rigorous-engineering-en)입니다. 스킬 이름이 같아서 둘을 함께 설치하면 Pi가 먼저 찾은 쪽만 씁니다. 하나만 설치하세요.

두 언어판은 동형이어야 하고 뜻이 같아야 합니다.

- 파일 구성이 같습니다. 한쪽에 있는 파일은 다른 쪽에도 같은 경로로 있습니다.
- 파일마다 구조가 같습니다. 제목, 문단, 단계, 목록 항목, 표의 행과 열, 코드 블록, 링크가 일대일로 대응합니다.
- 대응하는 문장은 뜻이 같습니다. 한쪽에만 있는 규칙, 예외, 예시는 없습니다.
- 스킬 이름, 명령, 파일 이름, 역할 이름은 두 언어판에서 글자 그대로 같습니다.

한쪽을 고치면 같은 변경을 다른 쪽에도 합니다. 구조가 어긋나면 저장소의 테스트 `tests/skill-rigorous-engineering.test.ts`가 실패합니다. 뜻이 같은지는 테스트가 확인하지 못합니다. 고칠 때 두 언어판을 나란히 읽고 확인합니다.

두 언어판은 같은 버전으로 함께 배포합니다. 한쪽 버전만 올리면 같은 테스트가 실패합니다.

## 들어 있는 스킬

| 스킬 | 쓰는 때 | 하는 일 |
| --- | --- | --- |
| `engineering-principles` | 한 줄 수정보다 큰 코드 작업 | 원칙 24개의 색인에서 상황에 맞는 원칙을 골라 읽고 적용합니다 |
| `bug-fix` | 원인을 모르는 버그 | 직접 재현하고, 가설을 지워 가며 원인을 찾고, 같은 표면에서 검증합니다 |
| `refactor` | 동작은 두고 구조만 바꿀 때 | 동작 계약을 먼저 고정하고, 뺄 것부터 빼고, 동작이 그대로임을 증명합니다 |
| `perf` | 느린 곳을 고치거나 측정값을 보고할 때 | 숫자를 일곱 가지 질문으로 검증하고, 변경마다 측정에 묶어 고칩니다 |
| `architect` | 코드를 쓰기 전에 형태를 정할 때 | 형태 두 개를 스케치해 고르고, 필요하면 프로토타입이나 여러 후보의 경쟁으로 넘어갑니다 |
| `blast-radius` | 변경이 다른 곳을 깨뜨리는지 볼 때 | 안전의 근거가 되는 사실 하나를 찾아 코드를 돌려 증명합니다 |

요청이 스킬 설명과 맞으면 에이전트가 알아서 불러옵니다. 직접 부르려면 `/skill:bug-fix <요청>`처럼 쓰세요.

## 따로 준비해야 하는 것

꼭 필요한 것은 없습니다. 아래는 있으면 더 잘 돌아가는 것들입니다.

- `subagent` 도구: 추적, 구현, 검증을 하위 에이전트에게 맡깁니다. `architect`의 아레나 단계에는 꼭 필요합니다. Picky의 Pickle에는 기본으로 들어 있고, Pi CLI에서는 `pi install npm:@ryan_nookpi/pi-extension-subagent`로 설치합니다.
- 앱을 조작하는 스킬: `tmux-terminal`, `chrome-cdp`, Picky의 `picky-chrome`과 `picky-device`. 버그를 실제 화면에서 재현하고 검증하는 데 씁니다.
- `git`과 `gh`: 회귀 이력과 PR 논의를 읽는 데 씁니다.

스킬별 준비와 확인 방법은 각 스킬의 `references/setup.md`에 있습니다.

## 사용 예

```text
로그인하면 가끔 세션이 풀리는데 원인 찾아서 고쳐줘
이 모듈 동작은 그대로 두고 구조만 정리해줘
목록 화면이 느린데 어디서 시간 쓰는지 재 보고 고쳐줘
방금 잰 벤치마크 숫자 믿어도 되는지 확인해줘
이 기능 만들기 전에 타입이랑 모듈 구조부터 잡아줘
결제 모듈 설계안 세 개 만들어서 비교해줘
이 PR이 다른 데 뭘 깨뜨릴 수 있는지 봐줘
```

## 하지 않는 것

- push, PR 생성, 머지를 스스로 하지 않습니다. 원본의 PR 자동화 절차는 옮기지 않았고, 커밋과 PR은 프로젝트 규칙을 따르게 했습니다.
- 모델을 지정하지 않습니다. 원본은 역할마다 모델을 정하고 서로 다른 회사의 모델로 후보와 심사를 나눕니다. 이 패키지는 `subagent`의 역할 이름만 쓰므로, 아레나의 후보와 심사자가 같은 모델일 수 있습니다.
- pstack 전체가 아닙니다. 작업을 분류해 주는 `poteto-mode`, 글쓰기 스킬, 무인 장기 실행, 검증 스킬 생성 등은 들어 있지 않습니다.

## 출처

스킬의 내용은 Lauren Tan([@poteto](https://x.com/poteto))이 만든 pstack에서 가져왔습니다. 이 패키지는 그 일부를 Pi 스킬로 옮긴 것이고, 원작자와는 관계가 없습니다.

- 원본 저장소: <https://github.com/cursor/plugins/tree/main/pstack>
- 기준 버전: 플러그인 0.15.51, 커밋 `a0ddd1a6e4d568ff68fd6a7c3612192808f19c8e`

| 이 패키지의 파일 (`skills/` 아래) | 원본 파일 (`pstack/skills/` 아래) |
| --- | --- |
| `engineering-principles/SKILL.md` | `poteto-mode/SKILL.md`의 Principles 절 |
| `engineering-principles/references/<원칙>.md` | `principle-<원칙>/SKILL.md` 24개 |
| `bug-fix/SKILL.md` | `poteto-mode/playbooks/bug-fix.md`, `poteto-mode/SKILL.md`의 Subagents 절 일부 |
| `bug-fix/references/tdd.md` | `tdd/SKILL.md` |
| `bug-fix/references/forensics.md` | `poteto-mode/playbooks/runtime-forensics.md`, `poteto-mode/playbooks/trace-forensics.md` |
| `refactor/SKILL.md` | `poteto-mode/playbooks/refactoring.md` |
| `perf/SKILL.md` | `poteto-mode/playbooks/perf-issue.md` |
| `perf/references/benchmark-checklist.md` | `benchmark-checklist/SKILL.md` |
| `perf/references/hillclimb.md` | `poteto-mode/playbooks/hillclimb.md` |
| `architect/SKILL.md` | `architect/SKILL.md` |
| `architect/references/prototype.md` | `poteto-mode/playbooks/prototype.md` |
| `architect/references/arena.md` | `arena/SKILL.md` |
| `blast-radius/SKILL.md` | `blast-radius/SKILL.md` |

원본과 달라진 점은 다음과 같습니다.

- 한국어판은 전부 한국어로 옮겼고, 영어판은 아래 변경에 맞춰 문장을 고쳤습니다.
- Cursor 전용 도구와 모델 지정을 뺐습니다. 하위 에이전트는 `subagent` 도구의 역할(`searcher`, `worker`, `verifier`, `reviewer`, `challenger`)로 바꿨고, 도구가 없을 때 직접 하는 길을 적었습니다.
- "PR 열기" 단계는 "프로젝트 규칙을 따르고, 요청 없이 push하거나 PR을 열지 않는다"로 바꿨습니다.
- 원칙은 스킬 24개가 아니라 스킬 하나의 참조 파일 24개로 묶었습니다. 원본에서 본문이 한두 줄뿐인 원칙은 설명란에 있던 규칙을 본문으로 옮겼습니다.
- 절차가 원칙 스킬을 이름으로 가리키던 곳은 그 규칙을 문장으로 풀어 썼습니다. 여섯 스킬은 서로 없어도 동작합니다.
- 아레나에 후보별 git worktree를 만들고 지우는 명령을 넣었습니다. `subagent`의 하위 에이전트는 같은 작업 폴더에서 돌기 때문입니다.
- macOS에서 쓰는 명령(`sysctl -n hw.ncpu` 등)을 더했습니다.
- 원본이 `figure-it-out` 스킬로 넘기던 크거나 여러 영역에 걸친 리팩터링은, 계획을 세워 사용자에게 한 번 확인받고 진행하는 것으로 바꿨습니다.
- 원본 절차에 없던 문장을 더한 곳이 있습니다. 디버깅 원칙 두 개(근본 원인 고치기, 전제부터 의심하기)를 `bug-fix`에 넣었고, 두세 문장뿐이던 `architect`에 단계 구분과 답변 형식을 더했고, 하위 에이전트의 보고를 직접 확인한다는 규칙과 스킬별 준비 문서를 더했습니다.

원본이 바뀌면 위 표의 원본 파일을 기준 커밋 이후의 변경과 비교해 두 언어판에 함께 반영하고, 이 절의 기준 버전을 고칩니다.

## 라이선스

MIT입니다. 원본 pstack도 MIT이고 저작권은 Lauren Tan에게 있습니다. 원문은 [LICENSE-pstack](LICENSE-pstack)에 그대로 두었습니다.
