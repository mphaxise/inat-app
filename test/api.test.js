// iNat API contract tests
// Runs against the live iNaturalist API to validate the data pipeline
const INAT_API = "https://api.inaturalist.org/v1";
const USER = "praneet_koppula";

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
  } catch (e) {
    console.log(`  ❌ ${name}: ${e.message}`);
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg);
}

async function fetchJSON(url) {
  const { default: https } = await import("https");
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      let data = "";
      res.on("data", d => data += d);
      res.on("end", () => resolve(JSON.parse(data)));
    }).on("error", reject);
  });
}

(async () => {
  console.log("\\n🌿 iNat API Tests\\n");

  // 1. Fetch user observations
  let obs, latest;
  await test("Fetch user observations", async () => {
    obs = await fetchJSON(`${INAT_API}/observations?user_login=${USER}&per_page=200&order=desc&order_by=created_at`);
    assert(obs.total_results >= 0, "Should have total_results");
    assert(Array.isArray(obs.results), "Should have results array");
    console.log(`     → ${obs.total_results} total observations`);
  });

  await test("Observations have required fields", async () => {
    if (obs.results.length === 0) return;
    const o = obs.results[0];
    assert(o.id, "Should have id");
    assert(o.observed_on, "Should have observed_on");
    assert(o.uri, "Should have uri");
  });

  await test("Latest observation has taxon data", async () => {
    if (obs.results.length === 0) { console.log("     → No observations yet"); return; }
    latest = obs.results[0];
    assert(latest.taxon, "Should have taxon");
    console.log(`     → Latest: ${latest.taxon?.preferred_common_name || latest.taxon?.name} (${latest.observed_on})`);
  });

  await test("Cross-query: global observations of latest species", async () => {
    if (!latest?.taxon) { console.log("     → Skipped (no taxon)"); return; }
    const taxonId = latest.taxon.id;
    const global = await fetchJSON(`${INAT_API}/observations?taxon_id=${taxonId}&per_page=5&order=desc&order_by=observed_on&quality_grade=research,needs_id`);
    assert(global.total_results >= 0, "Should have total_results");
    console.log(`     → ${global.total_results.toLocaleString()} global observations of ${latest.taxon.name}`);
    if (global.results.length > 0) {
      const g = global.results[0];
      console.log(`     → Most recent: ${g.place_guess} by ${g.user?.login} on ${g.observed_on}`);
    }
  });

  await test("Species lookup by taxon_id", async () => {
    const taxonId = 125761; // Magnolia liliiflora
    const data = await fetchJSON(`${INAT_API}/observations?taxon_id=${taxonId}&per_page=3&order=desc&order_by=observed_on`);
    assert(data.total_results > 0, "Should have global observations");
    console.log(`     → ${data.total_results.toLocaleString()} global observations of Magnolia liliiflora`);
  });

  await test("Pagination works (page 2)", async () => {
    const page2 = await fetchJSON(`${INAT_API}/observations?user_login=${USER}&per_page=200&page=2&order=desc&order_by=created_at`);
    assert(typeof page2.total_results === "number", "Should return total_results");
    console.log(`     → Page 2 returned ${page2.results.length} results`);
  });

  console.log("\\n✅ All tests complete\\n");
})();
