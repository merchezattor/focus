// Decides the `ci-ok` job: it passes only when every job it needs succeeded.
// A failed, cancelled or skipped job fails it, and so does an empty or unreadable
// NEEDS, so a broken workflow can never read as green.
// NEEDS is `toJSON(needs)` from the workflow: { "<job>": { "result": "..." } }.

let needs;
try {
	needs = JSON.parse(process.env.NEEDS ?? "");
} catch {
	console.error("ci-ok: NEEDS is not valid JSON");
	process.exit(1);
}

const jobs = Object.entries(needs ?? {});
if (jobs.length === 0) {
	console.error("ci-ok: no jobs to check");
	process.exit(1);
}

let ok = true;
for (const [name, { result }] of jobs) {
	console.log(`${name}: ${result}`);
	if (result !== "success") ok = false;
}

if (!ok) {
	console.error("ci-ok: a job did not succeed");
	process.exit(1);
}
