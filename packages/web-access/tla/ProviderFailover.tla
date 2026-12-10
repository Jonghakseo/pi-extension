---------------------------- MODULE ProviderFailover ----------------------------
(***************************************************************************)
(* web_search provider failover and the shared cooldown file.              *)
(*                                                                         *)
(* Model of routing/run.ts (runRoute, activeCooldown, cooldownFor) and     *)
(* routing/cooldowns.ts (createFileCooldownStore), with search.ts routes.  *)
(* Several Pi processes (main session, subagents, task workers, the CLI)   *)
(* run searches at once and share ~/.pi/web-access/state.json.            *)
(*                                                                         *)
(* Atomicity follows the code:                                             *)
(* - store.get is one readFileSync of a file only ever replaced by rename, *)
(*   so it is one step.                                                    *)
(* - store.set is synchronous inside a process but is read-modify-write    *)
(*   across processes: SetRead and SetWrite are separate steps.            *)
(* - every `await` (credential lookup, provider call) is a step boundary,  *)
(*   and the credential can change (new key, /login, token refresh)        *)
(*   between any two steps.                                                *)
(*                                                                         *)
(* MODE picks the rule under test, newest first:                           *)
(*   "fixed"    the code now: the last provider of a route is never        *)
(*              skipped; a cooldown names the credential the adapter       *)
(*              reports it sent (markSentCredential).                      *)
(*   "preRead"  0cb8b86: the credential is looked up before the call.      *)
(*   "skipLast" cb9e91e: as preRead, and every cooling provider is skipped,*)
(*              the last one too.                                          *)
(*   "postRead" ec3d10f: every cooling provider is skipped; the credential *)
(*              is looked up after the failure.                            *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS
    Procs,          \* Pi processes searching at once
    MaxReq,         \* searches per process
    MaxTime,        \* clock ticks
    MaxRotations,   \* credential changes
    MODE

Providers == {"openai", "exa"}
Creds == {"none", "k1", "k2"}           \* "none": keyless Exa MCP / no Codex login
\* Codex starts logged in, Exa keyless; Rotate moves either anywhere in Creds.
InitCred == [openai |-> "k1", exa |-> "none"]
\* search.ts searchRoute: auto on Codex, auto otherwise or explicit exa, explicit openai.
Routes == {<<"openai", "exa">>, <<"exa">>, <<"openai">>}
\* What one provider call can end in. notfound stands for not_found and invalid,
\* transient for transient and uncertain (neither cools down).
Responses == {"ok", "empty", "rate", "auth", "quota", "transient", "notfound", "abort"}
NoEntry == [until |-> 0, kind |-> "none", cred |-> "unbound"]
RateDur == {1}           \* retry-after (capped at 1h), or 60 s: short
AuthDur == 3             \* 6 hours
QuotaDur == 3            \* month reset for a keyed call
KeylessQuotaDur == 1     \* keyless quota without a reset: 1 hour

VARIABLES
    now, store, cred, rotations,
    pc, route, idx, att, lastEmpty, result, reqs,
    pre, sent, pkind, pdur, snap,
    rejected,       \* ghost: credentials each provider really refused (auth/quota)
    wrongSkip,      \* ghost: a provider was skipped for a credential it never refused
    lostUpdate      \* ghost: a stale write replaced another process's live cooldown

procVars == <<pc, route, idx, att, lastEmpty, result, reqs, pre, sent, pkind, pdur, snap>>
vars == <<now, store, cred, rotations, procVars, rejected, wrongSkip, lostUpdate>>

Entries == [until : 0..(MaxTime + AuthDur + 2), kind : {"none", "rate", "auth", "quota"},
            cred : Creds \cup {"unbound"}]
Outcomes == Responses \cup {"skipped"}

TypeOK ==
    /\ now \in 0..MaxTime
    /\ store \in [Providers -> Entries]
    /\ cred \in [Providers -> Creds]
    /\ pc \in [Procs -> {"idle", "check", "precred", "call", "postcred", "setread", "setwrite", "done"}]
    /\ result \in [Procs -> {"none", "ok", "empty", "error", "stopped", "aborted"}]
    /\ \A p \in Procs : \A i \in 1..Len(att[p]) : att[p][i].out \in Outcomes

Active(e) == e.kind # "none" /\ e.until > now

Init ==
    /\ now = 0
    /\ store = [q \in Providers |-> NoEntry]
    /\ cred = InitCred
    /\ rotations = 0
    /\ pc = [p \in Procs |-> "idle"]
    /\ route = [p \in Procs |-> <<"exa">>]
    /\ idx = [p \in Procs |-> 1]
    /\ att = [p \in Procs |-> <<>>]
    /\ lastEmpty = [p \in Procs |-> FALSE]
    /\ result = [p \in Procs |-> "none"]
    /\ reqs = [p \in Procs |-> 0]
    /\ pre = [p \in Procs |-> "none"]
    /\ sent = [p \in Procs |-> "none"]
    /\ pkind = [p \in Procs |-> "none"]
    /\ pdur = [p \in Procs |-> 1]
    /\ snap = [p \in Procs |-> [q \in Providers |-> NoEntry]]
    /\ rejected = [q \in Providers |-> {}]
    /\ wrongSkip = FALSE
    /\ lostUpdate = FALSE

Prov(p) == route[p][idx[p]]
SkipsLast == MODE \in {"skipLast", "postRead"}
ReadsBefore == MODE \in {"preRead", "skipLast"}
IsLast(p) == idx[p] = Len(route[p])

\* Move on to the next provider, or finish the route (runRoute after the loop).
Advance(p, empty) ==
    IF idx[p] < Len(route[p])
    THEN /\ idx' = [idx EXCEPT ![p] = @ + 1]
         /\ pc' = [pc EXCEPT ![p] = "check"]
         /\ UNCHANGED result
    ELSE /\ UNCHANGED idx
         /\ pc' = [pc EXCEPT ![p] = "done"]
         /\ result' = [result EXCEPT ![p] = IF empty THEN "empty" ELSE "error"]

Start(p) ==
    /\ pc[p] \in {"idle", "done"}
    /\ reqs[p] < MaxReq
    /\ \E r \in Routes : route' = [route EXCEPT ![p] = r]
    /\ idx' = [idx EXCEPT ![p] = 1]
    /\ att' = [att EXCEPT ![p] = <<>>]
    /\ lastEmpty' = [lastEmpty EXCEPT ![p] = FALSE]
    /\ result' = [result EXCEPT ![p] = "none"]
    /\ reqs' = [reqs EXCEPT ![p] = @ + 1]
    /\ pc' = [pc EXCEPT ![p] = "check"]
    /\ UNCHANGED <<now, store, cred, rotations, pre, sent, pkind, pdur, snap, rejected, wrongSkip, lostUpdate>>

\* activeCooldown: a bound cooldown holds only while the same credential is in use.
\* (get and the credential lookup are merged into one step: the gap between them only
\* changes which credential is compared, which Rotate already covers.)
Cooling(p) ==
    LET e == store[Prov(p)]
    IN Active(e) /\ (e.cred = "unbound" \/ e.cred = cred[Prov(p)])

Check(p) ==
    /\ pc[p] = "check"
    /\ IF Cooling(p) /\ (SkipsLast \/ ~IsLast(p))
       THEN /\ att' = [att EXCEPT ![p] = Append(@, [prov |-> Prov(p), out |-> "skipped"])]
            /\ wrongSkip' = (wrongSkip \/ (store[Prov(p)].kind \in {"auth", "quota"}
                                           /\ cred[Prov(p)] \notin rejected[Prov(p)]))
            /\ Advance(p, lastEmpty[p])
            /\ UNCHANGED lastEmpty
       ELSE /\ pc' = [pc EXCEPT ![p] = IF ReadsBefore THEN "precred" ELSE "call"]
            /\ UNCHANGED <<att, wrongSkip, idx, result, lastEmpty>>
    /\ UNCHANGED <<now, store, cred, rotations, route, reqs, pre, sent, pkind, pdur, snap, rejected, lostUpdate>>

