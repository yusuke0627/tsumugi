import { describe, expect, it } from "vitest";
import { isArticlePage } from "../src/index.ts";

const WIKIPEDIA_BODY =
  "Reading is the process of taking in the sense of letters or symbols. For educators and researchers, reading is a multifaceted cognitive process that involves word recognition, comprehension, fluency, and motivation.";

describe("isArticlePage", () => {
  it("rejects Google search results", () => {
    expect(
      isArticlePage({
        url: "https://www.google.com/search?q=reading+comprehension",
        title: "reading comprehension - Google Search",
        body: "About 1,200,000 results. Reading comprehension is the ability to process text. People also ask. Images Videos News.",
      }),
    ).toBe(false);
  });

  it("rejects GitHub pages", () => {
    expect(
      isArticlePage({
        url: "https://github.com/yusuke0627/tsumugi/pull/6",
        title: "feat: review short translations against surrounding context by yusuke0627 · Pull Request #6",
        body: "Conversation Commits Checks Files changed. Reviewers Assignees Labels Projects. This pull request is still a work in progress.",
      }),
    ).toBe(false);
  });

  it("rejects a dashboard-like page", () => {
    expect(
      isArticlePage({
        url: "https://app.example.com/dashboard",
        title: "Dashboard",
        body: "Overview\nUsers\nBilling\nSettings\nReports\nAlerts\nAPI keys\nUsage\nTeam\nSupport",
      }),
    ).toBe(false);
  });

  it("accepts a Wikipedia article", () => {
    expect(
      isArticlePage({
        url: "https://en.wikipedia.org/wiki/Reading",
        title: "Reading - Wikipedia",
        body: WIKIPEDIA_BODY,
      }),
    ).toBe(true);
  });
});
