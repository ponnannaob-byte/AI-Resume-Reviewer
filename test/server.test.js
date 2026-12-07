const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { GoogleGenAI } = require("@google/genai");
const {
  callGemini,
  createApp,
  createVercelHandler,
  extractGeminiError,
  getGeminiHttpStatus,
  getModelConfiguration,
  normalizeAnalysis,
  retryWithBackoff
} = require("../server");

const sampleReport = {
  overallAssessment: "Relevant early-career experience with clear project evidence.",
  roleMatchScore: 72,
  roleMatchExplanation: "The resume shows Java and SQL projects.",
  strengths: ["Java project experience"],
  weaknesses: ["Impact is not quantified"],
  technicalSkillsAssessment: "Java and SQL are evidenced.",
  softSkillsAssessment: "Collaboration is mentioned but not described with a concrete example.",
  missingSkills: [{ skill: "Docker", reason: "Not mentioned in the resume." }],
  projectExperienceAssessment: "Projects are relevant but need more context.",
  grammarLanguage: "Professional, with a few vague phrases.",
  vagueDescriptions: [{ original: "Worked on a project", suggestion: "Describe the specific work", rationale: "The current line lacks detail." }],
  professionalSummary: "Early-career developer with experience in [verified area].",
  bulletRewrites: [{ original: "Worked on a project", suggested: "Built [describe verified project]", rationale: "Add the real project details." }],
  skillsRecommendations: ["If applicable, provide evidence of Docker experience."],
  achievementPrompts: ["If verifiable, add the number of users or time saved."],
  sectionSuggestions: [{ section: "Projects", suggestions: ["Add your specific contribution."] }],
  jobDescriptionMatch: {
    score: 60,
    matchingRequirements: ["Java"],
    missingRequirements: [{ requirement: "Docker", reason: "No Docker evidence is present." }],
    recommendedKeywords: ["Java", "Docker"]
  }
};