\* preRead, skipLast: const credential = await currentCredential(step), before the call.
PreCred(p) ==
    /\ pc[p] = "precred"
    /\ pre' = [pre EXCEPT ![p] = cred[Prov(p)]]
    /\ pc' = [pc EXCEPT ![p] = "call"]
    /\ UNCHANGED <<now, store, cred, rotations, route, idx, att, lastEmpty, result, reqs, sent, pkind, pdur, snap,
                   rejected, wrongSkip, lostUpdate>>

NeedsEntry(kind, c) ==
    \/ kind = "rate"
    \/ kind = "quota"
    \/ (kind = "auth" /\ c # "none")    \* nothing of ours was refused without a credential

\* The adapter resolves the credential again and sends it; the provider answers.
Call(p) ==
    /\ pc[p] = "call"
    /\ \E r \in Responses, d \in RateDur :
        /\ sent' = [sent EXCEPT ![p] = cred[Prov(p)]]
        /\ att' = [att EXCEPT ![p] = Append(@, [prov |-> Prov(p), out |-> r])]
        /\ rejected' = IF r \in {"auth", "quota"}
                       THEN [rejected EXCEPT ![Prov(p)] = @ \cup {cred[Prov(p)]}]
                       ELSE rejected
        /\ pkind' = [pkind EXCEPT ![p] = r]
        /\ pdur' = [pdur EXCEPT ![p] = d]
        /\ CASE r = "ok" ->
                    /\ pc' = [pc EXCEPT ![p] = "done"] /\ result' = [result EXCEPT ![p] = "ok"]
                    /\ UNCHANGED <<idx, lastEmpty>>
             [] r = "abort" ->
                    /\ pc' = [pc EXCEPT ![p] = "done"] /\ result' = [result EXCEPT ![p] = "aborted"]
                    /\ UNCHANGED <<idx, lastEmpty>>
             [] r = "empty" ->
                    /\ lastEmpty' = [lastEmpty EXCEPT ![p] = TRUE]
                    /\ Advance(p, TRUE)
             [] r = "notfound" ->
                    /\ pc' = [pc EXCEPT ![p] = "done"] /\ result' = [result EXCEPT ![p] = "stopped"]
                    /\ UNCHANGED <<idx, lastEmpty>>
             [] r = "transient" ->
                    /\ Advance(p, lastEmpty[p]) /\ UNCHANGED lastEmpty
             [] OTHER ->     \* rate, auth, quota
                    /\ UNCHANGED <<idx, result, lastEmpty>>
                    /\ pc' = [pc EXCEPT ![p] = IF MODE = "postRead" THEN "postcred" ELSE "setread"]
    /\ UNCHANGED <<now, store, cred, rotations, route, reqs, pre, snap, wrongSkip, lostUpdate>>

\* postRead: await currentCredential(step) after the failure.
PostCred(p) ==
    /\ pc[p] = "postcred"
    /\ pre' = [pre EXCEPT ![p] = cred[Prov(p)]]
    /\ pc' = [pc EXCEPT ![p] = "setread"]
    /\ UNCHANGED <<now, store, cred, rotations, route, idx, att, lastEmpty, result, reqs, sent, pkind, pdur, snap,
                   rejected, wrongSkip, lostUpdate>>

\* fixed: the adapters tag every failure with what they sent, so the lookup after the
\* failure (the fallback for an adapter that does not) is not modelled.
UsedCred(p) == IF MODE = "fixed" THEN sent[p] ELSE pre[p]

\* cooldownFor; NoEntry when the failure earns none.
NewEntry(p) ==
    LET k == pkind[p]
        c == UsedCred(p)
    IN IF ~NeedsEntry(k, c) THEN NoEntry
       ELSE CASE k = "rate" -> [until |-> now + pdur[p], kind |-> "rate", cred |-> "unbound"]
              [] k = "auth" -> [until |-> now + AuthDur, kind |-> "auth", cred |-> c]
              [] OTHER -> [until |-> now + IF c = "none" THEN KeylessQuotaDur ELSE QuotaDur,
                           kind |-> "quota", cred |-> c]

\* store.set, first half: readState and drop expired entries.
SetRead(p) ==
    /\ pc[p] = "setread"
    /\ IF NewEntry(p) = NoEntry
       THEN /\ Advance(p, lastEmpty[p]) /\ UNCHANGED snap
       ELSE /\ snap' = [snap EXCEPT ![p] = [q \in Providers |-> IF Active(store[q]) THEN store[q] ELSE NoEntry]]
            /\ pc' = [pc EXCEPT ![p] = "setwrite"]
            /\ UNCHANGED <<idx, result>>
    /\ UNCHANGED <<now, store, cred, rotations, route, att, lastEmpty, reqs, pre, sent, pkind, pdur, rejected,
                   wrongSkip, lostUpdate>>

\* store.set, second half: write the temporary file and rename it over state.json.
SetWrite(p) ==
    /\ pc[p] = "setwrite"
    /\ LET written == [snap[p] EXCEPT ![Prov(p)] = NewEntry(p)]
       IN /\ store' = written
          /\ lostUpdate' = (lostUpdate \/ \E q \in Providers \ {Prov(p)} :
                               Active(store[q]) /\ written[q] # store[q])
    /\ Advance(p, lastEmpty[p])
    /\ UNCHANGED <<now, cred, rotations, route, att, lastEmpty, reqs, pre, sent, pkind, pdur, snap, rejected,
                   wrongSkip>>

Tick ==
    /\ now < MaxTime
    /\ now' = now + 1
    /\ UNCHANGED <<store, cred, rotations, procVars, rejected, wrongSkip, lostUpdate>>

\* A new key, a fresh /login, or an OAuth refresh.
Rotate ==
    /\ rotations < MaxRotations
    /\ \E q \in Providers, c \in Creds :
        /\ c # cred[q]
        /\ cred' = [cred EXCEPT ![q] = c]
    /\ rotations' = rotations + 1
    /\ UNCHANGED <<now, store, procVars, rejected, wrongSkip, lostUpdate>>

ProcNext(p) == Start(p) \/ Check(p) \/ PreCred(p) \/ Call(p) \/ PostCred(p) \/ SetRead(p) \/ SetWrite(p)

Next == (\E p \in Procs : ProcNext(p)) \/ Tick \/ Rotate

\* Fingerprint only what still matters: a value left over from an earlier step is dead.
View ==
    <<now, store, cred, rotations, pc, route, idx, att, lastEmpty, result, reqs, rejected, wrongSkip, lostUpdate,
      [p \in Procs |-> <<IF pc[p] \in {"call", "postcred", "setread", "setwrite"} THEN pre[p] ELSE "-",
                         IF pc[p] \in {"postcred", "setread", "setwrite"} THEN <<sent[p], pkind[p], pdur[p]>> ELSE "-",
                         IF pc[p] = "setwrite" THEN snap[p] ELSE "-">>]>>

Sym == Permutations(Procs)

Spec == Init /\ [][Next]_vars /\ \A p \in Procs : WF_vars(ProcNext(p) /\ pc[p] \notin {"idle", "done"})

-----------------------------------------------------------------------------
\* Invariants

Outs(p) == [i \in 1..Len(att[p]) |-> att[p][i].out]
Provs(p) == [i \in 1..Len(att[p]) |-> att[p][i].prov]

\* A search never fails because of cooldowns alone: the last provider of the route was
\* really called whenever the route ran to its end.
LastAlwaysTried ==
    \A p \in Procs :
        (pc[p] = "done" /\ result[p] \in {"error", "empty"})
            => /\ Len(att[p]) > 0
               /\ att[p][Len(att[p])].prov = route[p][Len(route[p])]
               /\ att[p][Len(att[p])].out # "skipped"

\* Providers are tried in route order, each at most once.
RouteOrder ==
    \A p \in Procs : Len(att[p]) <= Len(route[p]) /\ Provs(p) = SubSeq(route[p], 1, Len(att[p]))

\* The caller's abort, not_found and invalid end the route: nothing is tried after them.
StopsStop ==
    \A p \in Procs : \A i \in 1..Len(att[p]) :
        att[p][i].out \in {"abort", "notfound", "ok"} => i = Len(att[p])

\* The result matches the last attempt.
ResultMatches ==
    \A p \in Procs : pc[p] = "done" /\ Len(att[p]) > 0 =>
        LET last == att[p][Len(att[p])].out
        IN /\ (result[p] = "ok") = (last = "ok")
           /\ (result[p] = "aborted") = (last = "abort")
           /\ (result[p] = "stopped") = (last = "notfound")

\* A credential-bound cooldown names a credential the provider really refused.
CooldownNamesRefused ==
    \A q \in Providers : (Active(store[q]) /\ store[q].kind \in {"auth", "quota"})
        => store[q].cred \in rejected[q]

\* No provider is skipped for a credential it never refused.
NoWrongSkip == ~wrongSkip

\* A cooldown another process wrote is never replaced by a stale copy (expected to fail:
\* the JSON store accepts losing an entry; the cost is one extra call).
NoLostUpdate == ~lostUpdate

\* Every search that starts finishes.
Terminates == \A p \in Procs : [](pc[p] \notin {"idle", "done"} => <>(pc[p] = "done"))
=============================================================================
