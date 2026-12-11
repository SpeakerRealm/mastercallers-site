# OPERATE classroom
The Training Office authenticates learners and authorizes each request against enrollment and the assigned instructor. Open My learning, choose the course, then Open my OPERATE project. Staff can read an explicitly shared snapshot from the course roster. The owner may export a project and withdraw its snapshot. Browser storage and separate OPERATE accounts are unnecessary for classroom projects.

## Personal execution
Download the Python 3 runner and a job from the project page. A paired job carries a 15-minute, single-result upload token. Treat the job file as private. Pairing another job or disconnecting invalidates the previous token. Save the generated result file before choosing whether to upload it. Provider keys never accompany the result. Editing the brief invalidates outstanding tickets.

Run once with the environment variable or hidden key prompt. Optionally install Python keyring, select your system's macOS Keychain, Windows Credential Manager, or Secret Service backend, and run:
```
python3 operate-runner.py connect claude
python3 operate-runner.py connections
python3 operate-runner.py operate-job.json claude MODEL_ID result.json --vault
python3 operate-runner.py disconnect claude
```
OS vault commands manage device keys. Classroom Disconnect invalidates the result-upload ticket. Revoke provider access in the provider account to invalidate a key globally. API usage is billed to the provider account owning that key. Imported results are learner-reported evidence.

## Optional lab sponsor
An operator may configure OPERATE_SPONSORED_LABS as a Worker secret containing a JSON object keyed by exact course session ID. Each entry contains payer, provider (openai, claude, grok), model, key and maxRuns. Use a sponsor-specific project key, with the sponsor's authorization. Removing the entry stops new sponsored runs. Allowances persist per session, and changing the limit does not reset usage. Limits are requests and output tokens, not currency guarantees. An uncertain call consumes a slot. No fallback to personal or school credentials. Credentials must never be committed.

## Validation
Build using the existing Training Office build process. Run node --test scripts/office.test.mjs after building and python3 scripts/runner_test.py. Use separate preview auth and R2 before testing with real students. No provider subscription-sharing OAuth client is configured by this change.