async function withServer(generateAnalysis, run) {
  const server = createApp(generateAnalysis).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("serves frontend and health endpoint", async () => {
  await withServer(undefined, async base => {
    const [health, page, stylesheet, frontendScript, aiScript] = await Promise.all([
      fetch(`${base}/api/health`),
      fetch(base),
      fetch(`${base}/style.css`),
      fetch(`${base}/app.js`),
      fetch(`${base}/extras.js`)
    ]);
    assert.deepEqual(await health.json(), { ok: true });
    assert.match(await page.text(), /Resume Reviewer and ATS Optimizer/);
    assert.match(stylesheet.headers.get("content-type"), /text\/css/);
    assert.match(frontendScript.headers.get("content-type"), /javascript/);
    assert.match(aiScript.headers.get("content-type"), /javascript/);
  });
});

test("Vercel API entrypoints preserve the Express health and analysis routes", async () => {
  const entrypoints = [
    [require("../api/health"), "/api/health", { ok: true }, "GET"],
    [require("../api/analyze"), "/api/analyze", null, "POST"]
  ];
  for (const [handler, route, expected, method] of entrypoints) {
    const server = http.createServer(handler).listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/`, { method });
      if (expected) {
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), expected);
      } else {
        assert.equal(response.status, 400);
        assert.match((await response.json()).error, /Send resumeText/);
      }
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }
  assert.equal(typeof createVercelHandler, "function");
});

test("validates resume, role, and job description before analysis", async () => {
  let called = false;
  await withServer(async () => { called = true; return sampleReport; }, async base => {
    const response = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resumeText: "too short", role: "Software Developer" })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Resume text/);
    assert.equal(called, false);
  });
});

test("returns normalized role and job-description analysis", async () => {
  let received;
  await withServer(async input => { received = input; return sampleReport; }, async base => {
    const response = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resumeText: "A resume with enough content to pass validation and describe Java project work.",
        role: "Software Developer",
        jobDescription: "Java and Docker experience."
      })
    });
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.equal(report.roleMatchScore, 72);
    assert.equal(report.jobDescriptionMatch.score, 60);
    assert.deepEqual(received, {
      resumeText: "A resume with enough content to pass validation and describe Java project work.",
      role: "Software Developer",
      jobDescription: "Java and Docker experience."
    });
  });
});

test("does not return internal provider errors to the client", async () => {
  await withServer(async () => { throw new Error("sensitive provider detail"); }, async base => {
    const response = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resumeText: "A resume with enough content to pass validation and describe work history.", role: "Web Developer" })
    });
    assert.equal(response.status, 502);
    assert.doesNotMatch(JSON.stringify(await response.json()), /sensitive provider detail/);
  });
});

test("returns a retryable timeout response", async () => {
  await withServer(async () => { const error = new Error("request timed out"); error.code = "ETIMEDOUT"; throw error; }, async base => {
    const response = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resumeText: "A resume with enough content to pass validation and describe work history.", role: "Web Developer" })
    });
    assert.equal(response.status, 504);
    assert.match((await response.json()).error, /timed out/i);
  });
});

test("rejects incomplete AI responses instead of returning empty feedback", () => {
  assert.throws(() => normalizeAnalysis({ roleMatchScore: 50 }), /invalid response/i);
});

test("uses supported primary and fallback models and accepts environment overrides", () => {
  const previous = {
    primary: process.env.GEMINI_MODEL,
    fallback: process.env.GEMINI_FALLBACK_MODEL
  };
  try {
    process.env.GEMINI_MODEL = "";
    process.env.GEMINI_FALLBACK_MODEL = "";
    assert.deepEqual(getModelConfiguration(), {
      primary: "gemini-3.8-flash",
      fallback: "gemini-3.5-flash-lite"
    });
    process.env.GEMINI_MODEL = "gemini-test-primary";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-test-fallback";
    assert.deepEqual(getModelConfiguration(), {
      primary: "gemini-test-primary",
      fallback: "gemini-test-fallback"
    });
  } finally {
    if (previous.primary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previous.primary;
    if (previous.fallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = previous.fallback;
  }
});

test("retries each configured temporary HTTP failure using exponential delays", async () => {
  for (const status of [429, 500, 502, 503, 504]) {
    let attempts = 0;
    const delays = [];
    const result = await retryWithBackoff(async () => {
      attempts += 1;
      if (attempts === 1) {
        const error = new Error("temporary provider failure");
        error.status = status;
        throw error;
      }
      return "recovered";
    }, { sleep: async delay => delays.push(delay) });
    assert.equal(result, "recovered");
    assert.equal(attempts, 2);
    assert.deepEqual(delays, [1000]);
  }
});

test("caps the primary retry budget at one retry", async () => {
  let attempts = 0;
  const delays = [];
  await assert.rejects(retryWithBackoff(async () => {
    attempts += 1;
    const error = new Error("still unavailable");
    error.status = 503;
    throw error;
  }, { sleep: async delay => delays.push(delay) }), /still unavailable/);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [1000]);
});

test("recognizes the SDK retry wrapper without a numeric HTTP status", async () => {
  const sdkError = new Error("Retryable HTTP Error: Service Unavailable");
  assert.equal(sdkError.status, undefined);
  assert.equal(getGeminiHttpStatus(sdkError), 503);
  let attempts = 0;
  const delays = [];
  await assert.rejects(retryWithBackoff(async () => {
    attempts += 1;
    throw sdkError;
  }, { sleep: async delay => delays.push(delay) }), error => error === sdkError);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [1000]);
});

test("reproduces the installed SDK wrapper and verifies structured ApiError without SDK retries", async () => {
  const originalFetch = global.fetch;
  const responseBody = {
    error: {
      code: 503,
      status: "UNAVAILABLE",
      message: "Temporary capacity issue.",
      details: [{ reason: "CAPACITY" }]
    }
  };
  global.fetch = async () => new Response(JSON.stringify(responseBody), {
    status: 503,
    statusText: "Service Unavailable",
    headers: { "Content-Type": "application/json" }
  });
  try {
    const request = { model: "gemini-3.8-flash", contents: "test only" };
    const sdkWithRetryWrapper = new GoogleGenAI({
      apiKey: "test-only",
      httpOptions: { retryOptions: { attempts: 1 } }
    });
    await assert.rejects(sdkWithRetryWrapper.models.generateContent(request), error => {
      assert.equal(error.name, "Error");
      assert.equal(error.status, undefined);
      assert.equal(error.message, "Retryable HTTP Error: Service Unavailable");
      return true;
    });

    const sdkWithoutRetryWrapper = new GoogleGenAI({
      apiKey: "test-only",
      httpOptions: { timeout: 1000 }
    });
    await assert.rejects(sdkWithoutRetryWrapper.models.generateContent(request), error => {
      assert.equal(error.name, "ApiError");
      assert.equal(error.status, 503);
      assert.deepEqual(JSON.parse(error.message), responseBody);
      return true;
    });
  } finally {
    global.fetch = originalFetch;
  }
});

test("falls back after an unavailable primary and redacts keys from provider logs", async () => {
  const previous = {
    key: process.env.GEMINI_API_KEY,
    primary: process.env.GEMINI_MODEL,
    fallback: process.env.GEMINI_FALLBACK_MODEL
  };
  const secretKey = "AIzaSyDUMMY_KEY_FOR_TESTS_0123456789";
  const resumeText = "Candidate secret resume content with enough detail for testing.";
  const calls = [];
  const delays = [];
  const logs = [];
  const attemptLogs = [];
  const lifecycleLogs = [];
  let primarySignal;
  let fallbackSignal;
  const originalError = console.error;
  const originalInfo = console.info;
  const originalWarn = console.warn;
  try {
    process.env.GEMINI_API_KEY = secretKey;
    process.env.GEMINI_MODEL = "gemini-test-primary";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-test-fallback";
    console.error = (...messages) => logs.push(messages.join(" "));
    console.info = (...messages) => {
      const line = messages.join(" ");
      if (line.startsWith("Gemini request attempt:")) attemptLogs.push(line);
      else lifecycleLogs.push(line);
    };
    console.warn = (...messages) => lifecycleLogs.push(messages.join(" "));
    const report = await callGemini({
      resumeText,
      role: "Software Developer",
      jobDescription: ""
    }, {
      sleep: async delay => delays.push(delay),
      createClient: options => {
        assert.equal(options.apiKey, secretKey);
        assert.equal(options.httpOptions.retryOptions, undefined);
        return {
          models: {
            generateContent: async ({ model, config }) => {
              calls.push(model);
              if (model === "gemini-test-primary") {
                primarySignal = config.abortSignal;
                const error = new Error(JSON.stringify({ error: {
                  code: 503,
                  status: "UNAVAILABLE",
                  message: `Model unavailable; key ${secretKey}; resume ${resumeText}`,
                  details: [{ reason: "CAPACITY", api_key: secretKey, resume_text: resumeText }]
                } }));
                error.name = "ApiError";
                error.status = 503;
                throw error;
              }
              fallbackSignal = config.abortSignal;
              assert.notEqual(fallbackSignal, primarySignal);
              assert.equal(primarySignal.aborted, true);
              assert.equal(fallbackSignal.aborted, false);
              return { text: JSON.stringify(sampleReport) };
            }
          }
        };
      }
    });
    assert.equal(report.roleMatchScore, 72);
    assert.deepEqual(calls, [
      "gemini-test-primary",
      "gemini-test-primary",
      "gemini-test-fallback"
    ]);
    assert.deepEqual(delays, [1000]);
    assert.doesNotMatch(logs.join("\n"), /AIzaSyDUMMY_KEY_FOR_TESTS_0123456789/);
    assert.doesNotMatch(logs.join("\n"), /Candidate secret resume content/);
    assert.match(logs.join("\n"), /"httpStatus":503/);
    assert.match(logs.join("\n"), /"status":"UNAVAILABLE"/);
    assert.match(logs.join("\n"), /"reason":"CAPACITY"/);
    assert.equal(attemptLogs.length, 3);
    assert.match(attemptLogs[0], /"model":"gemini-test-primary","attempt":1/);
    assert.match(attemptLogs[1], /"model":"gemini-test-primary","attempt":2/);
    assert.match(attemptLogs[2], /"model":"gemini-test-fallback","attempt":1/);
    assert.ok(lifecycleLogs.some(log => log.startsWith("PRIMARY FAILED")));
    assert.ok(lifecycleLogs.some(log => log.startsWith("STARTING FALLBACK") && log.includes('"timeoutMs":20000')));
    assert.ok(lifecycleLogs.some(log => log.startsWith("FALLBACK SUCCESS")));
  } finally {
    console.error = originalError;
    console.info = originalInfo;
    console.warn = originalWarn;
    if (previous.key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous.key;
    if (previous.primary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previous.primary;
    if (previous.fallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = previous.fallback;
  }
});

test("switches immediately to the fallback model when the primary is not found", async () => {
  const previous = {
    key: process.env.GEMINI_API_KEY,
    primary: process.env.GEMINI_MODEL,
    fallback: process.env.GEMINI_FALLBACK_MODEL
  };
  const calls = [];
  try {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_MODEL = "gemini-missing-primary";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-available-fallback";
    await callGemini({
      resumeText: "A resume with enough details for model fallback testing.",
      role: "Software Developer",
      jobDescription: ""
    }, {
      sleep: async () => assert.fail("A 404 must not be retried."),
      createClient: () => ({
        models: {
          generateContent: async ({ model }) => {
            calls.push(model);
            if (model === "gemini-missing-primary") {
              const error = new Error(JSON.stringify({ error: {
                code: 404,
                status: "NOT_FOUND",
                message: "Primary model does not exist."
              } }));
              error.name = "ApiError";
              error.status = 404;
              throw error;
            }
            return { text: JSON.stringify(sampleReport) };
          }
        }
      })
    });
    assert.deepEqual(calls, ["gemini-missing-primary", "gemini-available-fallback"]);
  } finally {
    if (previous.key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous.key;
    if (previous.primary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previous.primary;
    if (previous.fallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = previous.fallback;
  }
});

test("preserves both original errors and the fallback cause when both models fail", async () => {
  const previous = {
    key: process.env.GEMINI_API_KEY,
    primary: process.env.GEMINI_MODEL,
    fallback: process.env.GEMINI_FALLBACK_MODEL
  };
  const primaryCause = new Error(JSON.stringify({ error: {
    code: 503,
    status: "UNAVAILABLE",
    message: "Primary service is unavailable.",
    details: [{ reason: "CAPACITY" }]
  } }));
  primaryCause.status = 503;
  const primaryError = new Error("Retryable HTTP Error: Service Unavailable", { cause: primaryCause });
  const fallbackError = new Error(JSON.stringify({ error: {
    code: 503,
    status: "UNAVAILABLE",
    message: "Fallback service is unavailable.",
    details: [{ reason: "CAPACITY" }]
  } }));
  fallbackError.name = "ApiError";
  fallbackError.status = 503;
  const lifecycleLogs = [];
  const originalError = console.error;
  try {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_MODEL = "gemini-primary";
    process.env.GEMINI_FALLBACK_MODEL = "gemini-fallback";
    console.error = (...messages) => lifecycleLogs.push(messages.join(" "));
    await assert.rejects(callGemini({
      resumeText: "A resume with sufficient detail to trigger Gemini calls.",
      role: "Software Developer",
      jobDescription: ""
    }, {
      sleep: async () => {},
      createClient: () => ({
        models: {
          generateContent: async ({ model }) => {
            if (model === "gemini-primary") throw primaryError;
            throw fallbackError;
          }
        }
      })
    }), error => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.status, 503);
      assert.equal(error.cause, fallbackError);
      assert.deepEqual(error.errors, [primaryError, fallbackError]);
      assert.equal(error.errors[0].cause, primaryCause);
      assert.match(error.providerFailures[0].message, /Primary service is unavailable/);
      assert.match(error.providerFailures[1].message, /Fallback service is unavailable/);
      return true;
    });
    assert.ok(lifecycleLogs.some(log => log.startsWith("FALLBACK FAILED")));
  } finally {
    console.error = originalError;
    if (previous.key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous.key;
    if (previous.primary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previous.primary;
    if (previous.fallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = previous.fallback;
  }
});

test("returns sanitized provider reason and status to the frontend", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const secretKey = "AIzaSyDUMMY_KEY_FOR_TESTS_0123456789";
  const resumeText = "Private resume text for safe error reporting tests.";
  process.env.GEMINI_API_KEY = secretKey;
  try {
    await withServer(async () => {
      const error = new Error(JSON.stringify({ error: {
        code: 503,
        status: "UNAVAILABLE",
        message: `Temporary capacity issue; key ${secretKey}; input ${resumeText}`,
        details: [{ reason: "CAPACITY", api_key: secretKey }]
      } }));
      error.name = "ApiError";
      error.status = 503;
      throw error;
    }, async base => {
      const response = await fetch(`${base}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, role: "Software Developer" })
      });
      const payload = await response.json();
      assert.equal(response.status, 502);
      assert.equal(payload.providerStatus, 503);
      assert.match(payload.error, /UNAVAILABLE/);
      assert.match(payload.error, /Temporary capacity issue/);
      assert.doesNotMatch(payload.error, /AIzaSyDUMMY_KEY_FOR_TESTS_0123456789|Private resume text/);
    });
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test("returns a useful status for the SDK retry-wrapper error with no status property", async () => {
  await withServer(async () => {
    throw new Error("Retryable HTTP Error: Service Unavailable");
  }, async base => {
    const response = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resumeText: "A resume with sufficient content for retry-wrapper error testing.",
        role: "Software Developer"
      })
    });
    const payload = await response.json();
    assert.equal(response.status, 502);
    assert.equal(payload.providerStatus, 503);
    assert.match(payload.error, /HTTP 503 Service Unavailable/);
    assert.match(payload.error, /Retryable HTTP Error: Service Unavailable/);
  });
});
