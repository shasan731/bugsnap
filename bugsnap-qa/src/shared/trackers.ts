import type { TrackerConfig } from "./types";

export type TrackerSubmission = {
  title: string;
  body: string;
};

export type TrackerResult = {
  url: string;
  id: string;
};

export async function submitToTracker(
  config: TrackerConfig,
  submission: TrackerSubmission
): Promise<TrackerResult> {
  switch (config.type) {
    case "github":
      return submitToGithub(config, submission);
    case "gitlab":
      return submitToGitlab(config, submission);
    case "jira":
      return submitToJira(config, submission);
    default:
      throw new Error("Unsupported tracker type.");
  }
}

async function submitToGithub(
  config: TrackerConfig,
  submission: TrackerSubmission
): Promise<TrackerResult> {
  const base = config.baseUrl.replace(/\/$/, "") || "https://api.github.com";
  const response = await fetch(`${base}/repos/${config.project}/issues`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    body: JSON.stringify({ title: submission.title, body: submission.body })
  });

  if (!response.ok) {
    throw new Error(`GitHub responded with ${response.status}: ${await response.text()}`);
  }

  const payload = (await response.json()) as { html_url: string; number: number };
  return { url: payload.html_url, id: String(payload.number) };
}

async function submitToGitlab(
  config: TrackerConfig,
  submission: TrackerSubmission
): Promise<TrackerResult> {
  const base = config.baseUrl.replace(/\/$/, "") || "https://gitlab.com";
  const projectId = encodeURIComponent(config.project);
  const response = await fetch(`${base}/api/v4/projects/${projectId}/issues`, {
    method: "POST",
    headers: {
      "PRIVATE-TOKEN": config.token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ title: submission.title, description: submission.body })
  });

  if (!response.ok) {
    throw new Error(`GitLab responded with ${response.status}: ${await response.text()}`);
  }

  const payload = (await response.json()) as { web_url: string; iid: number };
  return { url: payload.web_url, id: String(payload.iid) };
}

type AdfNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
  text?: string;
  marks?: { type: string }[];
  version?: number;
};

function markdownToAdf(markdown: string): AdfNode {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: AdfNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  function flushParagraph(): void {
    if (paragraph.length === 0) {
      return;
    }
    blocks.push({
      type: "paragraph",
      content: inlineNodes(paragraph.join(" "))
    });
    paragraph = [];
  }

  function flushList(): void {
    if (!list) {
      return;
    }
    blocks.push({
      type: list.ordered ? "orderedList" : "bulletList",
      content: list.items.map((item) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: inlineNodes(item) }]
      }))
    });
    list = null;
  }

  function inlineNodes(text: string): AdfNode[] {
    const nodes: AdfNode[] = [];
    let buffer = "";
    function push(): void {
      if (buffer) {
        nodes.push({ type: "text", text: buffer });
        buffer = "";
      }
    }
    const pattern = /\*\*(.+?)\*\*|`([^`]+)`/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      buffer += text.slice(lastIndex, match.index);
      push();
      if (match[1] !== undefined) {
        nodes.push({ type: "text", text: match[1], marks: [{ type: "strong" }] });
      } else if (match[2] !== undefined) {
        nodes.push({ type: "text", text: match[2], marks: [{ type: "code" }] });
      }
      lastIndex = pattern.lastIndex;
    }
    buffer += text.slice(lastIndex);
    push();
    return nodes.length > 0 ? nodes : [{ type: "text", text: " " }];
  }

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === "") {
      flushParagraph();
      flushList();
      continue;
    }
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      blocks.push({
        type: "heading",
        attrs: { level: Math.min(level, 6) },
        content: inlineNodes(headingMatch[2])
      });
      continue;
    }
    const orderedMatch = /^\d+\.\s+(.*)$/.exec(line);
    if (orderedMatch) {
      flushParagraph();
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, items: [] };
      }
      list.items.push(orderedMatch[1]);
      continue;
    }
    const bulletMatch = /^[-*]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      flushParagraph();
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(bulletMatch[1]);
      continue;
    }
    if (list) {
      // Continuation line of the last list item.
      list.items[list.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    paragraph.push(line);
  }

  flushParagraph();
  flushList();

  if (blocks.length === 0) {
    blocks.push({ type: "paragraph", content: [{ type: "text", text: " " }] });
  }

  return { type: "doc", version: 1, content: blocks };
}

async function submitToJira(
  config: TrackerConfig,
  submission: TrackerSubmission
): Promise<TrackerResult> {
  if (!config.username) {
    throw new Error("Jira submissions require a username (email) on the tracker config.");
  }

  const base = config.baseUrl.replace(/\/$/, "");
  const auth = btoa(`${config.username}:${config.token}`);
  const response = await fetch(`${base}/rest/api/3/issue`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      fields: {
        project: { key: config.project },
        summary: submission.title,
        description: markdownToAdf(submission.body),
        issuetype: { name: "Bug" }
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Jira responded with ${response.status}: ${await response.text()}`);
  }

  const payload = (await response.json()) as { key: string };
  return { url: `${base}/browse/${payload.key}`, id: payload.key };
}
