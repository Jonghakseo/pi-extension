# architect 준비

스케치와 프로토타입 단계는 설치할 것이 없다. 아레나 단계에만 준비가 필요하다.

## 아레나 단계

| 필요한 것 | 확인 |
| --- | --- |
| `subagent` 도구 | `subagent agents`로 `worker`와 `reviewer` 역할이 있는지 본다 |
| git 저장소 (코드 후보일 때) | `git rev-parse --show-toplevel`이 경로를 내는지 본다 |

`subagent` 도구는 Picky의 Pickle에 기본으로 들어 있다. Pi CLI에서는 아래로 설치하고 `/subagents`로 기본 역할을 넣는다.

```bash
pi install npm:@ryan_nookpi/pi-extension-subagent
```

git 저장소가 아니면 worktree를 만들 수 없다. 그때는 후보마다 프로젝트 사본을 임시 디렉터리에 만들어 쓴다.

## 프로토타입 단계에서 있으면 좋은 것

시각적 결정을 확인하려면 화면을 찍고 조작할 수 있는 스킬이 있으면 좋다. `chrome-cdp`나 Picky의 `picky-chrome`이 그런 스킬이다. 없으면 프로토타입의 경로와 여는 방법을 사용자에게 알려 직접 보게 한다.
