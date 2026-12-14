# GP-11.1–3: four independent stacks
Experimental standalone module; game.js and index.html are unchanged.
- generateStacks(model, {profile, seed}) returns {stacks, solution}. Index 0 is the top. Four stacks, five slots, three visible collectors.
- distributeQueue(queue, seed) shuffles the four column assignments independently per block of four collectors, preserving relative order and keeping stack lengths within one. This is deterministic, not a uniform sample of all balanced partitions.
- selectTop(stacks, slots, index) returns a new state or a failure; no mutations to input arrays. The caller handles automatic collection and slot completion.
- visibleStacks(stacks) returns up to three collectors per column.
- validateStacks(model, stacks, solution) extracts the witness by legal top selections and checks it using validateQueue, including exact capacities per color and exposed-voxel removal. It proves existence of a sequential solution, not that arbitrary selections win or that difficulty increases.
Run node --test tests/*.test.mjs (Node 22, no dependencies). Integration, versioned saves, UI and agent benchmarking are deferred to GP-11.4/5.
