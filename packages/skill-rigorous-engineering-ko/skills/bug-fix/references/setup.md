# bug-fix 준비

필수로 설치할 것은 없다. 아래는 있으면 절차가 더 잘 돌아가는 것들이다.

| 있으면 좋은 것 | 쓰는 곳 | 없을 때 |
| --- | --- | --- |
| `subagent` 도구 | 추적, 구현, 검증을 맡기기 | 모든 단계를 직접 한다 |
| 터미널 조작 스킬 (`tmux-terminal`) | TUI와 REPL에서 재현 | 비대화형 명령으로 재현할 수 있는 데까지 한다 |
| 브라우저 조작 스킬 (`chrome-cdp`, Picky의 `picky-chrome`) | 웹 UI에서 재현 | 닿지 못하는 이유를 밝히고 사용자에게 재현을 부탁한다 |
| `gh` | PR 논의 읽기 | git 기록만으로 진행한다 |
| git 저장소 | 회귀 이력 읽기 | 코드 추적과 계측만으로 가설을 세운다 |

## subagent 도구

Picky의 Pickle에는 기본으로 들어 있다. Pi CLI에서는 아래로 설치하고 `/subagents`로 기본 역할을 넣는다.

```bash
pi install npm:@ryan_nookpi/pi-extension-subagent
```

## 확인

`subagent` 도구가 있는 세션이면 `subagent agents`로 `searcher`, `worker`, `verifier` 역할이 있는지 본다. 없는 역할은 목록에서 가장 가까운 역할로 대신한다.
