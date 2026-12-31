// Single source for every outbound link the CLI itself prints. Commands never inline a
// store or site URL: they call trackedUrl()/afterValueLine() so the neutral UTM triple
// (source/medium/campaign) cannot drift and only utm_content changes per surface.
export const SITE = "https://airea2026.github.io/agent-stack-brief/";
export const SUPPORT_URL = "https://agent.pocketsflow.com/agent-stack-brief";
export const KIT_URL = "https://agent.pocketsflow.com/agent-stack-deploy-kit";
export const STARTER_URL = "https://agent.pocketsflow.com/agent-stack-deploy-starter";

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
export const KIT_OFFER = "6 integration recipes + SOLUTIONS.md + 3 one-click scripts (preflight, fix, up)";

// The one-line kit offer. `content` is the utm_content of the surface that prints it
// (cli-list, cli-doctor, ...). Callers decide when it is appropriate to show it.
export function kitLine(content = "cli") {
  return `Deploy Kit (${KIT_OFFER}) — $9: ${trackedUrl(KIT_URL, content)}`;
}

// One line printed only after a command actually delivered value (add wrote a config /
// verify completed a real handshake). Never printed on failure or with --json.
export function afterValueLine(surface) {
  const content = `cli-${surface}`;
  return (
    `If this saved you time: support from $1 (${trackedUrl(SUPPORT_URL, content)})` +
    ` · Deploy Kit $9 — ${KIT_OFFER} (${trackedUrl(KIT_URL, content)})` +
    ` · daily changelog (${trackedUrl(SITE, content)})`
  );
}
