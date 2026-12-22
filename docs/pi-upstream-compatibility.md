# Pi 업스트림 호환성 조사

이 문서는 `pi-extension` 모노레포를 Pi 본체의 다음 릴리스에 맞춰 업데이트할 때 같은 조사를 반복하지 않기 위한 기준 문서다.

## 1.11.0 업데이트 조사 (2026-12-23)

npm 최신이 `1.11.0`이다. 저장소 SDK를 `1.8.0 → 1.11.0`으로 올렸고 전역 설치는 바꾸지 않았다. coding-agent, pi-ai, pi-tui, agent [CHANGELOG](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md)의 `1.9.0`, `1.9.1`, `1.10.0`, `1.11.0`을 읽고, 판단이 갈리는 항목은 `1.8.0`/`1.11.0` dist를 비교했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| `1.9.1` 시스템 프롬프트에 현재 모델을 알리는 `model` 섹션 추가, `1.10.0` `before_agent_start`에서도 모델 전환을 반영 | `cc-system-prompt`는 Pi 프롬프트를 세션에 한 번만 reminder로 주입해, 모델을 바꾸면 이전 모델 이름이 남는다. `model` 섹션을 reminder에서 빼고 매 실행 새로 만드는 시스템 프롬프트에 붙였다. `memory-layer`와 `subagent` persona는 매 실행 `event.systemPrompt`에 덧붙이므로 영향 없음. |
| `1.10.0` `openai-codex`에 GPT-6.3 Astra 추가 | [Codex speed 문서](https://developers.openai.com/codex/speed)가 Fast mode 지원 모델로 명시해 `codex-fast-mode` 대상에 추가했다. 실제 요청 검증은 하지 않았다. |
| coding-agent `1.10.0` Breaking: `codemode`의 `reachesTools`가 빈 목록을 반환 | `reachesTools` 사용처 없음. |
| pi-tui `1.11.0` Breaking: `Spacer.render()`가 `readonly string[]` 반환 | `Spacer`는 자식 컴포넌트로만 쓴다. typecheck 통과. |
| `1.11.0` `@` 파일 완성이 `@` 없는 경로를 삽입, `AutocompleteItem.trigger` 추가([#12758](https://github.com/earendil-works/pi/issues/12758)) | `subagent` 멘션 provider는 `>`만 직접 처리하고 나머지 항목은 그대로 넘긴다. `trigger` 처리는 `Editor`가 하므로 영향 없음. `ask-user-question` 입력란의 `@` 완성도 같은 동작을 상속한다. |
| `1.11.0` 파일 도구가 경로 앞 `@`와 유니코드 공백을 유지 | 앞의 `@`를 떼는 우회 코드가 저장소에 없다. |
| `1.11.0` `Box`가 배경 함수를 매 렌더 호출하지 않음([#13061](https://github.com/earendil-works/pi/pull/13061)) | `until`, `web-access`의 배경 함수는 테마만 읽는다. 테마가 바뀌면 Pi가 `invalidate()`를 호출한다. |
| `1.11.0` Claude Opus 5.6, Sonnet 5.6 추가 | `task`의 anthropic 기본값(`claude-sonnet-5-5`, `claude-opus-5-5`)은 제품 결정이라 바꾸지 않았다. |
| `1.11.0` provider가 API별 구현 목록(`chatApis` 등)으로 라우팅, `models.json`의 decision 모델 선언 | `codex-fast-mode`는 `api`와 `streamSimple`만 덮어쓴다. `task`의 classifier 조회 API는 그대로다. |
| bash abort | `1.11.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch 유지. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.11.0`으로 변경. peer 범위 유지.
- `bash.js`의 변경은 셸 설정 캐시뿐이라 hunk를 그대로 `patches/pi-coding-agent@1.11.0.patch`로 옮기고 `pnpm-workspace.yaml` 갱신. 설치본에서 원본 tarball과 다른 파일이 `dist/core/tools/bash.js` 하나임을 확인.
- `pnpm-lock.yaml`: Pi 계열 `1.11.0`, `minimatch` 11.0.9 → 11.0.13.
- 검증: `pnpm run verify:strict` 통과(Biome 529개 파일, 176개 파일 2,314개 테스트, 지정 소스 coverage 100%, 패키지별 테스트 포함). `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 28개 entrypoint 로드, errors 0건.
- 실행 안 함: 실제 Pi TUI 확인, GPT-6.3 Astra 실제 요청.

## 1.8.0 업데이트 조사 (2026-12-05)

npm 최신이 `1.8.0`이다. 저장소 SDK를 `1.7.0 → 1.8.0`으로 올렸고 전역 설치는 바꾸지 않았다. coding-agent [CHANGELOG `1.8.0`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md)을 읽고, 판단이 갈리는 항목은 `1.7.0`/`1.8.0` tarball의 dist를 비교했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| Breaking: `getShellConfig()`가 Windows Git Bash에서 `commandTransport: "env"`, 새 `SHELL_COMMAND_ENV_VAR` export([#12340](https://github.com/earendil-works/pi/issues/12340)) | `getShellConfig`/`commandTransport` 사용처 없음. `enhanced-bash`는 자체 spawn 경로라 무관. |
| Breaking: `SessionManager.open(path)`에 `sessionDir`가 없으면 새 세션을 cwd 기본 폴더에 만듦, `usesDefaultSessionDir()` 의미 변경, `getCustomSessionDir()` 추가 | `memory-layer/main.test.ts`만 `open(file, sessionDir)`로 폴더를 넘긴다. 영향 없음. |
| Breaking: OpenRouter `openrouter-images` → `openrouter-chat-images` | 사용처 없음. |
| 기능 반영: `pi.appendUsage()`([#12654](https://github.com/earendil-works/pi/issues/12654)) | `subagent`가 자식 `pi` 프로세스의 assistant `message_end`마다 usage를 부모 세션에 `kind: "subagent"`, `note: <agent>`로 기록한다. 부모 footer 비용과 `/session` 통계가 subagent 토큰을 센다. `appendUsage`가 없는 구버전 호스트는 건너뛰고, `store.disposed` 뒤나 stale context 예외는 무시한다. `subagent-usage-ledger.test.ts`가 runner 연결을 고정(호출 제거 시 실패 확인). |
| `session_before_tree`의 `entriesToSummarize`에 선택한 메시지 포함, `/tree` leaf 선택, 입력 prefill 커서·undo·`modifyOtherKeys` 키 입력 수정 | 이 이벤트·우회 코드 사용처 없음. 다이얼로그 키 입력 수정은 `ask-user-question` 등 extension 입력 다이얼로그에 코드 변경 없이 상속. |
| idle 세션에 같은 tick `prompt()` 두 번 시 두 번째를 queue([#12186](https://github.com/earendil-works/pi/issues/12186)) | `Agent is already processing` 우회 코드 없음. `delayed-action`/`until`/delivery-guard는 `isIdle()` 분기라 그대로 상속. |
| codemode `models.classify()` 결정 모델 추가(OpenCode, Baseten) | `task/routing/evaluate.ts`는 `ctx.modelRegistry.classify()`를 호출만 한다. 모델 선택은 호스트 설정이라 변경 없음. |
| 터미널 소실 시 세션 정리 후 129 종료, provider 재시도(Google `MALFORMED_RESPONSE`, Bedrock, `upstream_error`), Codex WebSocket, Groq/Gemini/DeepSeek 수정, MCP `2026-07-28`, llama.cpp `/model` | 코드 변경 없이 상속하거나 저장소 경로와 무관. `claude-mcp-bridge`는 Pi MCP를 쓰지 않고 자체 브리지다. |
| `cross-spawn` 7.1.2(GHSA-ghv9-86vm-4v8m), `minimatch` 11.0.9(GHSA-cf2h-pxjq-68xw 외 2건) | lockfile 전이 의존성으로 반영. |
| bash abort | `1.8.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch 유지. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.8.0`으로 변경. peer 범위 유지.
- `bash.js`의 spawn 직전 문맥이 `commandTransport` 처리로 바뀌어 hunk 뒤쪽 문맥만 새로 맞춰 `patches/pi-coding-agent@1.8.0.patch`로 재작성, `pnpm-workspace.yaml` 갱신. 설치본에서 원본 tarball과 다른 파일이 `dist/core/tools/bash.js` 하나임을 확인.
- `pnpm-lock.yaml`: Pi 계열(`pi-codemode`, `pi-mcp`, `pi-schema`, `pi-telemetry` 포함) `1.8.0`, `cross-spawn` 7.0.6 → 7.1.2, `minimatch` 11.0.3 → 11.0.9.
- 검증: Biome strict(509개 파일), typecheck, vitest 168개 파일 2,043개 테스트, `pnpm run check`, `coverage:check` 통과. 패키지별 테스트 통과(`skill-tmux-terminal`은 tmux 3.8 설치 후 18개 통과). 작업 중 추가된 미추적 `skill-rigorous-engineering`은 제외했다. `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 28개 entrypoint 로드, errors 0건.
- 실행 안 함: 실제 Pi TUI에서 subagent 실행 후 footer 비용 확인.

## 1.7.0 업데이트 조사 (2026-11-30)

전역 CLI와 npm 최신이 모두 `1.7.0`이다. 저장소 SDK를 `1.4.0 → 1.7.0`으로 올렸고 전역 설치는 바꾸지 않았다. 공식 coding-agent, pi-ai, pi-tui, agent CHANGELOG의 `1.5.0`~`1.7.0`(`1.5.1`, `1.5.2`, `1.6.0`, `1.6.1` 포함)을 확인했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| pi-tui `1.6.0` Breaking: `Component.render()`가 `readonly string[]` 반환, `Container`는 캐시 배열 재사용([#9549](https://github.com/earendil-works/pi/issues/9549)) | typecheck에서 `enhanced-bash`, `subagent`(`commands`, `replay`, `widget`), `todo-write`, `memory-layer`와 테스트 헬퍼 2곳이 실패. 모두 결과를 그대로 반환하거나 `slice`/spread로 복사만 해서 in-place 변경은 없다. 선언 타입만 `readonly string[]`로 바꿨다. `super.render()` 변경 사용처 없음. |
| pi-ai `1.5.0` Breaking: main entry가 TypeBox를 re-export하지 않음, tool 인자 검증이 pi-schema로 이동(`Type.Refine`, `BigInt`, `Undefined`, `Codec`, `Format.Set` 미적용) | 저장소는 `Type`을 `typebox`/`@sinclair/typebox`에서 직접 import하고 JSON Schema 밖 기능을 쓰지 않는다. 영향 없음. |
| coding-agent `1.6.1`/`1.7.0` Breaking: `SettingsManager.getShowCacheMissNotices()`, `getEnableInstallTelemetry()` 등 제거 | 사용처 없음. |
| pi-ai `1.5.1` `openai-completions`의 빈 `tools` 생략, coding-agent `1.5.1` `GrepOperations.readFile` deprecated, pi-ai `1.6.0` `mapStopReasonString` 제거 | 사용처 없음. |
| `1.6.0`/`1.7.0` print·JSON·RPC 모드가 시작 진단(모델 없음, 잘못된 `models.json`)을 stderr에 보고 | `cron/headless.e2e.test.ts`의 `stderr === ""` 단언이 `Warning: No models available`로 실패. extension 없이도 나오는 호스트 경고라 테스트가 같은 파일의 오프라인 `usageProvider`를 기본 모델로 쓰게 바꾸고, turn이 시작되지 않는지 `stdout === ""`도 확인한다. |
| `1.6.0` `pi.exec`가 signal 종료를 `128 + N`으로 보고, `1.5.0` `maxBuffer`/`truncated` 추가 | `open-pr`, `diff-review`는 `code` 비교만 한다. signal 종료가 실패로 잡히는 쪽이라 변경 없음. |
| `1.5.0` `ctx.ui.custom({ blocked })`, `1.6.1` `blockedKind`, 주입형 `keyHint()`/`keyText()` | 후속 작업에서 `ask-user-question` 폼에 `blocked: { kind: "question" }`을 적용했다. 구버전 호스트는 이 옵션을 무시한다. `confirm()`은 기본값이 `"permission"`이라 `claude-hooks-bridge`는 그대로 둔다. `keyHint()` 사용처는 없다. |
| `1.5.0` macOS bash abort 수정([#11252](https://github.com/earendil-works/pi/issues/11252)) | 프로세스 그룹 종료 경로 수정이다. `1.7.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch 유지. |
| `1.5.0` GPT-6.1 Terra, `1.6.0` GPT-6.2 Astra/Sol 추가, `openai-codex` 기본 모델이 `gpt-6.2-sol` | 후속 작업에서 `codex-fast-mode` 대상에 세 모델을 추가했다. 근거는 [Codex speed 문서](https://developers.openai.com/codex/speed)의 Fast mode 지원 모델 목록과, Fast를 `priority`로 보내는 [Codex CLI 소스](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/config_types.rs)다. 로컬 Codex 로그인 refresh token이 만료돼 실제 요청 검증은 하지 못했다. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.7.0`으로 변경. peer 범위 유지.
- patch 내용은 그대로 두고 hunk 위치(`-58` → `-71`)만 맞춰 `patches/pi-coding-agent@1.7.0.patch`로 재생성, `pnpm-workspace.yaml` 갱신. 설치본에 hunk 적용 확인.
- `pnpm-lock.yaml`: Pi 계열이 `1.7.0`으로 바뀌고 `pi-schema`가 추가됐다. 전이 의존성은 `@google/genai` 2.21.0 → 3.6.1, `openai` 7.19.0 → 7.59.0, `undici` 8.10.2 → 8.12.4, `minimatch` 10 → 11, `grok-mermaid` → `lovely-mermaid`, `@isaacs/nonrecursive-glob-match` 추가.
- 검증: `pnpm run verify:strict` 통과(Biome 505개 파일, 167개 파일 2,016개 테스트, 지정 소스 coverage 100%). `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 28개 entrypoint 로드, errors 0건.
- 보류: `codex-fast-mode`의 body 주입을 pi-ai `serviceTier`/`textVerbosity` 옵션으로 바꾸면 Pi가 priority 비용 배수를 적용한다. 하지만 `streamSimple()`의 `buildBaseOptions()`가 두 옵션을 전달하지 않고, `stream()`을 직접 부르려면 비공개 thinking clamp 로직을 복제해야 해서 적용하지 않았다.

## 1.4.0 업데이트 조사 (2026-10-24)

전역 CLI와 npm 최신이 모두 `1.4.0`이다. 저장소 SDK를 `1.2.0 → 1.4.0`으로 올렸고 전역 설치는 바꾸지 않았다. 공식 coding-agent, pi-ai, pi-tui, agent CHANGELOG의 `1.3.0`, `1.4.0`을 확인했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| pi-ai `1.4.0`: `openai-codex`에서 `gpt-5.5`, `gpt-5.3-codex-spark` 제거([#11173](https://github.com/earendil-works/pi/pull/11173)) | `codex-fast-mode` 카탈로그 테스트가 `getModel("openai-codex", "gpt-5.5")` 타입 오류로 실패. ChatGPT 계정에서 항상 거부되는 모델이라 대상 목록·라벨·README에서 제거하고 비대상 payload 테스트에 추가. |
| pi-ai `1.4.0` Breaking: `telemetryContext` → `telemetry`, `getPiUserAgent()` 제거, `resolveTranscriptTools()` 인자 변경 | 사용처 없음. |
| pi-ai `1.3.0` Breaking: `AssistantMessageFrame*`, `reduceAssistantMessageFrames()` 제거 | 사용처 없음. |
| attribution 헤더가 client identity로 이동, `before_provider_headers`에서 일부 헤더가 보이지 않음 | `before_provider_headers` 사용처 없음. |
| `generateSummary*()`가 `reserveTokens` 무시 | 사용처 없음. `vcc-ko`는 자체 compaction 경로라 무관. |
| 동시 extension dialog, overlay `done()`이 자기 overlay를 닫도록 수정, resume 시 extension tool 활성 유지 | 이 버그를 우회하는 코드가 저장소에 없어 단순화 대상 없음. |
| `@earendil-works/pi-ai/models` subpath import 수정, codemode worker 대기, `grep --no-config`, Rex 터미널 등 | 저장소 코드와 무관. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.4.0`으로 변경. peer 범위 유지.
- `1.4.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch를 내용 변경 없이 `patches/pi-coding-agent@1.4.0.patch`로 옮기고 `pnpm-workspace.yaml`을 갱신. 설치본에 hunk 적용 확인. Unreleased의 macOS bash abort 수정([#11252](https://github.com/earendil-works/pi/issues/11252))은 다른 경로라 다음 릴리스에서 다시 확인한다.
- 검증: `pnpm run verify:strict`의 typecheck·test·check 통과(154개 파일, 1,843개 테스트). 같은 실행의 coverage 단계에서 부하성 실패 2건(`web-access/storage`, `bash-async/index`)이 났고, 단독 재실행과 `pnpm run coverage:check` 재실행은 모두 통과했다. `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 27개 entrypoint 로드, errors 0건.
- 보류: `codex-large-context`는 provider 구분 없이 `gpt-5.5` prefix를 대상으로 하므로 `openai` API 경로 사용자를 위해 유지.

## 1.2.0 업데이트 조사 (2026-10-12)

전역 CLI는 `1.1.0`, npm 최신은 `1.2.0`이다. 저장소 SDK를 `1.1.0 → 1.2.0`으로 올렸고 전역 설치는 바꾸지 않았다. 공식 coding-agent, pi-ai, pi-tui, agent CHANGELOG의 `1.2.0`을 확인했다(agent는 항목 없음).

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| `before_agent_start`가 `sendMessage(..., { triggerTurn: true })` run에도 발생, `BeforeAgentStartEvent`가 `messageType` union(Breaking) | `auto-name`(이름 감지)과 `claude-hooks-bridge`(`UserPromptSubmit`)는 `event.prompt`를 읽어 타입 오류. 사용자 프롬프트 전용 의미라 `messageType === "custom"`이면 건너뛰도록 수정. 필드가 없는 구버전 호스트는 기존 동작 유지. system prompt·context 주입 handler(`memory-layer`, `todo-write`, `todo-write-overlay`, `task`, `subagent`, `cc-system-prompt`)는 custom run에도 적용되는 편이 맞아 유지. `vcc-ko`의 대기 중 auto-continue 취소도 어떤 run이 시작되든 같은 의미라 유지. |
| run 시작 중 busy 처리: `ctx.isIdle()` false, `sendMessage()`는 시작 중 run에 queue, `sendUserMessage()`는 `deliverAs` 필요(Breaking) | `delayed-action`, `until`, `bash-async`/`subagent` delivery-guard는 `isIdle()` 기반 분기라 더 정확해진다. `deliverAs` 없는 호출(`vcc-ko` compaction 후 follow-up, `cross-agent` 명령)은 idle 시점 호출이라 유지. |
| pi-tui `Editor`/`Input` 커서를 APC 마커로 감쌈(Breaking), `showHardwareCursor` 동작 변경 | `ask-user-question`의 `Editor`, `memory-layer`의 `Input`은 TUI 안에서만 렌더하고 `\x1b[7m`를 직접 다루는 코드가 없다. 영향 없음. |
| 처리되지 않은 휠 이벤트가 overlay `handleInput` 대신 transcript 스크롤로 감 | 휠 입력에 의존하는 overlay 없음. 영향 없음. |
| `parseKey()`가 shift 기호를 `+`처럼 반환 | 사용처 없음. |
| `reachesTools`, namespace `aliases`, OpenRouter 키별 목록, `PI_CLIPBOARD_OSC52`, 설정 schema, MCP 리소스 목록 변경 | 저장소 코드와 무관. |
| `@earendil-works/chord` 의존성 제거, 실험적 server/client 제거 | lockfile에서 `chord` 제거만 확인. 사용처 없음. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.2.0`으로 변경. peer 범위 유지.
- `1.2.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch를 내용 변경 없이 `patches/pi-coding-agent@1.2.0.patch`로 옮기고 `pnpm-workspace.yaml`을 갱신. 설치본에 hunk 적용 확인.
- `auto-name`, `claude-hooks-bridge`에 custom run 회귀 테스트 추가(수정 제거 시 실패 확인).
- 검증: `pnpm run verify:strict` 통과(154개 파일, 1,818개 테스트, 지정 소스 coverage 100%). `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 27개 entrypoint 로드, errors 0건.
- RPC 스모크: 저장소 설치본 `1.2.0` CLI를 `--mode rpc --approve`로 띄우고, 로컬 OpenAI 호환 가짜 서버를 provider로 연결했다. `sendMessage(triggerTurn)` run에서 `before_agent_start`가 `messageType: "custom"`으로 오는 것을 확인했다. 수정본은 이 run에서 이름 생성 호출과 `UserPromptSubmit` hook이 0회였고, user 프롬프트에서는 각각 1회 실행돼 세션 이름이 설정됐다. 수정 전 코드는 같은 custom run에서 `prompt` 없는 hook을 실행하고 auto-name이 `extension_error`(`undefined.trim`)를 냈다.

## 1.1.0 업데이트 조사 (2026-10-08)

전역 CLI와 npm 최신이 모두 `1.1.0`이다. 저장소 SDK를 `1.0.4 → 1.1.0`으로 올렸고 전역 설치는 바꾸지 않았다. 공식 coding-agent, pi-ai, pi-tui, agent CHANGELOG의 `1.1.0`을 확인했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| pi-tui `Terminal` 구현에 `setProgramStatus()` 필수(Breaking) | 저장소에 `Terminal` 직접 구현 없음. 영향 없음. |
| pi-ai stream 함수는 `AssistantMessageEventStream` 반환 필수(Breaking) | `codex-fast-mode`는 upstream `openAICodexResponsesApi().streamSimple` 결과를 그대로 반환. 직접 만든 `EventStream` 서브클래스 없음. 영향 없음. |
| `agent_settled` 이벤트에 `aborted` 추가 | `until`은 보고 전 중단된 회차를 경고하고 최근 상태에 기록, `cron` daemon은 재개한 RPC 실행이 중단되면 `lastDeliveryOutcome: aborted`로 기록. 필드가 없는 구버전 호스트는 기존 동작 유지. `bash-async`, `delayed-action`은 변경 없음. |
| `tool_execution_end`·tool render context에 `durationMs`, `outputPad` 추가 | 사용처 없음. `web-search-tool`의 `durationMs`는 자체 details 필드라 무관. |
| `--tools` `+name`/`-name`, OSC 7501 program status, Haiku 5.5, classifier 이미지 | 저장소 코드와 무관. |
| agent `streamProxy()`가 `AssistantMessageEventStream` 반환 | 사용처 없음. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.1.0`으로 변경. peer 범위 유지.
- `1.1.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch를 내용 변경 없이 `patches/pi-coding-agent@1.1.0.patch`로 옮기고 `pnpm-workspace.yaml`을 갱신. 설치본에 hunk 적용 확인.
- 검증: `pnpm run verify:strict` 통과(145개 파일, 1,785개 테스트, 지정 소스 coverage 100%). `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 26개 entrypoint 로드, errors 0건.

## 1.0.4 업데이트 조사 (2026-10-05)

전역 CLI는 `1.0.2`, npm 최신은 `1.0.4`다. 저장소 SDK를 `1.0.1 → 1.0.4`로 올렸고 전역 설치는 바꾸지 않았다. 공식 coding-agent, pi-ai, pi-tui, agent CHANGELOG의 `1.0.2`~`1.0.4`를 확인했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| `1.0.2` `samplingParamsByThinkingLevel` 추가 | `models.json` 설정 기능이다. 사용처 없음. |
| `1.0.3` Azure provider `azure-openai-responses` → `azure`, `providers/azure` import 경로 변경 | 저장소에 `azure` provider id나 import 사용 없음. |
| `1.0.3` `Home`/`End`는 편집기 커서 전용, transcript 이동은 `Ctrl+Home`/`Ctrl+End` | extension 키 처리에 `Home`/`End` 사용 없음(`skill-tmux-terminal`의 tmux 키 이름만 해당, 무관). |
| `1.0.3`~`1.0.4` codemode `image()` 파일 저장, `tools.read()` 이미지 블록, built-in freeze | 저장소 extension은 codemode 런타임을 건드리지 않는다. 영향 없음. |
| `1.0.4` `--tools` 패턴, `--no-mcp`, `ToolLoadout.getPromptGuidelines()` | `prepareLoadout`/`ToolLoadout` 사용 없음. `claude-mcp-bridge`는 내장 MCP와 별개라 영향 없음. |
| agent `1.0.2`~`1.0.4` | 변경 항목 없음. |

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.0.4`로 변경. peer 범위 유지.
- `1.0.4` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없어 patch를 내용 변경 없이 `patches/pi-coding-agent@1.0.4.patch`로 옮기고 `pnpm-workspace.yaml`을 갱신.
- lockfile(`.gitignore` 대상)에서 Pi 계열 외 전이 의존성 변화 없음.
- 검증: `pnpm run verify:strict` 통과(145개 파일, 1,773개 테스트, 지정 소스 coverage 100%). `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 26개 entrypoint 로드, errors 0건.

## 1.0.1 업데이트 조사 (2026-10-04)

전역 CLI와 npm `pi-coding-agent` 최신은 모두 `1.0.1`이다. `pi-ai`, `pi-agent-core`, `pi-tui`는 `1.0.2`가 있지만 `coding-agent 1.0.2`가 미배포라 4개 모두 `1.0.1`로 맞췄다.

주요 영향:
- `pi.registerToolRenderer()` 추가: 사용처 없음. 이번 범위에서 도입하지 않음.
- pi-ai `hasToolRedefinitions()` deprecated: 사용처 없음.
- pi-tui `setImageTranscoder()` 추가, 비 PNG `Image` 폴백 수정: 저장소에서 `Image` 사용 없음.
- "Selected model is at capacity" 재시도: Pi 내부 재시도. `subagent/retry.ts`의 child run 재시도 패턴은 다른 계층이라 유지.
- `npm-shrinkwrap.json` 제거: lockfile로 전이 의존성 고정, 영향 없음.
- `bash.js` 중단 패치는 1.0.1에도 필요해 hunk 위치(`-45` → `-58`)만 갱신.

적용:
- 루트 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.0.1`로 변경.
- `patches/pi-coding-agent@1.0.1.patch`, `pnpm-workspace.yaml` `patchedDependencies` 갱신.
- peer 범위 유지.

## 1.0.0 업데이트 조사 (2026-10-01)

전역 CLI는 `0.99.2`이고 npm 최신은 `1.0.0`이다. 저장소 SDK를 `0.99.1 → 1.0.0`으로 올렸으며 전역 설치는 변경하지 않았다.

공식 [coding-agent](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md), [pi-ai](https://github.com/earendil-works/pi/blob/main/packages/ai/CHANGELOG.md), [agent](https://github.com/earendil-works/pi/blob/main/packages/agent/CHANGELOG.md), [pi-tui](https://github.com/earendil-works/pi/blob/main/packages/tui/CHANGELOG.md)에서 `0.99.2`, `1.0.0`을 확인했다. `Unreleased`는 제외했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| `1.0.0` agent-core에서 실험적 harness·`./node`·`./harness/*` subpath 제거 | 직접 import는 `subagent/types.ts`의 `AgentToolResult` 하나이며 유지된다. 제거된 API 사용 없음. |
| `1.0.0` TUI 기본 fullscreen | `todo-write-overlay`, `idle-screensaver`, `claude-spinner` 등의 실제 화면 조합은 수동 확인 대상이다. 코드 변경 없음. |
| `1.0.0` codemode에서 `typeof tools.name` 대신 `"name" in tools` | 저장소 사용처 없음. |
| `0.99.2` MCP 도구·namespace 이름의 `-`를 `_`로 정규화 | `claude-mcp-bridge`의 `sanitizeName()`이 이미 `[^a-z0-9_]`를 `_`로 바꾸므로 영향 없음. |
| `0.99.2` 이름·handler 없는 명령 등록 시 로드 실패 | 격리 로드 스모크에서 26개 entrypoint 모두 errors 없이 로드됨. |
| `0.99.2` pi-ai `/models` 경량 entry point | 대체 보류. `/compat` import 교체는 peer 하한 상향이 필요하다. |

- 루트 `package.json`의 `devDependencies` 3개와 `pnpm.overrides` 4개를 `1.0.0`으로 맞췄다. 패키지 peer(`*`, `until`의 `>=0.84.3`)는 유지했다.
- `1.0.0` `bash.js`에도 `fsAccess()`와 `spawn()` 사이 중단 확인이 없다. patch 문맥이 같아 내용 변경 없이 `patches/pi-coding-agent@1.0.0.patch`로 옮겼다.
- lockfile 비교 결과 Pi 계열(`chord`, `pi-codemode`, `pi-mcp`, `pi-telemetry` 포함)만 `1.0.0`으로 바뀌었고 비 Pi 전이 의존성 변화는 없다.
- 검증: `pnpm run verify:strict` 통과(141개 파일, 1,697개 테스트, 지정 소스 coverage 100%). 공개 SDK import 성공. `env -i` 격리 환경에서 `discoverAndLoadExtensions()`로 26개 entrypoint 로드, errors 0건.

## 0.99.1 업데이트 조사 (2026-09-30)

전역 CLI는 이미 `0.99.1`이다. 저장소 SDK를 `0.85.0 → 0.99.1`로 올렸으며 전역 설치는 변경하지 않았다.

### 공식 변경 내역과 영향

공식 [coding-agent](https://github.com/earendil-works/pi/blob/v0.99.1/packages/coding-agent/CHANGELOG.md), [pi-ai](https://github.com/earendil-works/pi/blob/v0.99.1/packages/ai/CHANGELOG.md), [agent](https://github.com/earendil-works/pi/blob/v0.99.1/packages/agent/CHANGELOG.md), [pi-tui](https://github.com/earendil-works/pi/blob/v0.99.1/packages/tui/CHANGELOG.md)에서 `0.85.1`, `0.86.0`, `0.86.1`, `0.87.0`, `0.87.1`, `0.99.0`, `0.99.1`을 확인했다. `Unreleased`는 적용 대상에서 제외했다.

| 변경 내역 | 저장소 영향과 조치 |
| --- | --- |
| `0.85.1` SDK import 배포 오류 수정, GPT-6 Astra 추가 | `packageExtensions`의 `pi-server` 보정을 제거했다. 공개 SDK import 회귀 테스트를 그대로 유지한다. |
| `0.86.0` provider 입력의 `TranscriptContext` 정규화, 도구 메시지 JSON 제한 | `codex-fast-mode`는 context를 공개 `/compat` adapter에 그대로 위임한다. 사용자 provider context를 직접 분해하지 않는다. 타입 검사와 provider payload 테스트를 통과했다. |
| `0.86.0` `pi.on()` unsubscribe, `modelRegistry.stream()`, 네이티브 클립보드 | 새 API로 단순화할 수 있는지 검토했다. 기존 peer가 구버전을 허용하므로 새 API만으로 대체하지 않는다. |
| `0.86.1` 클립보드 fallback, provider 오류 처리 수정 | upstream 수정 혜택을 받는다. 별도 copy/paste 도구를 제공하는 `clipboard`는 유지한다. |
| `0.87.0` canonical session context, `turn_end` 경계, `context_with_system` | `headroom`, `until`, `vcc-ko`는 custom 메시지를 필터링하며 system 메시지 존재를 전제하지 않는다. `bash-async`는 당시 `toolResults`를 읽었고, 이후 완료 알림 보류를 없애면서 `turn_end` 훅도 제거했다. 제거된 `shouldStopAfterTurn`, 메시지 직접 대입, exhaustive event switch 사용은 없다. |
| `0.87.1` 모델 카탈로그, 압축·CLI 오류 처리 수정 | SDK 갱신으로 반영한다. 별도의 CLI/parser 호환 수정은 없다. |
| `0.99.0` 내장 MCP/codemode, tool exposure·중첩 호출 API | `claude-mcp-bridge`와 `.pi/mcp.json`, 도구 이름이 겹칠 수 있다. README에 내장 MCP 비활성화 또는 브리지 제거 선택을 안내했다. 구현은 자동 전환하지 않는다. |
| `0.99.0` system 테마, TUI 색상 query API 교체, 이미지·분류 모델 통합 | 제거된 색상 query/이미지 API 사용은 없다. `claude-spinner`, `subagent`의 실제 테마·편집기 조합은 수동 확인 대상으로 남긴다. |
| `0.99.0` GPT-5.4 Codex 카탈로그 제거, Fast 가격 계산 수정 | 카탈로그 테스트에서 GPT-5.4를 제외하고 Astra를 포함한다. 기존 모델 payload 지원과 `service_tier: "priority"`는 유지한다. |
| `0.99.1` GPT-6.1 Sol 추가·기본 모델 변경, bundled 로그인 수정 | upstream 기본 모델 변경을 반영하지만 fast-mode의 지원 모델 범위는 임의로 넓히지 않는다. 새 모델 fast-mode 지원은 별도 검토가 필요하다. |

### 저장소 탐색과 의존성 변경

- 버전 소유자는 루트 `package.json` 1개다. Pi SDK `devDependencies` 3개와 `pnpm.overrides` 4개를 `0.99.1`로 맞췄다.
- `packages/*/package.json` 26개가 optional Pi peer를 선언한다. `until`의 `>=0.84.3`, 나머지 `*` 범위를 유지한다. 이 검증이 구버전 전체 지원을 새로 증명하는 것은 아니다.
- `pnpm@10.24.0`, 루트 workspace, `pnpm-lock.yaml`을 사용한다. lockfile은 기존 Git 비추적 정책을 유지하면서 로컬에서 갱신했다. 별도 build script 없이 TypeScript 소스를 배포한다.
- 적용되는 `AGENTS.md`, 별도 upgrade/runbook은 발견되지 않았다. 이 문서와 `pnpm run verify:strict`를 기준으로 삼았다. `pi-caveman/`의 설치 산출물은 제외했고 manifest 없는 추가 extension source는 발견하지 못했다.
- 설치 전 lockfile을 보존해 비교했다. `pi-server`, `pi-client`, `pi-protocol` 의존성이 빠지고 `pi-mcp`, `pi-codemode`, `quickjs-wasi`가 추가된다. `pi-telemetry`는 `0.99.1`로 갱신된다. 새 SDK의 요구에 따라 `undici`, `esbuild` 등 전이 의존성도 바뀌었다. Pi 외 직접 의존성 선언은 바꾸지 않았다. 설치 로그는 55개 추가·63개 제거를 보고했다.

### 코드 개선 검토와 실제 수정

| 분류 | 대표 구현 | 조치와 근거 |
| --- | --- | --- |
| 유지 3건 | `service_tier` payload, 사용자 정의 spinner, Bash 중단 패치 | upstream Fast 가격·테마·프로세스 종료 수정이 각 사용자 계약을 대체하지 않는다. |
| 필수 수정 1건 | `codex-fast-mode/index.test.ts` | 변경된 실제 카탈로그와 타입에 맞춘다. GPT-5.4 payload 테스트는 유지한다. |
| 삭제 1건 | `pnpm.packageExtensions` | `0.85.1` 공식 배포 오류 수정과 보정 없는 `0.99.1` 실제 SDK import 성공으로 제거 근거를 확인했다. 런타임 동작은 기존 import 테스트로 보호한다. |
| 대체 보류 3건 | `clipboard`, `/compat` import, `claude-mcp-bridge` | peer의 구버전 허용, 클립보드 fallback 동작, 브리지의 SSE·schema cache·toggle UI가 새 API와 같다는 증거가 부족하다. |
| 단순화 0건 | 새 이벤트·tool orchestration API | 최소 지원 버전이나 노출 동작을 임의로 바꾸지 않는다. |

기존 `patches/pi-coding-agent@0.85.0.patch`를 내용 변경 없이 `patches/pi-coding-agent@0.99.1.patch`로 옮기고 workspace selector를 갱신했다. 최신 [Bash 소스](https://github.com/earendil-works/pi/blob/v0.99.1/packages/coding-agent/src/core/tools/bash.ts)에도 `await fsAccess()`와 `spawn()` 사이 중단 확인이 없다.

새 `tests/pi-bash-abort.test.ts`는 실제 공개 `createLocalBashOperations()`로 cwd 검사 중 중단한 명령이 셸을 시작하지 않는지 검증한다. 별도 Node 프로세스에서 native ESM spawn 경계를 관찰한다. 패치 없이 셸 시작 1회로 실패하고, 패치 적용 후 시작 0회로 통과함을 확인했다. installed SDK를 잠시 무패치 상태로 재현한 뒤 `finally`에서 원상복구했다.

내장 MCP와 브리지의 설정·도구 이름 중복은 [공식 MCP 문서](https://github.com/earendil-works/pi/blob/v0.99.1/packages/coding-agent/docs/mcp.md#extensions)와 현재 등록 코드로 확인했다. 실제 서버 중복 연결은 재현하지 않았고 사용자의 MCP 설정도 변경하지 않았다.

### 검증 결과와 한계

- 최초 typecheck와 전체 test에서 제거된 GPT-5.4 카탈로그 테스트가 실패했다. 테스트를 카탈로그 변경에 맞춘 뒤 최종 필수 검증을 통과했다.
- `pnpm run verify:strict` 통과. Biome 403개 파일, TypeScript, 141개 테스트 파일의 1,697개 테스트, 패키지 배포 구성 검사, 지정 소스의 100% coverage를 확인했다.
- coverage는 statements 823/823, branches 627/627, functions 142/142, lines 742/742다. 저장소 전체 소스의 커버리지 수치는 아니다.
- `pnpm install --frozen-lockfile --ignore-scripts` 통과. 공개 SDK import, `pi -v`의 `0.99.1`도 확인했다. 별도 build script가 없어 빌드는 실행하지 않았다.
- `env -i`, 임시 HOME·TMPDIR·agent 디렉터리, 빈 cwd, `PI_OFFLINE=1`, Node 실제 절대 경로로 `discoverAndLoadExtensions()`를 실행했다. 26개 factory 로드·등록이 모두 성공하고 errors는 비어 있었다. 최초 실행은 등록 완료 후 background timer 때문에 종료되지 않아 timeout이 났다. 등록 한정 스모크는 결과 검사 후 명시적 exit로 끝내 재실행을 통과했다. 종료 생명주기·session_start·도구 실행·TUI는 검증 범위 밖이다.
- 설치 시 `@google/genai`, `esbuild` build script 차단 경고가 있었지만 허용 정책을 바꾸지 않았다. 실행한 검증은 통과했다.

### 업데이트 시각화

위젯 도구가 제공되지 않아 Mermaid로 정리한다.

```mermaid
flowchart TD
    A[전역 Pi 0.99.1 유지] --> B[공식 릴리스 7개 확인]
    B --> C[버전 소유자 1개와 peer 선언 26개 탐색]
    C --> D[저장소 SDK 0.85.0에서 0.99.1로 갱신]
    D --> E[카탈로그 테스트 수정과 import 보정 삭제]
    E --> F[Bash 중단 패치 유지와 회귀 테스트 추가]
    F --> G[타입 검사와 1697개 테스트 통과]
    G --> H[지정 소스 커버리지 100퍼센트와 등록 스모크 26개 통과]
    H --> I[내장 MCP 공존과 실제 테마 조합은 수동 확인]
```

후속 확인은 내장 MCP와 브리지 중 하나 선택, 테마·spinner·멘션 편집기 조합 확인, 새 기본 모델의 fast-mode 지원 여부다. 자동 배포·커밋·push는 하지 않았다.

## 0.85.0 업데이트 조사 (2026-09-05)

- 전역 CLI와 npm 최신 정식 릴리스는 `0.85.0`이다. 저장소 SDK의 적용 대상은 `0.84.3 → 0.85.0`이다.
- 버전 소유자는 루트 `package.json`이다. `devDependencies` 3개와 `pnpm.overrides` 4개를 함께 올린다.
- `packages/*/package.json` 24개는 Pi를 optional peer로 선언한다. `until`의 `>=0.84.3`, 나머지 `*` 지원 범위는 그대로 유지한다.
- workspace는 루트 `pnpm-workspace.yaml`, 패키지 매니저는 `pnpm@10.24.0`, lockfile은 `pnpm-lock.yaml`이다. lockfile은 기존 `.gitignore` 정책에 따라 Git에서 추적하지 않으며 로컬 파일만 갱신한다. 별도 build 스크립트 없이 TypeScript 소스를 배포한다.
- 적용되는 `AGENTS.md`와 별도 upgrade/runbook은 발견되지 않았다. 아래 재점검 절차와 `pnpm run verify:strict`가 저장소 검증 기준이다.
- manifest 없는 추가 extension source는 발견되지 않았다. `pi-caveman/`에는 설치 산출물만 있어 소유자에서 제외했다.

공식 [coding-agent 변경 내역](https://github.com/earendil-works/pi/blob/v0.85.0/packages/coding-agent/CHANGELOG.md), [pi-ai 변경 내역](https://github.com/earendil-works/pi/blob/v0.85.0/packages/ai/CHANGELOG.md), [pi-tui 변경 내역](https://github.com/earendil-works/pi/blob/v0.85.0/packages/tui/CHANGELOG.md), [agent 변경 내역](https://github.com/earendil-works/pi/blob/v0.85.0/packages/agent/CHANGELOG.md)의 `0.84.4`와 `0.85.0`을 확인했다. `Unreleased`는 적용 대상이 아니다.

### 변경 내역과 코드 영향

| 릴리스 변경 | 현재 사용처 | 판단과 조치 |
| --- | --- | --- |
| `0.84.4`의 `triggerTurn: false` 메시지 순서 보존 | `subagent/{commands,lifecycle,tool-execute}.ts`의 비트리거 메시지 | SDK 수정 혜택을 받는다. 로컬 완료 전달·중복 방지 로직은 별도 계약이므로 유지한다. |
| `0.84.4`의 도구 실행 사이 자동 압축, `prepareNextTurn` 실행 시점 변경 | `until/index.ts`의 `agent_settled`, `subagent` 세션 재생·컨텍스트 보호 | `prepareNextTurn` 직접 사용은 없다. 기존 세션·중단·재생 테스트로 회귀를 확인한다. |
| `0.84.4`의 `ui_prompt_start/end` 공개 이벤트 | `idle-screensaver/index.ts`의 `AskUserQuestion` 감시, `ask-user-question`의 `ctx.ui.custom()` | 대체 후보 보류. peer가 구버전을 허용하며, 모든 UI 대기까지 감시 범위를 넓히는 것은 동작 변경이다. |
| `0.84.4`의 이미지 MIME 탐지 공개 export | `diff-review/git.ts`의 `imageMimeTypes` | 유지. Git revision의 경로 분류와 현재 디스크 파일 내용 탐지는 다르며, 지원 이미지 형식도 동일하지 않다. |
| `0.85.0`의 편집기 내장 작업 표시기 | `claude-spinner/index.ts`, `subagent/mentions.ts`의 `CustomEditor` 프록시 | `setWorkingIndicator`와 색상 지정 계약은 유지된다. 기본 프레임과 사용자 정의 프레임은 다르므로 익스텐션 삭제 대상이 아니다. 실제 TUI 조합은 수동 확인 대상이다. |
| `0.85.0`의 provider 스트림·Codex SSE 종료 처리, Claude effort 보존 | `codex-fast-mode/index.ts`, `auto-name/utils/short-label.ts`, `subagent/{runner,utils/short-label}.ts` | 공개 adapter를 통한 수정 혜택을 받는다. `service_tier: "priority"` 주입과 자식 프로세스 종료 fallback은 이 수정이 대체하지 않으므로 유지한다. |
| `0.85.0`의 `SessionManager.inMemory()` 복원과 fork 경계 수정 | `subagent`의 파일 기반 세션 복구, `delayed-action`의 세션별 저장 | 공개 복원 API가 파일 오프셋·자식 프로세스 생명주기까지 대신하지 않는다. 기존 저장·재생 계약을 유지한다. |
| `0.85.0`의 기본 도구 `ctx.cwd` 수정 | `bash-async/job-manager.ts` 등 자체 프로세스 실행 | 기본 도구의 수정과 비동기 작업 관리 기능은 별개다. 직접 cwd 전달을 유지한다. |
| `0.85.0`의 `createGatewayBindingFetch` 교체 및 TUI 환경 변수 기본값 제거 | 전체 `packages/**/*.ts`, `tests/**/*.ts` 검색 | 해당 API, `new TUI/TuiAltScreen`, 관련 환경 변수의 직접 사용이 없어 필수 수정 대상이 아니다. |
| `0.85.0`의 pi-ai 세분화된 공개 subpath | `codex-fast-mode`, `auto-name`, `subagent`, `bash-async`의 `/compat` import | 대체 후보 보류. 기존 `/compat`도 공개 API이며, 새 subpath 도입을 위한 최소 peer 버전 상향과 동작 보호 근거가 필요하다. |

공개 계약 근거는 [extension 타입](https://github.com/earendil-works/pi/blob/v0.85.0/packages/coding-agent/src/core/extensions/types.ts), [UI 대기 이벤트](https://github.com/earendil-works/pi/blob/v0.85.0/packages/coding-agent/docs/extensions.md#ui_prompt_start--ui_prompt_end), [작업 표시기 변경](https://github.com/earendil-works/pi/pull/8799), [Codex SSE 수정](https://github.com/earendil-works/pi/issues/9047)이다.

개선 검토의 대표 7건은 유지 5건(`setWorkingIndicator`, `imageMimeTypes`, `service_tier` 주입, 자식 종료 fallback, 파일 기반 세션 복구), 대체 보류 2건(UI 대기 감시, `/compat` import)이다. 안전하게 적용할 선택적 단순화·대체·삭제는 없었다. 실제 런타임 검증에서 아래 필수 의존성 보정 1건을 추가했다. 익스텐션 구현 변경은 없다.

### 필수 보정: SDK의 미선언 런타임 의존성

`0.85.0` 설치 후 타입 검사는 통과하지만 `await import("@earendil-works/pi-coding-agent")`가 `ERR_MODULE_NOT_FOUND`로 실패한다. 공개 root의 `index.js → main.js → experimental/server.js` 정적 import가 `@earendil-works/pi-server`를 요구하는데 배포 manifest에는 해당 의존성이 없다. bundled CLI는 이 코드를 인라인으로 포함하므로 `pi -v` 성공만으로 SDK import를 검증할 수 없다.

공식 수정 [PR #9170](https://github.com/earendil-works/pi/pull/9170)과 같은 누락을 확인했다. 저장소 루트 `package.json`에 아래 보정을 적용해 SDK 자체의 의존성으로 설치한다. 각 익스텐션의 peer를 변경하거나 private import로 우회하지 않는다.

```json
"packageExtensions": {
  "@earendil-works/pi-coding-agent@0.85.0": {
    "dependencies": {
      "@earendil-works/pi-server": "0.85.0"
    }
  }
}
```

- `tests/pi-sdk-import.test.ts`가 실제 public root import를 실행한다. 보정 전 실패, 보정 후 성공을 확인했다.
- 최초 `pnpm install`은 로컬 설치 트리에서 17개 추가·11개 제거를 보고했고 Pi 계열을 `0.85.0`으로 교체했다. SDK는 `chord`를 직접 의존성으로 추가했고, `pi-ai`는 반대로 불필요한 `chord` 직접 의존성을 제거했다. `pi-client`, `pi-protocol`, `pi-telemetry`도 같은 계열로 해석된다. 이후 보정 설치에서는 `pi-server@0.85.0` 1개만 추가되었다. 다른 직접 의존성 선언은 바꾸지 않았다.
- lockfile은 Git 비추적 파일이므로 저장소 diff에는 나타나지 않는다. 설치 전 사본을 보존하지 못해 비 Pi 전이 의존성 전체의 전후 diff는 확인하지 못했다.
- 이 보정은 이 저장소의 pnpm 설치에만 적용된다. 익스텐션 npm 패키지에 전파되는 수정이 아니므로, 외부 SDK 사용자의 `0.85.0` 설치 문제까지 해결했다고 해석하면 안 된다.
- 제거 조건은 새 정식 릴리스 manifest가 `pi-server`를 선언하고, 보정 없이 깨끗한 설치에서 실제 import·전체 검증이 통과하는 것이다. 이후 버전에는 현재의 정확한 `0.85.0` selector가 적용되지 않는다.

### 검증 기록

- 변경 전 `pnpm run verify:strict`는 103개 파일, 1,340개 테스트와 지정된 파일의 100% 커버리지를 통과했다.
- 보정 후 `pnpm run typecheck`와 핵심 패키지·신규 import 회귀 테스트는 55개 파일, 736개 테스트를 통과했다.
- 최종 `pnpm run verify:strict`는 Biome 267개 파일, TypeScript, 104개 테스트 파일의 1,341개 테스트, 24개 패키지의 배포 파일 구성 검사, 지정된 소스의 100% 커버리지를 모두 통과했다. 커버리지는 statements 823/823, branches 627/627, functions 142/142, lines 742/742이며 저장소 전체 소스의 커버리지 수치가 아니다.
- `pnpm install --frozen-lockfile --ignore-scripts`가 변경 없이 성공했고 `git diff --check`도 통과했다. 실제 ESM import와 SDK에서 해석하는 `pi-agent-core`, `pi-server`, `pi-client`, `pi-protocol`, `chord`의 `0.85.0` 버전을 확인했다. CommonJS `require.resolve`는 ESM 전용 export에 사용할 수 없으므로 진단에도 `import.meta.resolve`를 사용한다.
- 임시 HOME·TMPDIR·agent 디렉터리, 빈 cwd, `PI_OFFLINE=1` 환경에서 실제 `discoverAndLoadExtensions()`로 24개 entrypoint의 factory와 등록 결과를 확인했다. `session_start`, 도구 실행, 지연 초기화 완료, TUI 렌더링은 이 스모크의 검증 범위가 아니다.
- 설치 중 `esbuild` build-script 차단 경고가 있었다. 허용 정책은 변경하지 않았으며 타입 검사와 Vitest 실행에는 문제가 없었다.
- 실제 TUI에서 `claude-spinner`와 `subagent` 편집기의 작업 표시 위치·색상·멘션 조합은 후속 수동 확인 대상이다.

### 업스트림 브랜치 상태

조사 시점의 최신 정식 태그는 [`v0.85.0`](https://github.com/earendil-works/pi/releases/tag/v0.85.0)이며, `main`은 태그보다 5커밋 앞선다. `v0.85.0...dev` 비교와 `dev` 문서는 더 이상 조회되지 않았다(HTTP 404). 아래 `dev`/facet 분석은 과거 snapshot 기록이며 현재 브랜치 상태로 해석하면 안 된다. 실험 API를 대상으로 선행 포팅하지 않는다.

## 0.84.3 당시 조사 기준 (과거 기록)

아래 커밋을 직접 비교했다. 이 절부터 권고까지의 비교 결과는 당시 snapshot에 한정된다.

| 기준 | 버전 또는 커밋 | 상태 |
| --- | --- | --- |
| 당시 npm 배포판 | `@earendil-works/pi-* 0.84.3` | 당시 모노레포의 사용 버전 |
| 릴리스 태그 | [`v0.84.3`](https://github.com/earendil-works/pi/releases/tag/v0.84.3), `4e58f324` | 비교 기준 |
| 업스트림 `main` | [`4e494929`](https://github.com/earendil-works/pi/commit/4e494929998d6bc4fccf75e0a233f727db4b70ee) | `v0.84.3`보다 34커밋 앞섬 |
| 업스트림 `dev` | [`1d0d110a`](https://github.com/earendil-works/pi/commit/1d0d110ab471a277d568f497c9cdb46cbdeeca68) | `v0.84.3`보다 324커밋 앞섬 |

`main`과 `dev`는 단순한 선후 관계가 아니다. GitHub compare API 기준으로 `dev`는 `main`에만 있는 커밋 30개를 포함하지 않고, 공통 merge base 이후 `dev`에만 있는 커밋은 320개다. `dev`의 `package.json` 버전도 아직 `0.84.3`이므로 다음 릴리스의 확정 API로 취급하면 안 된다.

## 결론

- `main`은 기존 coding-agent extension API를 유지하면서 이벤트와 공개 타입을 추가한 증분 업데이트다.
- 큰 인터페이스 변경은 `dev`의 `AgentHarness`와 실험적 facet/service 아키텍처에 집중되어 있다.
- 현재 이 모노레포는 `dev`에서 breaking change가 선언된 harness API를 직접 사용하지 않는다.
- 따라서 현재 소스 수준 위험은 낮다. 다만 facet 아키텍처가 기존 extension 시스템을 대체하기 시작하면 TUI와 세션을 함께 다루는 익스텐션은 구조 변경이 필요하다.

이 판정은 업스트림 소스와 공개 타입을 비교한 결과다. `main` 또는 `dev` 패키지를 실제 빌드해 이 모노레포 전체를 typecheck한 결과는 아니다.

## `v0.84.3`에서 `main`으로의 변화

공식 [`main` coding-agent changelog](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md)에는 미배포 breaking change가 없다.

extension 관련 핵심 변화는 다음과 같다.

- `ui_prompt_start`와 `ui_prompt_end` 이벤트 추가
  - `ctx.ui.select()`, `confirm()`, `input()`, `editor()`, `custom()`이 사용자를 기다리는 구간을 호스트가 구분할 수 있다.
  - 기존 handler나 `ExtensionAPI` 메서드를 변경하지 않는 additive API다.
  - 공식 문서: [`extensions.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md#ui_prompt_start--ui_prompt_end)
- `ToolExecutionStartEvent`, `ToolExecutionUpdateEvent`, `ToolExecutionEndEvent`의 public export 보강
- `detectSupportedImageMimeTypeFromFile` 공개 export 추가
- RPC `clear_queue` 추가
- 실행 중 `triggerTurn: false`로 보낸 extension message가 tool call과 result 사이에 끼지 않도록 수정
- TUI fullscreen, terminal capability, session file, compaction 관련 버그 수정

현재 공개된 `ExtensionAPI`, `ExtensionContext`, tool registration 계약에는 제거나 필수 인자 변경이 없다.

## `v0.84.3`에서 `dev`로의 변화

`dev`의 핵심은 기존 coding-agent extension API 개편이 아니라 durable harness와 멀티프로세스 application host 실험이다.

### Durable harness

공식 [`dev` agent changelog](https://github.com/earendil-works/pi/blob/dev/packages/agent/CHANGELOG.md)의 breaking change는 다음 영역에 있다.

- unfinished harness runtime과 record-log session model을 새로운 durable 계약으로 교체
- `AgentHarnessTool.execute()`에 replay-stable invocation metadata 인자 추가
- storage backend의 `CommitResult.stats`에 정확한 post-commit `SessionStats` 요구
- 기존 manual-drive 설정과 action inspection API 제거

새 공개 모델은 대략 다음과 같다.

```text
Session
  └─ Branch
      └─ AgentLane
          ├─ accept(operation)
          ├─ drive(operationId)
          ├─ requestAbort(operationId)
          ├─ prompt / compact / navigateTree
          └─ watch() -> LaneSnapshot + events
```

주요 성질:

- prompt, tool call, retry, abort, compaction을 durable operation state로 기록한다.
- 프로세스가 죽어도 저장된 operation과 invocation ID를 기준으로 복구하거나 안전하게 중단한다.
- tool effect replay를 위해 stable `invocationId`, `operationId`, `turnId`, durable memo를 제공한다.
- session, branch, lane을 분리하고 snapshot + event reducer를 presentation 경계로 사용한다.

공식 상세 계약: [`AgentHarness` implementation specification](https://github.com/earendil-works/pi/blob/dev/packages/agent/docs/harness.md)

### Facet와 service 아키텍처

공식 [`plugins.md`](https://github.com/earendil-works/pi/blob/dev/packages/agent/docs/plugins.md)는 **experimental facet and service architecture의 design specification**이라고 명시한다.

현재 extension과의 가장 큰 개념 차이는 다음과 같다.

| 현재 extension 모델 | 실험적 facet 모델 |
| --- | --- |
| 하나의 default factory가 `ExtensionAPI`를 받음 | 기능 하나가 host별 `Facet[]` bundle로 나뉨 |
| session, tool, TUI 코드가 같은 프로세스에서 객체를 공유 | session worker, presentation, server가 별도 프로세스에서 실행 |
| `ctx.ui`로 TUI를 직접 조작 | presentation facet이 host-local TUI service를 사용 |
| extension이 session context와 UI를 함께 접근 | session facet만 실제 Harness와 session authority를 가짐 |
| JavaScript 객체와 callback을 직접 전달 | strict JSON DTO, typed service, `ReplicatedState`로 통신 |
| `/reload`로 extension 전체 교체 | service shape가 같으면 facet reload, shape 변경이면 process 교체 |

예상 topology:

```text
TUI / web presentation
        │
        │ typed services, replicated state
        ▼
      server
        │
        ▼
session worker
  └─ AgentHarness / AgentLane / tools / credentials
```

presentation facet은 raw Harness, Session, tool registry, hook, credential을 받지 않는다. session facet이 authority를 가지고 필요한 기능만 service로 노출한다.

실험용 [`mini`](https://github.com/earendil-works/pi/blob/dev/packages/coding-agent/src/experimental/mini/README.md)는 이 구조를 실제 멀티프로세스로 시험하지만, 아직 slash command, extension, skill, hook을 지원하지 않는다고 명시한다. 따라서 facet 기반 extension migration API는 아직 완성된 것으로 볼 수 없다.

## 이 모노레포 영향 분석

breaking harness API 사용 여부를 다음 패턴으로 확인했다.

```bash
rg -n '\b(AgentHarness|SessionRepo|SessionStorage|AgentHarnessTool|CommitResult|ExecutionEnv|LaneSnapshot|AgentLane)\b' packages --glob '*.ts'
```

결과는 0건이었다.

`@earendil-works/pi-agent-core`를 직접 import하는 곳은 `packages/subagent/types.ts`의 `AgentToolResult` 하나뿐이다.

```ts
import type { AgentToolResult } from "@earendil-works/pi-agent-core";
```

`AgentToolResult` 선언은 `v0.84.3`과 조사한 `dev` 커밋에서 동일한 위치와 형태로 유지된다. 나머지 패키지는 주로 다음 공개 API를 사용한다.

- `@earendil-works/pi-coding-agent`: `ExtensionAPI`, `ExtensionContext`, events, theme와 UI helper
- `@earendil-works/pi-tui`: TUI components와 rendering helper
- `@earendil-works/pi-ai` 또는 `/compat`: message types, model lookup, completion helper

조사한 `dev` 커밋에서는 다음도 확인했다.

- `packages/coding-agent/src/core/extensions/types.ts`와 public extension index는 `v0.84.3` 대비 변경 없음
- `packages/tui/src/index.ts` 변경은 mouse 관련 export 추가
- `packages/ai/src/index.ts` 변경은 assistant message frame utility export 추가
- 기존 `Message`, `AgentToolResult`, TUI import surface 제거 없음

따라서 현재 `dev` snapshot만으로 기존 익스텐션이 즉시 깨질 근거는 없다.

## 향후 영향이 큰 익스텐션

facet 모델이 실제 coding-agent extension 시스템으로 들어오면 다음 패키지를 먼저 살펴본다.

| 위험 | 패키지 | 이유 |
| --- | --- | --- |
| 높음 | `ask-user-question`, `generative-ui`, `memory-layer`, `todo-write-overlay`, `idle-screensaver` | session-side 동작과 직접적인 TUI component/modal 상태가 결합됨 |
| 높음 | `subagent` | tool 실행, session lifecycle, background process, custom editor와 TUI가 한 extension에 결합됨 |
| 중간 | `auto-name`, `headroom`, `todo-write`, `until` | context/session event와 저장 상태 계약에 의존 |
| 중간 | `codex-fast-mode`, `codex-large-context` | provider와 model authority가 session service로 이동할 가능성 |
| 낮음 | 단순 command/tool 등록 패키지 | host별 bundle 분리는 필요할 수 있지만 상태와 UI 결합이 적음 |

위 위험도는 현재 고장 여부가 아니라 facet 전환 시 예상 migration 비용이다.

## 다음 업그레이드 때 재점검할 것

1. npm 최신 버전과 release tag를 확인한다.

   ```bash
   npm view @earendil-works/pi-coding-agent version dist-tags --json
   gh api repos/earendil-works/pi/releases/latest --jq '{tag_name,published_at}'
   ```

2. release tag와 `main`, `dev`의 거리를 확인한다.

   ```bash
   gh api repos/earendil-works/pi/compare/v0.85.0...main --jq '{status,ahead_by,behind_by,total_commits}'
   # dev 브랜치가 다시 제공되는 경우에만 실행한다.
   gh api repos/earendil-works/pi/compare/v0.85.0...dev --jq '{status,ahead_by,behind_by,total_commits}'
   ```

   새 릴리스가 나왔으면 `v0.85.0`을 새 tag로 바꾼다. 브랜치나 문서가 404이면 과거 snapshot과 현재 API를 구분해 기록한다.

3. 공식 changelog와 extension/facet 문서를 먼저 읽는다.

   - [`packages/coding-agent/CHANGELOG.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md)
   - [`packages/coding-agent/docs/extensions.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md)
   - [`packages/agent/CHANGELOG.md`](https://github.com/earendil-works/pi/blob/dev/packages/agent/CHANGELOG.md)
   - [`packages/agent/docs/harness.md`](https://github.com/earendil-works/pi/blob/dev/packages/agent/docs/harness.md)
   - [`packages/agent/docs/plugins.md`](https://github.com/earendil-works/pi/blob/dev/packages/agent/docs/plugins.md)

4. 이 모노레포의 Pi import surface와 high-risk API 사용을 다시 검색한다.

   ```bash
   rg -n '@earendil-works/pi-(coding-agent|agent-core|ai|tui)' packages --glob '*.ts'
   rg -n '\b(AgentHarness|SessionRepo|SessionStorage|AgentHarnessTool|CommitResult|ExecutionEnv|LaneSnapshot|AgentLane)\b' packages --glob '*.ts'
   ```

5. 버전을 올릴 때 root `package.json`의 `pnpm.overrides`, `devDependencies`, `pnpm-lock.yaml`을 함께 갱신하고 다음을 실행한다.

   ```bash
   pnpm run verify:strict
   ```

6. facet 기반 extension loader, manifest, host bundle 규칙이 공식 문서에 등장하기 전에는 `dev`를 목표로 선행 포팅하지 않는다.

## 권고

- 다음 정식 릴리스가 현재 `main` 수준이라면 일반 dependency update로 처리한다.
- `dev`의 facet 설계는 추적하되 구현 대상으로 삼지 않는다.
- 공식 extension 문서에 host별 facet packaging 또는 기존 `ExtensionAPI` deprecation이 명시되면 별도 migration 작업을 시작한다.
- 가능하면 다음 Pi 버전 업데이트 때 정식 배포 패키지와 업스트림 `main`을 각각 사용하는 typecheck 테스트를 추가한다.
