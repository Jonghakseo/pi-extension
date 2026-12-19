# @ryan_nookpi/pi-extension-web-access

![web-access: Searches the web and pulls pages, PDFs, GitHub, and YouTube into context.](./cover.svg)

Pi에 웹 검색과 웹 콘텐츠 추출 도구를 추가하는 익스텐션입니다. [pi-web-access](https://github.com/nicobailon/pi-web-access)(MIT)를 가져와 Exa 검색 하나만 남기고 줄인 fork입니다.

## 설치

```bash
pi install npm:@ryan_nookpi/pi-extension-web-access
```

`pi-web-access`와 도구 이름이 같습니다. 둘 중 하나만 설치하세요. 둘 다 있으면 Pi가 두 벌을 로드하고 어느 쪽 도구가 쓰일지 로드 순서로 정해집니다.

## 도구와 명령어

| 이름 | 종류 | 설명 |
|---|---|---|
| `web_search` | 도구 | Exa 또는 Codex 구독 OpenAI로 검색합니다(`provider`). `queries`로 여러 검색을 한 번에 보내고, `includeContent`로 본문을 백그라운드에서 받아둘 수 있습니다. `category`(`news`, `research paper`, `pdf`, `github` 등)로 Exa 결과 종류를 좁힐 수 있습니다 |
| `fetch_content` | 도구 | 웹 페이지(서버가 마크다운을 주면 그대로 사용), PDF(URL·로컬 경로), GitHub 저장소·PR·이슈, YouTube 자막에서 텍스트를 추출하고, 이미지 URL은 이미지로, YouTube·로컬 영상은 프레임 이미지로 돌려줍니다. `mode: "raw"`를 주면 HTTP(S) 응답 본문을 가공 없이 돌려줍니다 |
| `get_search_content` | 도구 | 이전 `web_search`·`fetch_content` 결과의 본문을 다시 가져옵니다. `offset`/`limit`로 잘라 읽거나 `findText`로 일치 구절만 찾을 수 있습니다 |
| `/search` | 명령어 | 저장된 검색 결과를 둘러보고 삭제합니다 |

모든 검색 쿼리나 모든 URL이 실패하거나, `fetch_content`에 `url`/`urls`가 없거나, `get_search_content`에 없는 `responseId`·인덱스를 넘기면 tool result에 `isError: true`가 붙습니다. 일부만 실패한 호출에는 붙지 않습니다.

`web_search`의 `provider`는 `auto`(기본), `exa`, `openai`입니다.

- `auto`: 현재 모델이 Codex 구독 모델(`openai-codex`)이면 OpenAI 호스티드 검색을 먼저 쓰고, 실패하면 Exa로 넘어갑니다. 다른 모델이면 Exa만 씁니다. 이 경로의 OpenAI 시도는 20초 타임아웃이고, Exa로 넘어가면 답변 맨 앞에 실패 사유를 짧은 노트로 붙입니다. 사용자가 중단하면 폴백하지 않습니다.
- `exa`: 항상 Exa입니다.
- `openai`: OpenAI만 씁니다. Codex 로그인이 없으면 폴백 없이 `/login` 안내 에러를 돌려줍니다.

내부적으로는 각 `provider` 값이 공급자 순위 목록입니다(`auto`는 Codex 모델이면 `[openai(20초), exa]`, 아니면 `[exa]`). 실행기는 목록 순서대로 시도하고, 공급자마다 결과를 `attempts`(공급자, 결과, 걸린 ms, 사유)로 남깁니다. 결과 값은 `ok`, `empty`, `skipped`(쿨다운 중), `aborted`, 또는 실패 종류(`rate_limited`, `quota_exhausted`, `auth`, `transient`, `uncertain`, `not_found`, `invalid`)입니다. 연결이 열리기 전에 실패하면 `transient`, 요청을 보낸 뒤 타임아웃이면 `uncertain`입니다. `not_found`·`invalid`는 다른 공급자도 같은 답일 것이라 거기서 멈춥니다. 다만 Codex 엔드포인트의 4xx는 계정·모델 문제라 지금처럼 Exa로 넘어갑니다. 빈 결과는 다음 공급자로 넘기고, 모두 비면 마지막 빈 결과를 돌려줍니다.

공급자가 429를 주면 `retry-after`만큼(없으면 60초, 길어도 1시간), 키·로그인을 거부하면 6시간, 할당량이 끝났다고 하면 다음 리셋까지(Exa는 다음 달 1일 UTC, Codex는 응답에 적힌 리셋 시각이나 1시간) 그 공급자를 쉬게 합니다. 키 없이 보낸 요청이 할당량 소진으로 거부되고 리셋 시각이 없으면 1시간만 쉽니다. 할당량 소진은 402이거나, 401·403·429 본문에 "quota", "credit", "plan limit"이 있을 때만으로 봅니다. 공급자가 JSON이 아닌 403(빈 본문, Cloudflare 확인 페이지 등)을 주면 키·로그인 거부가 아니라 일시 오류로 보고 쉬지 않습니다. 429 할당량 소진에 `retry-after`가 있으면 리셋까지 기다리지 않고 그만큼만 쉽니다. 쿨다운은 `~/.pi/web-access/state.json`에 적어 같은 Mac의 Pi 프로세스가 함께 봅니다(임시 파일에 쓴 뒤 이름을 바꿔 덮습니다). 키 거부·소진 쿨다운은 그 요청이 실제로 보낸 자격의 해시에 묶여 있어서(어댑터가 오류에 붙여 알려 줍니다), 키를 바꾸거나 `/login`을 다시 하면 바로 다시 시도합니다. 이 규칙들은 `tla/ProviderFailover.tla`로 모델 검사했습니다(`tla/README.md`). 키 없이 보낸 요청(키 없는 Exa MCP, 로그인 없음)이 거부된 것은 쿨다운하지 않습니다. 쿨다운 중인 공급자는 뒤에 다른 공급자가 남아 있을 때만 건너뛰고, 그때 다른 공급자가 답하면 답변 앞 노트에 건너뛴 이유가 붙습니다. 경로의 마지막 공급자(`auto`의 Exa, `exa`·`openai` 명시 지정)는 쿨다운 중이어도 부릅니다. 쿨다운만으로 검색이 실패하는 일은 없습니다. 파일을 지우면 쿨다운이 모두 풀립니다.

도구 결과 `details`에는 기존 필드에 더해 `provider`(답한 공급자, 여럿이면 `, `로 이음), `attempts`(쿼리별 `{ query, provider, outcome, ms, detail? }` 배열), `attemptSummary`(예: `openai rate_limited 812ms → exa ok 1430ms`)가 들어갑니다.

OpenAI 검색은 Pi `/login`으로 로그인한 Codex(ChatGPT 구독) 자격이 있어야 하고, 호출할 때마다 구독 사용량을 씁니다. 그 OAuth 토큰만 `https://chatgpt.com/backend-api/codex/responses`로 보내며 에러 메시지에서는 가립니다. 요청 타임아웃은 60초입니다. 검색에 쓰는 모델은 가장 최신 `luna` 계열(없으면 최신 `gpt-N`)을 고르고, `openaiSearchModel`로 고정할 수 있습니다. 도메인 필터는 호스티드 검색의 `allowed_domains`/`blocked_domains`로, 최근성과 `category`는 지시문으로 전달합니다. 결과는 인용 출처 목록과 요약 답변입니다.

`fetch_content`의 `mode`는 `readable`(기본)과 `raw`입니다. `raw`는 JSON, XML, 일반 텍스트 같은 텍스트 응답의 본문을 그대로 반환합니다. 마크다운 우선 Accept 헤더를 쓰지 않고, Readability 변환도 하지 않습니다. 응답은 5MB까지, 타임아웃은 기본 30초입니다. 이미지·PDF 같은 비텍스트 content-type은 에러로 돌려주고, HTTP 오류 상태는 본문과 함께 에러로 표시합니다. GitHub·YouTube·로컬 영상 처리와 Jina 폴백은 타지 않으며 `http://`, `https://` 외의 URL은 거부합니다.

```
fetch_content({ url: "https://example.com/api/items.json", mode: "raw" })
```

HTML 페이지는 Readability로 본문을 고릅니다. Readability가 뽑은 글자가 화면에 보이는 글자의 절반이 안 되면(목록·상품 페이지에서 소개 문단이나 장바구니만 잡는 경우) [Defuddle](https://github.com/kepano/defuddle)로 다시 뽑아 1.5배 이상 많을 때 그 결과를 씁니다. Readability가 아무것도 못 뽑거나 500자 미만일 때도 Jina Reader로 넘기기 전에 Defuddle을 먼저 시도합니다. 원본 이슈 #673의 예시 페이지에서는 6개 중 4개가 본문을 되찾았고(Flutter 위젯 목록 1,164→11,311자 등), 일반 글·문서 11개는 결과가 그대로였습니다.

이미지 URL(PNG, JPEG, WebP, GIF)은 모델이 볼 수 있는 이미지로 돌려줍니다. 한 변이 2000px를 넘으면 Pi의 이미지 축소 기능으로 줄이고, 파일은 20MB까지 받습니다. 이미지는 URL 하나만 fetch할 때 결과에 붙고, 여러 URL을 함께 fetch하면 목록에 크기만 적힙니다. SVG는 마크업을 텍스트로 돌려주고, AVIF 같은 다른 이미지 형식은 에러입니다.

PDF는 URL이든 로컬 경로(`/`, `./`, `../`, `~/`, `file://`)든 본문을 마크다운으로 돌려줍니다. 앞 100쪽까지, 파일은 20MB까지 읽습니다. 결과 맨 위에 사본 경로가 붙고, 사본은 임시 폴더의 `pi-web-pdf`(macOS는 `$TMPDIR/pi-web-pdf`)에 본인만 읽을 수 있게 저장됩니다. 그 이름이 링크이거나 다른 사용자의 폴더면 이 프로세스만 쓰는 `pi-web-pdf-XXXXXX` 폴더에 저장합니다. 같은 URL이나 경로를 다시 읽으면 같은 파일을 덮어씁니다. 글자 층이 없는 스캔 PDF는 OCR을 하지 않으므로 빈 본문 대신 에러를 돌려줍니다.

YouTube URL을 `timestamp`·`frames` 없이 넣으면 자막 대본을 돌려줍니다. yt-dlp로 자막 목록을 읽고, 영상에서 말하는 언어의 업로드 자막, 그 언어의 음성 인식 자막(`xx-orig`), 업로드된 한국어·영어 자막 순으로 고릅니다. 기계 번역 자막은 YouTube가 HTTP 429로 막는 일이 많아 고르지 않습니다. 대본은 30초 남짓마다 `[m:ss]` 시각이 붙은 문단으로 묶이고, 맨 위에 제목·채널·길이·고른 자막이 붙습니다. 자막이 없는 영상(음악, 환경음 등)은 `timestamp`·`frames`를 쓰라는 에러를 돌려줍니다. 연령 제한 영상은 로그인이 필요해 읽지 못합니다.

한 네트워크에서 자막을 짧은 시간에 많이 받으면 YouTube가 Google의 "automated queries" 페이지와 함께 HTTP 429를 주고, 몇 시간 동안 모든 자막 요청을 막습니다(영상 정보와 영상·오디오 다운로드는 그대로 됩니다). 그래서 자막은 Node fetch 대신 yt-dlp가 앞서 읽은 영상 정보로 받습니다(`--load-info-json`). yt-dlp는 자막을 브라우저와 같은 방식으로 요청하고, 영상 정보를 다시 읽지 않습니다. 한 번 읽은 대본은 7일 동안 캐시에서 돌려줘 YouTube에 다시 묻지 않습니다(`~/.pi/youtube-transcripts`, `PI_WEB_ACCESS_CACHE_ROOT`를 따릅니다). 자막 요청은 10초 이상 띄우고 한 시간에 20개까지만 보냅니다. 429를 받으면 1시간 동안 자막 요청을 멈추고, 그 뒤에도 계속 막히면 2시간, 4시간… 최대 12시간으로 늘립니다. 멈춘 동안에는 YouTube에 요청하지 않고 언제까지 멈추는지 바로 알려 줍니다. 이 상태는 `~/.pi/web-access/youtube-captions.json`에 있어 같은 Mac의 Pi 프로세스가 함께 지키고, 파일을 지우면 풀립니다.

YouTube·로컬 영상의 `timestamp`·`frames`는 그 시점의 화면을 JPEG로 돌려줍니다. YouTube는 스트림 주소를 ffmpeg로 직접 열면 403이 나므로, yt-dlp가 요청한 시점마다 1초 구간(720p 이하)을 받고 ffmpeg가 그 첫 프레임을 뽑습니다. 영상 정보를 읽는 데 3~5초, 구간을 받는 데 프레임 수에 따라 10~20초쯤 걸립니다.

`github.com/<owner>/<repo>/pull/<n>`과 `/issues/<n>` URL(`#issuecomment-...`, `#discussion_r...` 앵커 포함)은 `gh api`로 가져와 제목, 상태, 본문, 대화 코멘트를 마크다운으로 렌더합니다. PR이면 브랜치, 변경 파일, 리뷰 결과, 리뷰 코멘트도 들어갑니다. 코멘트·파일은 목록마다 최대 300개(100개씩 3페이지)까지 읽고, 더 있으면 그렇다고 표시합니다. 앵커가 가리키는 코멘트가 목록에 없으면 따로 가져와 `[anchored]`로 표시하며, 그 코멘트가 URL의 PR·이슈에 속하지 않으면 쓰지 않습니다. `gh`가 없거나 로그인되지 않았거나 호출이 실패하면 일반 HTTP 추출로 넘어갑니다. 저장소 루트나 `blob`·`tree` URL은 기존 GitHub 저장소 처리를 그대로 탑니다.

추출한 텍스트 안의 `data:` URI(base64 이미지 등)는 `[pi-web-access inline data URI omitted; mime=...; encodedBytes=...; sha256=...]` 형태의 표시로 바뀝니다. 모델 출력과 세션에 저장되는 본문 어디에도 base64 페이로드가 남지 않습니다. `web_search`가 함께 가져온 본문도 저장 전에 같은 처리를 거칩니다. `mode: "raw"`는 본문을 그대로 돌려주는 모드라서 이 처리를 하지 않습니다.

`fetch_content`가 가져온 URL 전문은 세션 JSONL이 아니라 Pi 설정 디렉터리(`~/.pi`) 아래 `web-search-cache`에 저장됩니다. 세션에는 URL·제목·길이 같은 메타데이터와 캐시 참조만 남습니다. 캐시 수명은 1시간이고 최대 128개, 128MiB입니다. 한도를 넘으면 오래된 항목부터 지웁니다. macOS·Linux에서 디렉터리는 `0700`, 파일은 `0600`으로 유지합니다. `PI_WEB_ACCESS_CACHE_ROOT`로 루트 디렉터리를 바꿀 수 있고, 캐시는 그 안의 `web-search-cache`에 생깁니다. 같은 값 없이 이어 연 세션은 거기 저장된 본문을 읽지 못합니다. 캐시가 만료되거나 지워진 뒤 `get_search_content`를 부르면 "Cached fetched content is missing or expired" 에러가 URL별로 나옵니다. 캐시 도입 전 세션에 본문이 그대로 들어 있는 기록은 1시간 안이면 그대로 읽힙니다.

Pi `codemode` 스크립트에서 `tools.web_search`와 `tools.fetch_content`를 부르면 텍스트 대신 구조화된 데이터를 돌려줍니다(두 도구의 `outputSchema`). `web_search`는 `{ responseId, fetchId, queries: [{ query, answer, error, provider?, attempts?: [{ provider, outcome, ms, detail? }], results: [{ title, url, snippet }] }] }`이고, `fetch_content`는 `{ responseId, urls: [{ url, title, content, error, duration? }] }`입니다. `content`는 모델에게 보이는 30,000자 상한 없이 추출한 전문입니다. 모든 쿼리나 URL이 실패해도 쿼리·URL별 `error`가 담긴 데이터가 함께 오고 `isError`가 붙습니다. 스크립트가 부른 `web_search`에서는 `includeContent`가 백그라운드 대신 본문을 받을 때까지 기다리고, 결과의 `fetchId`로 `get_search_content`를 쓸 수 있습니다. 모델이 직접 부를 때의 출력은 그대로입니다.

```js
const { queries } = await tools.web_search({ queries: ["pi codemode", "exa search"] });
const pages = await tools.fetch_content({ urls: queries.flatMap((q) => q.results.slice(0, 1).map((r) => r.url)) });
return pages.urls.map((u) => ({ url: u.url, chars: u.content.length, error: u.error }));
```

`get_search_content`는 저장된 본문을 `offset`/`limit`(기본·최대 30,000자)으로 잘라 돌려주고, 더 남았으면 다음 `offset`을 안내합니다. `findText`(문자열 또는 최대 10개 배열)를 주면 본문 전체를 읽지 않고 일치 구절과 앞뒤 문맥만 돌려줍니다. `findMode`는 `exact`, `case-insensitive`(기본), `fuzzy`이고, 출력은 20,000자로 제한되며 매치 수가 함께 표시됩니다. `findText`와 `offset`/`limit`을 같이 주거나 `findText` 없이 `findMode`만 주면 에러입니다.

```
get_search_content({ responseId: "abc123", urlIndex: 0, offset: 30000 })
get_search_content({ responseId: "abc123", urlIndex: 0, findText: ["timeout", "retry"], findMode: "fuzzy" })
```

## 설정

설정 없이 키 없는 Exa MCP로 동작합니다(Codex 구독 OpenAI 검색은 `/login`만 있으면 되고 설정이 필요 없습니다). 무료 한도를 넘기면 Exa API 키를 넣습니다.

- 환경 변수 `EXA_API_KEY`
- 또는 `~/.pi/web-search.json`

```json
{
  "exaApiKey": "...",
  "openaiSearchModel": "gpt-5.4",
  "githubClone": { "enabled": true },
  "githubPrIssue": { "enabled": true },
  "video": { "enabled": true, "maxSizeMB": 50 },
  "fetchContent": {
    "domainPolicy": { "allow": ["example.com"], "deny": ["blocked.example.com"] },
    "curl": "curl_chrome146"
  },
  "ssrf": { "allowRanges": ["198.18.0.0/15"] },
  "shortcuts": { "activity": "ctrl+shift+w" }
}
```

`fetch_content`가 직접 보내는 HTTP(S) 요청(일반 추출, `mode: "raw"`, PDF 다운로드)은 SSRF 가드를 거칩니다. 호스트를 DNS로 풀어 사설·루프백·링크로컬·메타데이터 주소(`10.0.0.0/8`, `127.0.0.0/8`, `169.254.0.0/16`, `fc00::/7` 등)로 향하면 요청 전에 막고, redirect는 수동으로 따라가며 매 hop을 다시 검사합니다. Surge 같은 TUN/fake-IP 프록시가 공개 도메인을 `198.18.0.0/15`로 풀어 막히는 환경이라면 `ssrf.allowRanges`에 필요한 CIDR만 적어 예외로 둘 수 있습니다. 잘못된 항목은 조용히 무시하지 않고 에러가 납니다.

로컬 개발 서버(`http://localhost:3000` 등)와 사설망 URL은 기본으로 막힙니다. 열려면 `ssrf.allowRanges`에 해당 대역을 넣습니다. 루프백은 `"127.0.0.0/8"`(또는 `"::1/128"`)이고, 이 대역이 들어 있으면 `localhost`와 `*.localhost`의 하드 차단이 풀립니다. 사설망은 `"10.0.0.0/8"`, `"192.168.0.0/16"` 같은 CIDR을 적습니다. 차단 에러 메시지에도 같은 방법이 안내됩니다. 예외로 열린 내부 주소는 Jina Reader 폴백으로 보내지 않습니다. `ssrf.allowRanges`로 연 대역(예: fake-IP 프록시의 `198.18.0.0/15`)으로 해석되는 호스트도 같은 이유로 Jina Reader 폴백을 쓰지 않습니다. `localhost`/`*.localhost`는 DNS로 풀린 주소가 허용 대역에 실제로 속할 때만 열립니다(`::1/128`만 허용했는데 IPv4로 풀리면 막힘). `ssrf`와 `fetchContent.domainPolicy` 설정은 프로세스 단위로 캐시되므로 수정한 뒤에는 Pi를 재시작(또는 `/reload`)해야 반영됩니다.

`fetchContent.domainPolicy`는 선택 사항이고 생략하면 꺼집니다. 호스트 이름은 자기 자신과 서브도메인에 모두 매치되며, 두 목록에 다 걸리면 `deny`가 이깁니다. `allow`가 비어 있지 않으면 거기에 없는 호스트는 거부합니다. GitHub·YouTube처럼 별도 처리하는 URL과 redirect 대상에도 적용하고, 로컬 파일 경로는 대상이 아닙니다. 막힌 URL은 Jina Reader 폴백으로도 보내지 않습니다. 설정이 잘못되면 fetch를 허용하지 않고 에러를 돌려줍니다.

`fetchContent.curl`은 선택 사항이고 생략하면 꺼집니다. 설정하면 Node fetch로 페이지를 읽지 못했을 때(403, 봇 검사 페이지, 빈 본문 등) 이 명령으로 한 번 더 읽고, 그래도 안 되면 Jina Reader로 넘어갑니다. [curl-impersonate](https://github.com/lexiforest/curl-impersonate)의 `curl_chrome146`처럼 Chrome과 같은 방식으로 TLS 연결을 여는 명령을 쓰라고 만든 설정입니다(`brew install curl-impersonate`). 문자열이면 명령 하나, 배열이면 명령과 인자입니다(예: `["curl-impersonate", "--impersonate", "chrome146"]`). 이 경로에서는 확장의 User-Agent를 보내지 않아 명령이 흉내 내는 브라우저의 User-Agent가 쓰이고, redirect는 curl이 따라가지 않고 확장이 hop마다 SSRF 가드와 도메인 정책을 다시 검사합니다. 프록시 환경 변수는 쓰지 않습니다. 둘 다 실패하면 에러에 `(curl: ...)`로 curl 쪽 사유가 붙습니다. `mode: "raw"`는 Node fetch만 씁니다. curl 시도는 직접 fetch 시간 제한의 3분의 1(기본 10초)까지만 기다리고, URL 하나에 Node·curl·Jina를 합쳐 그 1.5배(기본 45초)를 넘기지 않습니다. 시간이 다 되면 `Timed out after 30s`처럼 알립니다. 형식이 잘못된 설정은 Node fetch가 성공할 페이지에서도 바로 에러를 돌려주고, 명령을 찾을 수 없으면 세션을 시작할 때 Pi 알림으로 알려 줍니다(그동안 Node fetch는 그대로 동작합니다). 봇 차단이 많은 페이지 70개로 시험했을 때 직접 읽은 페이지가 21개에서 35~36개로 늘었고, 그중 19개를 설정 전후로 비교하니 성공이 10개에서 17개로, 걸린 시간 합계가 89초에서 21초로 줄었습니다.

Exa 사용량은 `~/.pi/exa-usage.json`에 기록됩니다. 공급자 쿨다운은 `~/.pi/web-access/state.json`에 있습니다. PDF 사본은 임시 폴더의 `pi-web-pdf`에 저장됩니다.

## 선택 의존성

없어도 설치와 검색은 됩니다. 해당 기능을 쓸 때만 필요합니다.

| 기능 | 필요한 것 | 설치 |
|---|---|---|
| GitHub 저장소 clone·API, PR·이슈 추출 | `gh` | `brew install gh` 후 `gh auth login` |
| YouTube 영상 | `yt-dlp`, `ffmpeg` | `brew install yt-dlp ffmpeg` |
| 로컬 영상 프레임 | `ffmpeg` | `brew install ffmpeg` |

## 원본 대비 차이

- 검색 공급자 계약(`providers/base.ts`의 `ProviderSpec`, `ProviderError`, `classifyHttp`)과 순위 페일오버·쿨다운 규칙(`routing/run.ts`, `routing/cooldowns.ts`)은 [freescraperapi](https://github.com/Atipico1/freescraperapi)(MIT, Copyright (c) 2026 Seongil Park, 커밋 `4012b5a`)의 `providers/base.py`, `engine.py`, `store.py`를 TypeScript로 옮긴 것입니다. 원본의 planner 점수, 할당량 장부(예약·정산), health, 응답 캐시, `explain`, 공급자 자동 등록은 가져오지 않았습니다. 쿨다운은 SQLite 대신 JSON 파일에 두고, 키 없이 보낸 요청의 `auth` 실패는 쿨다운하지 않으며, 키 거부·소진 쿨다운을 요청에 실제로 쓴 자격의 해시에 묶었고, Codex 4xx는 멈추지 않고 넘어갑니다. 할당량 소진을 판단하는 단어 목록은 원본보다 좁고(잘못 짚으면 한 달 쿨다운이 걸리므로), 429 쿨다운은 1시간, 키 없는 요청의 소진 쿨다운은 리셋 시각이 없으면 1시간으로 제한하며, JSON 아닌 403은 어느 공급자든 쿨다운하지 않습니다. 원본은 쿨다운 중인 공급자를 늘 건너뛰지만, 여기서는 경로의 마지막 공급자를 쿨다운 중에도 부릅니다.
- 검색 provider는 Exa(키 또는 키 없는 MCP)와, Pi `/login`으로 로그인한 Codex 구독 OpenAI(원본의 `openai-search`)만 남겼습니다. OpenAI는 `openaiApiKey`/`OPENAI_API_KEY`, `openaiResponsesUrl` 게이트웨이, provider baseUrl 재사용, alpha search, 현재 모델 직접 검색, Kimi를 가져오지 않았고 Codex 엔드포인트로만 요청합니다. 원본의 `auto` 라우팅은 `openai-codex` 모델일 때 OpenAI, 실패하면 Exa로 단순화했습니다.
- 실패한 호출을 `isError: true`로 표시합니다(원본 0.37.0).
- `fetch_content`가 HTTP 요청에서 `text/markdown`을 먼저 요청합니다(원본 0.36.0). 서버가 `text/markdown`·`text/x-markdown`으로 답하면 Readability를 거치지 않고 본문을 그대로 씁니다. 500자 미만의 짧은 마크다운은 브라우저 Accept 헤더로 한 번 더 요청합니다.
- `fetch_content`에 `mode: "raw"`를 추가했습니다(원본). 원본의 `answer` 모드와 `auth` 프로필은 가져오지 않았습니다.
- 추출 텍스트의 인라인 `data:` URI를 길이가 들어간 생략 표시로 바꿉니다(원본의 `data-uri-sanitize`). 원본과 같이 `raw` 모드는 제외합니다.
- 직접 fetch에 SSRF 가드와 `fetchContent.domainPolicy`를 넣었습니다(원본의 `ssrf-protection`). 이 fork에는 프록시 경로가 없어 `ssrf.trustEnvProxy`와 프록시 관련 처리는 가져오지 않았고, `ssrf.allowRanges`만 남겼습니다.
- GitHub PR·이슈 URL을 `gh api`로 가져와 렌더합니다(원본의 `github-issue-pr`). 원본의 `gh pr view --json` 필드 조합, REST 폴백, 체크 롤업·연결된 이슈 표시는 가져오지 않았습니다. `gh`가 실패하면 일반 HTTP 추출로 넘어갑니다. 끄려면 `githubPrIssue.enabled: false`입니다.
- `web_search`에 Exa `category`를 추가했습니다(원본 0.36.0). 원본처럼 목록으로 제한하지 않고 문자열을 그대로 넘깁니다. API 키가 있으면 요청 body의 `category`로, 키 없는 MCP 경로는 필터를 받지 못하므로 쿼리 텍스트 뒤에 덧붙입니다. 원본의 MCP 고급 도구 시도는 가져오지 않았습니다.
- `fetch_content` 전문을 `web-search-cache` 디스크 캐시에 저장하고 세션에는 참조만 남깁니다(원본 `storage.ts`). 원본의 research 결과 저장과, 여러 세션이 한 프로세스에서 같은 결과를 공유할 때 쓰는 holder 계수는 가져오지 않았습니다.
- `get_search_content`에 `offset`/`limit`/`findText`/`findMode`를 추가했습니다(원본의 `content-find`). 검색 결과와 fetch 본문 모두에 적용되고, 원본의 research artifact 페이징과 검색 결과 페이지의 continuation 예산 계산은 가져오지 않았습니다.
- Pi `codemode` 스크립트에 `web_search`·`fetch_content`의 구조화된 결과를 돌려줍니다(원본 0.37.0). 스크립트가 부른 `web_search`의 `includeContent`는 완료를 기다립니다. 원본의 `outputSchema`에 있던 `providers`, `mimeType`, `status` 필드는 이 fork에 해당 데이터가 없어 뺐고, MCP 서버 쪽 구조화 출력도 없습니다.
- PDF 본문을 결과로 돌려주고 사본은 임시 폴더에 둡니다(원본 0.46.0). 로컬 PDF 경로도 읽습니다(원본 0.49.0). 원본의 Datalab·Gemini·자체 엔드포인트 PDF 엔진은 가져오지 않았고, 같은 출처의 사본은 새 파일을 만들지 않고 덮어씁니다.
- YouTube 자막 대본은 원본처럼 Gemini에 맡기지 않고 yt-dlp가 알려 준 자막(json3)을 받아 만듭니다. 원본에 없는 기능입니다. YouTube 프레임도 원본과 달리 yt-dlp가 받은 구간에서 뽑습니다.
- 이미지 URL을 이미지로 돌려줍니다(원본 0.46.0 무렵). 원본의 `image.enabled` 설정은 두지 않았고, SVG는 텍스트로 돌려줍니다. 대소문자가 섞인 Content-Type(`Image/PNG`)도 같은 형식으로 봅니다(원본 0.46.0).
- `fetchContent.curl`을 추가했습니다(원본 0.46.0). 원본은 curl을 첫 시도로 쓰지만 여기서는 Node fetch가 실패했을 때의 두 번째 시도로만 씁니다. Node로 읽히던 페이지(예: NCBI PMC)가 curl에서는 봇 검사 페이지를 받는 일이 있어서입니다. 프록시와 `auth` 프로필이 없어 관련 처리는 가져오지 않았습니다.
- Readability가 페이지 일부만 잡았을 때 Defuddle로 보완합니다(원본 0.48.0, 같은 기준값). 원본은 Defuddle 0.19.3을, 여기서는 0.19.13을 씁니다. 0.19.13에서는 GitHub Trending처럼 필터 목록만 더 붙던 페이지가 Readability 결과로 남습니다.
- Gemini·Perplexity·브라우저 쿠키 기반 경로를 제거했습니다.
- 라이선스는 원본 MIT 표기를 유지합니다. `LICENSE`를 참고하세요.
