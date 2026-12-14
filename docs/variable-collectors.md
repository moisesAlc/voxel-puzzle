# GP-01.1a/b — Variable collectors (experimental)
Not imported by game.js; no existing level, save, UI or tutorial changes.
Use generateVariableQueue(model, {profile: 'normal', seed: 1}) from src/variable-collectors.mjs. Profiles: easy, normal, hard, expert. Targets: 5, 10, 20; weights are sampling targets, not final quotas. A collector is shortened whenever its color cannot be peeled further, including residual batches.
validateQueue(model, queue) verifies color totals and replays the first available collector until full, using the same exposed-face rule and voxel insertion order as the game. It proves existence of this specific sequential solution, not that every player choice wins. Runtime integration and variable-capacity save validation are deferred to GP-01.1c.
Run: node --test tests/variable-collectors.test.mjs (Node 22, no dependencies).
