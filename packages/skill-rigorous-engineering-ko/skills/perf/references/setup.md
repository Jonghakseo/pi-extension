# perf 준비

필수로 설치할 것은 없다. 측정에는 대상 프로젝트가 쓰는 런타임의 도구를 쓴다.

## 기계 상태 확인

측정하기 전에 기계가 바쁜지 본다.

```bash
uptime                # 부하 평균
nproc                 # 코어 수 (Linux)
sysctl -n hw.ncpu     # 코어 수 (macOS)
```

## 자주 쓰는 측정 도구

설치돼 있는 것을 쓴다. 없다고 측정을 건너뛰지 않는다. 런타임에 딸린 것부터 찾는다.

| 볼 것 | 도구 |
| --- | --- |
| 프로세스별 CPU | `top`, `pidstat`(Linux) |
| 런타임 프로파일 | `node --cpu-prof`, `py-spy`, `perf`(Linux), `sample`(macOS) |
| 시스템 호출 수 | `strace -c`(Linux), `dtruss`(macOS, 권한 필요) |
| 산출물 질의 | `sqlite3` |

## 있으면 좋은 것

| 있으면 좋은 것 | 쓰는 곳 | 없을 때 |
| --- | --- | --- |
| `subagent` 도구 | 구현과 큰 산출물 파싱을 맡기기 | 직접 하고, 큰 산출물은 파일로 두고 필요한 부분만 읽는다 |
| UI를 조작하는 스킬 (`chrome-cdp`, Picky의 `picky-chrome`) | 사용자가 기다리는 경로를 화면에서 측정 | 스크립트로 잴 수 있는 경로까지만 측정하고 그 한계를 보고에 적는다 |

`subagent` 도구는 Picky의 Pickle에 기본으로 들어 있다. Pi CLI에서는 `pi install npm:@ryan_nookpi/pi-extension-subagent`로 설치하고 `/subagents`로 기본 역할을 넣는다.
