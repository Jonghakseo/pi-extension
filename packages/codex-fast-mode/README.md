# @ryan_nookpi/pi-extension-codex-fast-mode

![codex-fast-mode: Toggles a faster, terser Codex setup per session with /codex-fast.](./cover.svg)

This extension helps pi use OpenAI Codex in a faster, lower-verbosity mode.

It is intended for `openai-codex` with the supported `gpt-5.6`, `gpt-6`, `gpt-6.1`, `gpt-6.2`, and `gpt-6.3` models, when you want quick execution and shorter responses.

## Install

```bash
pi install npm:@ryan_nookpi/pi-extension-codex-fast-mode
```

## Great for

- prioritizing speed over long explanations
- keeping Codex responses concise
- toggling a faster Codex setup per session

## Usage

```text
/codex-fast on
/codex-fast off
/codex-fast status
```

## Notes

- Target models: `openai-codex / gpt-5.6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-6-astra`, `gpt-6-luna`, `gpt-6-sol`, `gpt-6.1-sol`, `gpt-6.1-terra`, `gpt-6.2-astra`, `gpt-6.2-sol`, and `gpt-6.3-astra`. `gpt-5.4` and `gpt-5.5` are no longer targeted.
- Command descriptions and status messages abbreviate the list as `gpt-5.6, gpt-6, gpt-6.1, gpt-6.2, gpt-6.3`; matching still uses the exact model IDs above.
- This extension does not register models. `gpt-6.1-terra` needs Pi SDK `1.5.0`, the `gpt-6.2` models need `1.6.0`, and `gpt-6.3-astra` needs `1.10.0`; Pi `1.6.0` made `gpt-6.2-sol` the default `openai-codex` model. Availability still depends on your account and workspace.
- OpenAI documents Fast mode usage at 2.5x the Standard rate for included subscription limits and 2x for purchased credits and Enterprise pay-as-you-go usage. These are billing multipliers, not speed increases.
- Pi SDK `1.4.0` removed `openai-codex/gpt-5.5` because the Codex backend rejects it for ChatGPT accounts, so this extension no longer targets it.
- It always applies `text.verbosity=low`.
- When fast mode is enabled, it also injects `service_tier=priority` into the ChatGPT Codex backend request. The Codex CLI sends the same `priority` value for its Fast speed. Do not substitute the config value `fast` without verifying backend support.
- Live requests with Pi SDK `1.0.1` succeeded for `gpt-6-astra`, `gpt-6-luna`, `gpt-6-sol`, and `gpt-6.1-sol` with `priority` and low verbosity. The backend returned `service_tier=default`, so this confirms request acceptance, not actual priority scheduling or a speed increase. `gpt-6.1-terra`, the `gpt-6.2` models, and `gpt-6.3-astra` are targeted because OpenAI lists them as Fast mode models; they have not been checked with a live request yet.
- The tier is injected into the request body, which Pi's usage accounting does not see. Pi prices the response at the tier the backend reports, and the backend has reported `default`, so usage costs show the Standard rate. Pi's `serviceTier` stream option would price the requested tier, but `streamSimple()` does not forward that option.
- The setting is stored locally and persists across sessions.

## References

- OpenAI documents which models support Fast mode (GPT-6.2 Astra and Sol, GPT-6.1 Sol and Terra, GPT-6 Astra, Sol, and Luna) and its Codex credit consumption: <https://developers.openai.com/codex/speed>
- The Codex CLI maps its Fast speed to the `priority` request value: <https://github.com/openai/codex/blob/main/codex-rs/protocol/src/config_types.rs>
- OpenAI documents Astra and its API Fast mode pricing: <https://developers.openai.com/api/docs/models/gpt-6-astra>
- Pi's model catalog and provider implementation: <https://github.com/earendil-works/pi/tree/main/packages/ai/src/providers>

- OpenAI recommends the Responses API for reasoning models such as `gpt-5.6`: <https://developers.openai.com/api/docs/guides/text>
- OpenAI documents `text.verbosity=low` for shorter GPT-5-family outputs: <https://help.openai.com/en/articles/5072518-controlling-the-length-of-completions>
- OpenAI documents `service_tier=priority` as the request-level opt-in for Priority processing on the Responses API: <https://developers.openai.com/api/docs/guides/priority-processing>
