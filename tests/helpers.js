const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "moviebook-tests-"));
process.env.MOVIEBOOK_DB_PATH = path.join(temporaryDirectory, "moviebook.sqlite");
process.env.ADMIN_USERNAME = "test-admin";
process.env.ADMIN_PASSWORD = "test-password";
process.env.ADMIN_TOKEN_SECRET = "test-only-token-secret";

const app = require("../backend/server");
const db = require("../backend/db");

async function startApi() {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      db.close();
      fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    },
  };
}

async function request(baseUrl, endpoint, options) {
  const response = await fetch(`${baseUrl}${endpoint}`, options);
  const isJson = response.headers.get("content-type")?.includes("application/json");
  return { response, body: isJson ? await response.json() : null };
}

function postJson(baseUrl, endpoint, body, headers = {}) {
  return request(baseUrl, endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

module.exports = { db, postJson, request, startApi };
