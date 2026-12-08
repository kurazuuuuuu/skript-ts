const SECRET_ENV = [
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "ACTIONS_RUNTIME_TOKEN",
  "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
];

export function redactSecrets(
  text: string,
  extra: string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): string {
  const secrets = [...SECRET_ENV.map((name) => env[name]), ...extra].filter(
    (s): s is string => typeof s === "string" && s.length >= 8,
  );
  return secrets.reduce((out, secret) => out.split(secret).join("***"), text);
}
