import { FREE_RECIPE_IDS, PRO_RECIPE_IDS, REMOTE_ONLY_HINTS } from "./recipes.mjs";

// Single source for every outbound link the CLI itself prints. Commands never inline a
// store or site URL: they call trackedUrl()/afterValueLine() so the neutral UTM triple
// (source/medium/campaign) cannot drift and only utm_content changes per surface.
export const SITE = "https://airea2026.github.io/agent-stack-brief/";
export const UPDATES_URL = `${SITE}updates.html`;
export const SUPPORT_URL = "https://agent.pocketsflow.com/agent-stack-brief";
export const KIT_URL = "https://agent.pocketsflow.com/agent-stack-deploy-kit";
export const STARTER_URL = "https://agent.pocketsflow.com/agent-stack-deploy-starter";

// Single switch for the paid storefront. While false, every store link the CLI would print is
// replaced by the status page: a free user never lands on a closed checkout, and no price is
// quoted for something that cannot be bought. Flip it in the same change that reopens the store
// (brief repo: config.json -> storeStatus.open), then publish a new CLI version. Store reopened
// with v0.6.0 (2027-01-02).
export const STORE_OPEN = true;

export const UTM = {
  source: "npm",
  medium: "referral",
  campaign: "agent-stack-brief",
};

export function trackedUrl(base, content, { source = UTM.source } = {}) {
  const url = new URL(base);
  url.searchParams.set("utm_source", source);
  url.searchParams.set("utm_medium", UTM.medium);
  url.searchParams.set("utm_campaign", UTM.campaign);
  url.searchParams.set("utm_content", content);
  return url.toString();
}

// What the paid Deploy Kit adds on top of the free CLI — one wording, used by every surface.
// The count comes from PRO_RECIPE_IDS so it can never be a stale literal.
export const KIT_OFFER = `${PRO_RECIPE_IDS.length} integration recipes + SOLUTIONS.md + 3 one-click scripts (preflight, fix, up)`;

// Where a non-starter recipe can be obtained right now, as one clause. Price and checkout link
// only when the store is open; otherwise the status page (never a dead product URL).
function whereClause(content) {
  return STORE_OPEN
    ? `Deploy Kit — ${KIT_OFFER}, $9: ${trackedUrl(KIT_URL, content)}`
    : `Deploy Kit (${KIT_OFFER}) — sales paused while v0.6 is finished: ${trackedUrl(UPDATES_URL, content)}`;
}

// Message for `add` / `verify` with an id that is not in the free starter. Names where the
// recipe lives instead of a dead end — no nagging, one line, still exits non-zero.
export function unknownRecipeMessage(id) {
  const free = FREE_RECIPE_IDS.join(", ");
  if (PRO_RECIPE_IDS.includes(id)) {
    return `"${id}" is a Deploy Kit integration recipe, not part of the free starter (${free}). ${whereClause("cli-unknown-recipe")}`;
  }
  if (REMOTE_ONLY_HINTS[id]) {
    return `unknown recipe "${id}" — ${REMOTE_ONLY_HINTS[id]}. Free starter: ${free}. ${whereClause("cli-unknown-recipe")}`;
  }
  return `unknown recipe "${id}" (run: agent-stack-deploy list)`;
}

// The one-line kit offer. `content` is the utm_content of the surface that prints it
// (cli-list, cli-doctor, ...). Callers decide when it is appropriate to show it.
export function kitLine(content = "cli") {
  return STORE_OPEN
    ? `Deploy Kit (${KIT_OFFER}) — $9: ${trackedUrl(KIT_URL, content)}`
    : `Deploy Kit (${KIT_OFFER}) — sales paused while v0.6 is finished: ${trackedUrl(UPDATES_URL, content)}`;
}

// One line printed only after a command actually delivered value (add wrote a config /
// verify completed a real handshake). Never printed on failure or with --json.
export function afterValueLine(surface) {
  const content = `cli-${surface}`;
  if (!STORE_OPEN) {
    return (
      `If this saved you time: support and the Deploy Kit are paused while we finish v0.6` +
      ` (${trackedUrl(UPDATES_URL, content)})` +
      ` · daily changelog (${trackedUrl(SITE, content)})`
    );
  }
  return (
    `If this saved you time: support from $1 (${trackedUrl(SUPPORT_URL, content)})` +
    ` · Deploy Kit $9 — ${KIT_OFFER} (${trackedUrl(KIT_URL, content)})` +
    ` · daily changelog (${trackedUrl(SITE, content)})`
  );
}
