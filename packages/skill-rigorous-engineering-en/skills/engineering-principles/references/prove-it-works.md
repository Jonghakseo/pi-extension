# Prove It Works

Apply when: after finishing a task, before saying it is done.

Verify every output by checking the real thing directly. Run the feature, read the actual value, inspect the diff. Proxies (file modification times, self-reports, cached output, "it compiles") do not count as verification. When a check fails, suspect the observation method before the system.

Script the check when you can. A deterministic script that reruns the comparison beats one look by eye. Keep the output where a person can see it, and commit it only when the record must be auditable later.
